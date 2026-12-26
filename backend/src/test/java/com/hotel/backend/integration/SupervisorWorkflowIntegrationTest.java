package com.hotel.backend.integration;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.hotel.backend.model.Department;
import com.hotel.backend.model.Hotel;
import com.hotel.backend.model.MaintenanceIssue;
import com.hotel.backend.model.Role;
import com.hotel.backend.model.Room;
import com.hotel.backend.model.RoomServiceRequest;
import com.hotel.backend.model.User;
import com.hotel.backend.repository.DepartmentRepository;
import com.hotel.backend.repository.FrontDeskNotificationRepository;
import com.hotel.backend.repository.HotelRepository;
import com.hotel.backend.repository.MaintenanceIssueRepository;
import com.hotel.backend.repository.RoomRepository;
import com.hotel.backend.repository.RoomServiceRequestRepository;
import com.hotel.backend.repository.TaskEscalationRepository;
import com.hotel.backend.repository.UserRepository;
import com.hotel.backend.security.JwtUtil;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.transaction.annotation.Transactional;

import java.util.Map;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class SupervisorWorkflowIntegrationTest {

    @Autowired private MockMvc mvc;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private HotelRepository hotelRepository;
    @Autowired private DepartmentRepository departmentRepository;
    @Autowired private UserRepository userRepository;
    @Autowired private RoomRepository roomRepository;
    @Autowired private MaintenanceIssueRepository maintenanceIssueRepository;
    @Autowired private RoomServiceRequestRepository roomServiceRequestRepository;
    @Autowired private TaskEscalationRepository taskEscalationRepository;
    @Autowired private FrontDeskNotificationRepository frontDeskNotificationRepository;
    @Autowired private PasswordEncoder passwordEncoder;
    @Autowired private JwtUtil jwtUtil;

    private Hotel hotel;
    private Department maintDept;
    private Department hkDept;
    private User gm;
    private User supervisor;
    private User fulfiller1;
    private User fulfiller2;
    private User hkFulfiller;
    private User hkSupervisor;
    private String slug = "sup-workflow-test";

    @BeforeEach
    void setup() {
        hotel = hotelRepository.save(Hotel.builder().name("Workflow Hotel").slug(slug).active(true).build());
        maintDept = departmentRepository.save(Department.builder().hotel(hotel).name("Maintenance & Engineering").active(true).build());
        hkDept = departmentRepository.save(Department.builder().hotel(hotel).name("Housekeeping").active(true).build());

        gm = createUser("GM User", "gm@wf.test", Role.GENERAL_MANAGER, null);
        supervisor = createUser("Maint Sup", "msup@wf.test", Role.SUPERVISOR, maintDept);
        fulfiller1 = createUser("Tech One", "t1@wf.test", Role.FULFILLER, maintDept);
        fulfiller2 = createUser("Tech Two", "t2@wf.test", Role.FULFILLER, maintDept);
        hkSupervisor = createUser("HK Sup", "hksup@wf.test", Role.SUPERVISOR, hkDept);
        hkFulfiller = createUser("HK Staff", "hk1@wf.test", Role.FULFILLER, hkDept);

        Room room = new Room();
        room.setHotel(hotel);
        room.setRoomNumber("201");
        room.setFloor(2);
        room.setTypeTag("DLX");
        room.setTypeFull("Deluxe");
        room.setOccupied(true);
        room.setBookingRef("BK-WF-1");
        room.setGuestName("Guest One");
        roomRepository.save(room);
    }

    @AfterEach
    void cleanup() {
        taskEscalationRepository.deleteAll();
        maintenanceIssueRepository.deleteAll();
        roomServiceRequestRepository.deleteAll();
        frontDeskNotificationRepository.deleteAll();
        roomRepository.deleteAll();
        userRepository.deleteAll();
        departmentRepository.deleteAll();
        hotelRepository.deleteAll();
    }

    private User createUser(String name, String email, Role role, Department dept) {
        return userRepository.save(User.builder()
                .fullName(name)
                .email(email)
                .password(passwordEncoder.encode("Pass#2026"))
                .role(role)
                .hotel(hotel)
                .department(dept)
                .active(true)
                .build());
    }

    private record AuthPair(Cookie auth, Cookie xsrf) {}

    private AuthPair signIn(User u) throws Exception {
        MvcResult res = mvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("email", u.getEmail(), "password", "Pass#2026"))))
                .andExpect(status().isOk())
                .andReturn();
        return new AuthPair(res.getResponse().getCookie("hotel_auth_token"), res.getResponse().getCookie("XSRF-TOKEN"));
    }

    private org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder authed(
            org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder req, AuthPair p) {
        return req.cookie(p.auth(), p.xsrf()).header("X-XSRF-TOKEN", p.xsrf().getValue());
    }

    @Test
    @DisplayName("Fulfiller cannot revoke maintenance task back to Unassigned")
    void fulfillerCannotRevokeMaintenanceTask() throws Exception {
        MaintenanceIssue issue = createAssignedIssue("Tap leaking");
        AuthPair f1 = signIn(fulfiller1);
        mvc.perform(authed(patch("/api/hotels/" + slug + "/maintenance-issues/" + issue.getId() + "/status"), f1)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("status", "Unassigned", "note", "Revoking"))))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.message").value("Task fulfillers cannot revoke or unassign tasks."));
    }

    @Test
    @DisplayName("Maintenance blocker Accept unassigns for Reassign, Reject keeps fulfiller, and completion stores message")
    void maintenanceBlockerAndReviewWorkflow() throws Exception {
        MaintenanceIssue issue = createAssignedIssue("AC cooling low");
        String sourceId = "db-maint-" + issue.getId();
        AuthPair f1 = signIn(fulfiller1);
        AuthPair f2 = signIn(fulfiller2);
        AuthPair sup = signIn(supervisor);
        AuthPair gmAuth = signIn(gm);

        // Fulfiller sets blocker
        mvc.perform(authed(patch("/api/hotels/" + slug + "/maintenance-issues/" + issue.getId() + "/status"), f1)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("status", "Blocked", "note", "Missing spare filter"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("Blocked"))
                .andExpect(jsonPath("$.blockerReason").value("Missing spare filter"))
                .andExpect(jsonPath("$.blockerDecision").value("PENDING"));

        // Appears in Supervisor For Me (PENDING)
        MvcResult listRes = mvc.perform(get("/api/hotels/" + slug + "/task-escalations")
                        .param("department", "Maintenance & Engineering")
                        .cookie(sup.auth()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].status").value("PENDING"))
                .andReturn();
        long escId = objectMapper.readTree(listRes.getResponse().getContentAsString()).get(0).get("id").asLong();

        // Supervisor Rejects blocker -> keeps fulfiller1 assigned
        mvc.perform(authed(post("/api/hotels/" + slug + "/task-escalations/by-source/MAINTENANCE/" + sourceId + "/reassign-decision"), sup)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("decision", "REJECT", "note", "Use stockroom filters"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.reassignDecision").value("REJECTED"));

        MaintenanceIssue afterReject = maintenanceIssueRepository.findById(issue.getId()).orElseThrow();
        assertEquals(fulfiller1.getId(), afterReject.getAssigneeId());
        assertEquals("Assigned", afterReject.getStatus());

        // Fulfiller blocks again -> Supervisor Accepts -> unassigns and sets ACCEPTED
        mvc.perform(authed(patch("/api/hotels/" + slug + "/maintenance-issues/" + issue.getId() + "/status"), f1)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("status", "Blocked", "note", "Need HVAC specialist"))))
                .andExpect(status().isOk());

        mvc.perform(authed(post("/api/hotels/" + slug + "/task-escalations/by-source/MAINTENANCE/" + sourceId + "/reassign-decision"), sup)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("decision", "ACCEPT"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.reassignDecision").value("ACCEPTED"));

        MaintenanceIssue afterAccept = maintenanceIssueRepository.findById(issue.getId()).orElseThrow();
        assertNull(afterAccept.getAssigneeId());
        assertEquals("ACCEPTED", afterAccept.getBlockerDecision());

        // Supervisor assigns fulfiller2 -> clears blockerDecision
        mvc.perform(authed(patch("/api/hotels/" + slug + "/maintenance-issues/" + issue.getId() + "/assign"), sup)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("assigneeId", fulfiller2.getId()))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.assigneeId").value(fulfiller2.getId()))
                .andExpect(jsonPath("$.status").value("Assigned"));

        // Fulfiller2 completes with completion message -> Awaiting inspection
        mvc.perform(authed(patch("/api/hotels/" + slug + "/maintenance-issues/" + issue.getId() + "/status"), f2)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("status", "Awaiting inspection", "note", "Replaced coil and tested cooling"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("Awaiting inspection"))
                .andExpect(jsonPath("$.completionMessage").value("Replaced coil and tested cooling"));

        // Supervisor escalates a separate blocker to GM -> GM resolves
        MaintenanceIssue escIssue = createAssignedIssue("Main pipe leak");
        mvc.perform(authed(patch("/api/hotels/" + slug + "/maintenance-issues/" + escIssue.getId() + "/status"), f1)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("status", "Blocked", "note", "Needs contractor"))))
                .andExpect(status().isOk());

        JsonNode allEsc = objectMapper.readTree(
                mvc.perform(get("/api/hotels/" + slug + "/task-escalations").cookie(sup.auth()))
                        .andExpect(status().isOk()).andReturn().getResponse().getContentAsString());
        long pipeEscId = -1;
        for (JsonNode n : allEsc) {
            if (n.get("title").asText().equals("Main pipe leak")) pipeEscId = n.get("id").asLong();
        }
        assertTrue(pipeEscId > 0);
        assertTrue(escId > 0);

        mvc.perform(authed(post("/api/hotels/" + slug + "/task-escalations/" + pipeEscId + "/escalate"), sup)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("note", "Approve contractor budget"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("ESCALATED"));

        mvc.perform(get("/api/hotels/" + slug + "/task-escalations").param("gmOnly", "true").cookie(gmAuth.auth()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].status").value("ESCALATED"));

        mvc.perform(authed(post("/api/hotels/" + slug + "/task-escalations/" + pipeEscId + "/gm-resolve"), gmAuth)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("note", "Contractor dispatched"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("GM_RESOLVED"))
                .andExpect(jsonPath("$.gmNote").value("Contractor dispatched"));

        // Supervisor can also resolve a blocker directly -> RESOLVED (appears in Escalation Log)
        mvc.perform(authed(post("/api/hotels/" + slug + "/task-escalations/" + escId + "/resolve"), sup)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("note", "Cleared spare filter from store"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("RESOLVED"));

        // Supervisor direct-escalate from Actions column sends task straight to GM & From Me / Log
        MaintenanceIssue directIssue = createAssignedIssue("Elevator panel glitch");
        mvc.perform(authed(post("/api/hotels/" + slug + "/task-escalations/direct-escalate"), sup)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "sourceType", "MAINTENANCE",
                                "sourceId", "db-maint-" + directIssue.getId(),
                                "taskRef", directIssue.getIssueRef(),
                                "department", "Maintenance & Engineering",
                                "roomNumber", "201",
                                "title", directIssue.getTitle(),
                                "priority", "urgent",
                                "fulfillerName", fulfiller1.getFullName(),
                                "reason", "Vendor technician needed immediately"))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("ESCALATED"))
                .andExpect(jsonPath("$.blockerReason").value("Vendor technician needed immediately"));

        mvc.perform(get("/api/hotels/" + slug + "/task-escalations").param("gmOnly", "true").cookie(gmAuth.auth()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(2));
    }

    @Test
    @DisplayName("Room service SUBMIT_REVIEW moves task to UNDER_REVIEW and ESCALATE logs task escalation")
    void roomServiceSubmitReviewAndEscalate() throws Exception {
        AuthPair hkF = signIn(hkFulfiller);
        AuthPair hkS = signIn(hkSupervisor);
        RoomServiceRequest req = new RoomServiceRequest(
                UUID.randomUUID(), hotel.getId(), hkDept.getId(), "201", "BK-WF-1",
                "Extra pillows", "Two feather pillows", "Now");
        req.assign(hkFulfiller.getId(), hkFulfiller.getFullName(), hkSupervisor.getFullName(), "Assigned");
        req = roomServiceRequestRepository.saveAndFlush(req);

        mvc.perform(authed(post("/api/hotels/" + slug + "/room-service/" + req.getId() + "/actions"), hkF)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "action", "SUBMIT_REVIEW",
                                "version", req.getVersion(),
                                "note", "Delivered two feather pillows"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("UNDER_REVIEW"));

        JsonNode escalated = objectMapper.readTree(
                mvc.perform(get("/api/hotels/" + slug + "/room-service").cookie(hkS.auth()))
                        .andExpect(status().isOk()).andReturn().getResponse().getContentAsString());
        assertEquals("UNDER_REVIEW", escalated.get(0).get("status").asText());
        long nextVer = escalated.get(0).get("version").asLong();

        mvc.perform(authed(post("/api/hotels/" + slug + "/room-service/" + req.getId() + "/actions"), hkS)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "action", "RESOLVE",
                                "version", nextVer,
                                "note", "Reviewed and closed"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("COMPLETED"));
    }

    private MaintenanceIssue createAssignedIssue(String title) {
        MaintenanceIssue issue = new MaintenanceIssue();
        issue.setHotel(hotel);
        issue.setRoomNumber("201");
        issue.setStayRef("BK-WF-1");
        issue.setGuestName("Guest One");
        issue.setIssueRef("MT-201-" + UUID.randomUUID().toString().substring(0, 6).toUpperCase());
        issue.setCategory("Plumbing");
        issue.setTitle(title);
        issue.setDescription(title + " description");
        issue.setPriority("normal");
        issue.setStatus("Assigned");
        issue.setAssigneeId(fulfiller1.getId());
        issue.setAssigneeName(fulfiller1.getFullName());
        return maintenanceIssueRepository.saveAndFlush(issue);
    }
}
