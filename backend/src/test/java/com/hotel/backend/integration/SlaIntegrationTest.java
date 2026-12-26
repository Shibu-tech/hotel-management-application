package com.hotel.backend.integration;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.hotel.backend.dto.LoginRequest;
import com.hotel.backend.dto.SlaDtos.UpdateSlaTargetInput;
import com.hotel.backend.dto.SlaDtos.UpdateSlaTargetsRequest;
import com.hotel.backend.model.*;
import com.hotel.backend.repository.*;
import com.hotel.backend.security.LoginRateLimiter;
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
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import java.time.Instant;
import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;

import static org.hamcrest.Matchers.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
class SlaIntegrationTest {

    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private SlaTargetRepository slaTargetRepository;
    @Autowired private RoomServiceRequestRepository roomServiceRequestRepository;
    @Autowired private MaintenanceIssueRepository maintenanceIssueRepository;
    @Autowired private GuestOrderRepository guestOrderRepository;
    @Autowired private FrontDeskRequestRepository frontDeskRequestRepository;
    @Autowired private FrontDeskNotificationRepository frontDeskNotificationRepository;
    @Autowired private FrontDeskRequestCategoryRepository frontDeskRequestCategoryRepository;
    @Autowired private GuestReminderRepository guestReminderRepository;
    @Autowired private LostFoundClaimRepository lostFoundClaimRepository;
    @Autowired private LostFoundItemRepository lostFoundItemRepository;
    @Autowired private GuestLostReportRepository guestLostReportRepository;
    @Autowired private VipGuestRepository vipGuestRepository;
    @Autowired private DishRepository dishRepository;
    @Autowired private RoomRepository roomRepository;
    @Autowired private RoomTypeRepository roomTypeRepository;
    @Autowired private GuestIdTypeRepository guestIdTypeRepository;
    @Autowired private FloorRepository floorRepository;
    @Autowired private UserRepository userRepository;
    @Autowired private DepartmentRepository departmentRepository;
    @Autowired private HotelRepository hotelRepository;
    @Autowired private PasswordEncoder passwordEncoder;
    @Autowired private LoginRateLimiter loginRateLimiter;

    private Hotel hotelA;
    private Hotel hotelB;
    private Department hkA;
    private Department maintA;
    private User hkFulfillerA;
    private User hkFulfillerA2;

    private record AuthPair(Cookie authCookie, Cookie xsrfCookie) {}

    @BeforeEach
    void setUp() {
        loginRateLimiter.clearAll();
        slaTargetRepository.deleteAll();
        roomServiceRequestRepository.deleteAll();
        maintenanceIssueRepository.deleteAll();
        guestOrderRepository.deleteAll();
        frontDeskNotificationRepository.deleteAll();
        frontDeskRequestRepository.deleteAll();
        frontDeskRequestCategoryRepository.deleteAll();
        guestReminderRepository.deleteAll();
        lostFoundClaimRepository.deleteAll();
        guestLostReportRepository.deleteAll();
        lostFoundItemRepository.deleteAll();
        vipGuestRepository.deleteAll();
        dishRepository.deleteAll();
        roomRepository.deleteAll();
        roomTypeRepository.deleteAll();
        guestIdTypeRepository.deleteAll();
        floorRepository.deleteAll();
        userRepository.deleteAll();
        departmentRepository.deleteAll();
        hotelRepository.deleteAll();

        hotelA = hotelRepository.save(Hotel.builder().name("Palm Court").slug("palm-court").active(true).build());
        hotelB = hotelRepository.save(Hotel.builder().name("Other Hotel").slug("other-hotel").active(true).build());

        hkA = departmentRepository.save(Department.builder().hotel(hotelA).name("Housekeeping").active(true).build());
        maintA = departmentRepository.save(Department.builder().hotel(hotelA).name("Maintenance").active(true).build());

        userRepository.save(User.builder()
                .fullName("GM Palm")
                .email("gm@palm.test")
                .password(passwordEncoder.encode("Pass#2026"))
                .role(Role.GENERAL_MANAGER)
                .employeeCode("GM-1")
                .hotel(hotelA)
                .active(true)
                .build());

        userRepository.save(User.builder()
                .fullName("GM Other")
                .email("gm@other.test")
                .password(passwordEncoder.encode("Pass#2026"))
                .role(Role.GENERAL_MANAGER)
                .employeeCode("GM-2")
                .hotel(hotelB)
                .active(true)
                .build());

        hkFulfillerA = userRepository.save(User.builder()
                .fullName("Meera HK")
                .email("meera@palm.test")
                .password(passwordEncoder.encode("Pass#2026"))
                .role(Role.FULFILLER)
                .employeeCode("HK-1")
                .hotel(hotelA)
                .department(hkA)
                .active(true)
                .build());

        hkFulfillerA2 = userRepository.save(User.builder()
                .fullName("Rohan HK")
                .email("rohan@palm.test")
                .password(passwordEncoder.encode("Pass#2026"))
                .role(Role.FULFILLER)
                .employeeCode("HK-2")
                .hotel(hotelA)
                .department(hkA)
                .active(true)
                .build());

        userRepository.save(User.builder()
                .fullName("Supervisor HK")
                .email("sup.hk@palm.test")
                .password(passwordEncoder.encode("Pass#2026"))
                .role(Role.SUPERVISOR)
                .employeeCode("SUP-1")
                .hotel(hotelA)
                .department(hkA)
                .active(true)
                .build());
    }

