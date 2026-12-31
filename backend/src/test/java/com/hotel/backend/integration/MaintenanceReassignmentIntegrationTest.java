package com.hotel.backend.integration;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.hotel.backend.model.Department;
import com.hotel.backend.model.Hotel;
import com.hotel.backend.model.MaintenanceIssue;
import com.hotel.backend.model.Role;
import com.hotel.backend.model.Room;
import com.hotel.backend.model.User;
import com.hotel.backend.repository.DepartmentRepository;
import com.hotel.backend.repository.FrontDeskNotificationRepository;
import com.hotel.backend.repository.HotelRepository;
import com.hotel.backend.repository.MaintenanceIssueRepository;
import com.hotel.backend.repository.RoomRepository;
import com.hotel.backend.repository.UserRepository;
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

import java.util.Map;

import static org.hamcrest.Matchers.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class MaintenanceReassignmentIntegrationTest {

    @Autowired private MockMvc mvc;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private HotelRepository hotelRepository;
    @Autowired private DepartmentRepository departmentRepository;
    @Autowired private UserRepository userRepository;
    @Autowired private RoomRepository roomRepository;
    @Autowired private MaintenanceIssueRepository maintenanceIssueRepository;
    @Autowired private FrontDeskNotificationRepository frontDeskNotificationRepository;
    @Autowired private PasswordEncoder passwordEncoder;

    private Hotel hotel;
    private Department maintDept;
    private User supervisor;
    private User fulfiller1;
    private User fulfiller2;
    private final String slug = "maint-reassign-test";

    @BeforeEach
    void setup() {
        hotel = hotelRepository.save(Hotel.builder().name("Maint Hotel").slug(slug).active(true).build());
        maintDept = departmentRepository.save(
                Department.builder().hotel(hotel).name("Maintenance & Engineering").active(true).build());

        supervisor = createUser("Aman Sup", "aman@mr.test", Role.SUPERVISOR, maintDept, "SUP-1");
        fulfiller1 = createUser("Raja Tech", "raja@mr.test", Role.FULFILLER, maintDept, "FUL-1");
        fulfiller2 = createUser("Joseph Tech", "joseph@mr.test", Role.FULFILLER, maintDept, "FUL-2");

        Room room = new Room();
        room.setHotel(hotel);
        room.setRoomNumber("113");
        room.setFloor(1);
        room.setTypeTag("DLX");
        room.setTypeFull("Deluxe");
        room.setOccupied(true);
        room.setBookingRef("BK-MR-1");
        room.setGuestName("Guest MR");
        roomRepository.save(room);
    }

    @AfterEach
    void cleanup() {
        maintenanceIssueRepository.deleteAll();
        frontDeskNotificationRepository.deleteAll();
        roomRepository.deleteAll();
        userRepository.deleteAll();
        departmentRepository.deleteAll();
        hotelRepository.deleteAll();
    }

    private User createUser(String name, String email, Role role, Department dept, String code) {
        return userRepository.save(User.builder()
                .fullName(name)
                .email(email)
                .password(passwordEncoder.encode("Pass#2026"))
                .role(role)
                .hotel(hotel)
                .department(dept)
                .employeeCode(code)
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
    @DisplayName("Maintenance reassign request -> Supervisor reassigns -> New fulfiller gets task & old fulfiller retains reassignedFromId")
    void maintenanceReassignWorkflow() throws Exception {
        MaintenanceIssue issue = new MaintenanceIssue();
        issue.setHotel(hotel);
        issue.setRoomNumber("113");
        issue.setStayRef("BK-MR-1");
        issue.setGuestName("Guest MR");
        issue.setIssueRef("MT-113-REAS01");
        issue.setCategory("Plumbing");
        issue.setTitle("Water leakage");
        issue.setDescription("Tap pipe leaking");
        issue.setPriority("urgent");
        issue.setStatus("Assigned");
        issue.setAssigneeId(fulfiller1.getId());
        issue.setAssigneeEmployeeCode(fulfiller1.getEmployeeCode());
        issue.setAssigneeName(fulfiller1.getFullName());
        issue = maintenanceIssueRepository.save(issue);

        AuthPair f1 = signIn(fulfiller1);
        AuthPair f2 = signIn(fulfiller2);
        AuthPair sup = signIn(supervisor);

        // 1. Fulfiller 1 requests reassignment
        mvc.perform(authed(post("/api/hotels/" + slug + "/maintenance-issues/" + issue.getId() + "/reassign-request"), f1)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("reason", "Shift schedule ending"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.reassignRequested").value(true))
                .andExpect(jsonPath("$.reassignReason").value("Shift schedule ending"))
                .andExpect(jsonPath("$.assigneeName").value("Raja Tech"));

        // 2. Old task-reassignments Request section endpoint is removed (404 / not found)
        mvc.perform(authed(get("/api/hotels/" + slug + "/task-reassignments"), sup))
                .andExpect(status().isNotFound());

        // 3. Maintenance Supervisor reassigns directly to Fulfiller 2
        mvc.perform(authed(post("/api/hotels/" + slug + "/maintenance-issues/" + issue.getId() + "/reassign"), sup)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "assigneeId", fulfiller2.getId(),
                                "note", "Reassigned to Joseph Tech"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.reassignRequested").value(false))
                .andExpect(jsonPath("$.assigneeId").value(fulfiller2.getId()))
                .andExpect(jsonPath("$.assigneeName").value("Joseph Tech"))
                .andExpect(jsonPath("$.reassignedFromId").value(fulfiller1.getId()))
                .andExpect(jsonPath("$.reassignedFromName").value("Raja Tech"))
                .andExpect(jsonPath("$.status").value("Assigned"));

        // 4. Fulfiller 2 sees the assigned task in assignedOnly query
        mvc.perform(authed(get("/api/hotels/" + slug + "/maintenance-issues?assignedOnly=true"), f2))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].assigneeId").value(fulfiller2.getId()))
                .andExpect(jsonPath("$[0].status").value("Assigned"));

        // 5. Fulfiller 1 also receives it with reassignedFromId == fulfiller1.id (shown in Completed with Reassigned tag)
        mvc.perform(authed(get("/api/hotels/" + slug + "/maintenance-issues?assignedOnly=true"), f1))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].reassignedFromId").value(fulfiller1.getId()))
                .andExpect(jsonPath("$[0].assigneeId").value(fulfiller2.getId()));
    }
}