    private AuthPair signIn(String email) throws Exception {
        MvcResult res = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                LoginRequest.builder().email(email).password("Pass#2026").build())))
                .andExpect(status().isOk())
                .andReturn();
        return new AuthPair(res.getResponse().getCookie("hotel_auth_token"), res.getResponse().getCookie("XSRF-TOKEN"));
    }

    @Test
    @DisplayName("SLA endpoints enforce auth, multi-tenant & RBAC scoping, target updates, and authoritative timestamps")
    void slaEndToEndFlow() throws Exception {
        // Unauthenticated -> 401
        mockMvc.perform(get("/api/hotels/palm-court/sla"))
                .andExpect(status().isUnauthorized());

        AuthPair gmA = signIn("gm@palm.test");
        AuthPair gmB = signIn("gm@other.test");
        AuthPair hkStaff = signIn("meera@palm.test");
        AuthPair hkSup = signIn("sup.hk@palm.test");

        // Cross-tenant GM B cannot read or update Hotel A SLA
        mockMvc.perform(get("/api/hotels/palm-court/sla").cookie(gmB.authCookie()))
                .andExpect(status().isForbidden());

        UpdateSlaTargetsRequest validUpdate = new UpdateSlaTargetsRequest(List.of(
                new UpdateSlaTargetInput("housekeeping", 120, 600, 95)
        ));
        mockMvc.perform(put("/api/hotels/palm-court/sla/targets")
                        .cookie(gmB.authCookie(), gmB.xsrfCookie())
                        .header("X-XSRF-TOKEN", gmB.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(validUpdate)))
                .andExpect(status().isForbidden());

        // Fulfiller cannot update SLA targets
        mockMvc.perform(put("/api/hotels/palm-court/sla/targets")
                        .cookie(hkStaff.authCookie(), hkStaff.xsrfCookie())
                        .header("X-XSRF-TOKEN", hkStaff.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(validUpdate)))
                .andExpect(status().isForbidden());

        // Invalid target (fulfilment < response) rejected with 400
        UpdateSlaTargetsRequest invalidUpdate = new UpdateSlaTargetsRequest(List.of(
                new UpdateSlaTargetInput("housekeeping", 600, 120, 95)
        ));
        mockMvc.perform(put("/api/hotels/palm-court/sla/targets")
                        .cookie(gmA.authCookie(), gmA.xsrfCookie())
                        .header("X-XSRF-TOKEN", gmA.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(invalidUpdate)))
                .andExpect(status().isBadRequest());

        // GM A updates Housekeeping targets cleanly
        mockMvc.perform(put("/api/hotels/palm-court/sla/targets")
                        .cookie(gmA.authCookie(), gmA.xsrfCookie())
                        .header("X-XSRF-TOKEN", gmA.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(validUpdate)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.departmentKey=='housekeeping')].responseTargetSeconds", contains(120)))
                .andExpect(jsonPath("$[?(@.departmentKey=='housekeeping')].fulfilmentTargetSeconds", contains(600)));

        // Create a Housekeeping RoomServiceRequest and a Maintenance issue
        RoomServiceRequest rsReq = new RoomServiceRequest(
                UUID.randomUUID(), hotelA.getId(), hkA.getId(), "204", "STAY-204",
                "Fresh towels", "Two extra bath towels", "Guest A");
        rsReq = roomServiceRequestRepository.saveAndFlush(rsReq);

        MaintenanceIssue maintIssue = new MaintenanceIssue();
        maintIssue.setHotel(hotelA);
        maintIssue.setRoomNumber("106");
        maintIssue.setIssueRef("MT-106-1");
        maintIssue.setCategory("Plumbing");
        maintIssue.setTitle("Leaky tap");
        maintIssue.setDescription("Tap drips");
        maintIssue.setStatus("Unassigned");
        maintIssue.setActiveForGuest(true);
        maintenanceIssueRepository.saveAndFlush(maintIssue);

        // Auto/supervisor routing does NOT count as staff response
        mockMvc.perform(post("/api/hotels/palm-court/room-service/" + rsReq.getId() + "/actions")
                        .cookie(hkSup.authCookie(), hkSup.xsrfCookie())
                        .header("X-XSRF-TOKEN", hkSup.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"action\":\"ASSIGN\",\"version\":" + rsReq.getVersion() + ",\"assigneeId\":" + hkFulfillerA.getId() + "}"))
                .andExpect(status().isOk());

        RoomServiceRequest afterAssign = roomServiceRequestRepository.findById(rsReq.getId()).orElseThrow();
        assertNull(afterAssign.getAcknowledgedAt(), "Routing/assignment must not record staff acknowledgement");

        // Fulfiller starts task -> records first acknowledgedAt
        mockMvc.perform(post("/api/hotels/palm-court/room-service/" + rsReq.getId() + "/actions")
                        .cookie(hkStaff.authCookie(), hkStaff.xsrfCookie())
                        .header("X-XSRF-TOKEN", hkStaff.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"action\":\"START\",\"version\":" + afterAssign.getVersion() + "}"))
                .andExpect(status().isOk());

        RoomServiceRequest afterStart = roomServiceRequestRepository.findById(rsReq.getId()).orElseThrow();
        Instant firstAck = afterStart.getAcknowledgedAt();
        assertNotNull(firstAck, "START must record first staff acknowledgement");

        // Reassigning task must NOT reset createdAt or acknowledgedAt
        mockMvc.perform(post("/api/hotels/palm-court/room-service/" + rsReq.getId() + "/actions")
                        .cookie(hkSup.authCookie(), hkSup.xsrfCookie())
                        .header("X-XSRF-TOKEN", hkSup.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"action\":\"ASSIGN\",\"version\":" + afterStart.getVersion() + ",\"assigneeId\":" + hkFulfillerA2.getId() + "}"))
                .andExpect(status().isOk());

        RoomServiceRequest afterReassign = roomServiceRequestRepository.findById(rsReq.getId()).orElseThrow();
        assertEquals(afterAssign.getCreatedAt(), afterReassign.getCreatedAt());
        assertEquals(firstAck, afterReassign.getAcknowledgedAt());

        // GM A sees BOTH Housekeeping & Maintenance requests and canManageTargets=true
        MvcResult gmMonitor = mockMvc.perform(get("/api/hotels/palm-court/sla?range=all")
                        .cookie(gmA.authCookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.canManageTargets").value(true))
                .andExpect(jsonPath("$.requests", hasSize(2)))
                .andExpect(jsonPath("$.overallMetrics.avgResponseCount").value(1))
                .andReturn();

        JsonNode gmJson = objectMapper.readTree(gmMonitor.getResponse().getContentAsString());
        assertTrue(gmJson.get("teams").size() >= 5);

        // Housekeeping Fulfiller A sees ONLY Housekeeping (zero Maintenance leak) and canManageTargets=false
        mockMvc.perform(get("/api/hotels/palm-court/sla?range=all&department=maintenance")
                        .cookie(hkStaff.authCookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.canManageTargets").value(false))
                .andExpect(jsonPath("$.departmentKey").value("housekeeping"))
                .andExpect(jsonPath("$.requests", hasSize(1)))
                .andExpect(jsonPath("$.requests[0].departmentKey").value("housekeeping"));
    }

    @AfterEach
    void tearDown() {
        slaTargetRepository.deleteAll();
        maintenanceIssueRepository.deleteAll();
        roomServiceRequestRepository.deleteAll();
        guestOrderRepository.deleteAll();
        frontDeskRequestRepository.deleteAll();
        roomRepository.deleteAll();
        userRepository.deleteAll();
        departmentRepository.deleteAll();
        hotelRepository.deleteAll();
    }
}
