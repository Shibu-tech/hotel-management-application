package com.hotel.backend.integration;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.hotel.backend.dto.CreateGuestReminderRequest;
import com.hotel.backend.dto.GuestLoginRequest;
import com.hotel.backend.dto.LoginRequest;
import com.hotel.backend.dto.UpdateGuestReminderRequest;
import com.hotel.backend.dto.UpdateReminderStatusRequest;
import com.hotel.backend.dto.UpsertStayRequest;
import com.hotel.backend.model.Hotel;
import com.hotel.backend.model.Role;
import com.hotel.backend.model.User;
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

import java.time.LocalDate;
import java.time.ZoneId;

import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
class GuestReminderIntegrationTest {

    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private GuestReminderRepository guestReminderRepository;
    @Autowired private LostFoundClaimRepository claimRepository;
    @Autowired private LostFoundItemRepository itemRepository;
    @Autowired private GuestLostReportRepository reportRepository;
    @Autowired private FrontDeskNotificationRepository frontDeskNotificationRepository;
    @Autowired private FrontDeskRequestRepository frontDeskRequestRepository;
    @Autowired private FrontDeskRequestCategoryRepository frontDeskRequestCategoryRepository;
    @Autowired private MaintenanceIssueRepository maintenanceIssueRepository;
    @Autowired private VipGuestRepository vipGuestRepository;
    @Autowired private GuestOrderRepository guestOrderRepository;
    @Autowired private RoomServiceRequestRepository roomServiceRequestRepository;
    @Autowired private DishRepository dishRepository;
    @Autowired private RoomTypeRepository roomTypeRepository;
    @Autowired private GuestIdTypeRepository guestIdTypeRepository;
    @Autowired private RoomRepository roomRepository;
    @Autowired private FloorRepository floorRepository;
    @Autowired private UserRepository userRepository;
    @Autowired private DepartmentRepository departmentRepository;
    @Autowired private HotelRepository hotelRepository;
    @Autowired private PasswordEncoder passwordEncoder;
    @Autowired private LoginRateLimiter loginRateLimiter;

    private Hotel hotelA;
    private Hotel hotelB;

    private record AuthPair(Cookie authCookie, Cookie xsrfCookie) {}

    @BeforeEach
    void setUp() {
        loginRateLimiter.clearAll();
        claimRepository.deleteAll();
        reportRepository.deleteAll();
        itemRepository.deleteAll();
        guestReminderRepository.deleteAll();
        frontDeskNotificationRepository.deleteAll();
        frontDeskRequestRepository.deleteAll();
        frontDeskRequestCategoryRepository.deleteAll();
        maintenanceIssueRepository.deleteAll();
        vipGuestRepository.deleteAll();
        guestOrderRepository.deleteAll();
        roomServiceRequestRepository.deleteAll();
        dishRepository.deleteAll();
        roomRepository.deleteAll();
        roomTypeRepository.deleteAll();
        guestIdTypeRepository.deleteAll();
        floorRepository.deleteAll();
        userRepository.deleteAll();
        departmentRepository.deleteAll();
        hotelRepository.deleteAll();

        hotelA = hotelRepository.save(Hotel.builder()
                .name("Grand Horizon")
                .slug("grand-horizon")
                .active(true)
                .build());

        hotelB = hotelRepository.save(Hotel.builder()
                .name("Coastal Suites")
                .slug("coastal-suites")
                .active(true)
                .build());

        userRepository.save(User.builder()
                .fullName("Front Desk A")
                .email("fd.a@horizon.test")
                .password(passwordEncoder.encode("DeskPass#2026"))
                .role(Role.FRONT_DESK)
                .employeeCode("FD-A1")
                .hotel(hotelA)
                .active(true)
                .build());

        userRepository.save(User.builder()
                .fullName("Front Desk B")
                .email("fd.b@coastal.test")
                .password(passwordEncoder.encode("DeskPass#2026"))
                .role(Role.FRONT_DESK)
                .employeeCode("FD-B1")
                .hotel(hotelB)
                .active(true)
                .build());
    }

    @AfterEach
    void tearDown() {
        guestReminderRepository.deleteAll();
    }

    private AuthPair signInStaff(String email) throws Exception {
        MvcResult res = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                LoginRequest.builder().email(email).password("DeskPass#2026").build())))
                .andExpect(status().isOk())
                .andReturn();
        return new AuthPair(res.getResponse().getCookie("hotel_auth_token"), res.getResponse().getCookie("XSRF-TOKEN"));
    }

    private AuthPair signInGuest(Hotel hotel, String identifier) throws Exception {
        MvcResult res = mockMvc.perform(post("/api/guest-auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new GuestLoginRequest(hotel.getId(), identifier, roomNumberFor(hotel, identifier)))))
                .andExpect(status().isOk())
                .andReturn();
        return new AuthPair(res.getResponse().getCookie("hotel_guest_token"), res.getResponse().getCookie("XSRF-TOKEN"));
    }

    private String roomNumberFor(Hotel hotel, String identifier) {
        return roomRepository.findByHotelOrderByFloorAscRoomNumberAsc(hotel).stream()
                .filter(r -> identifier.contains("@") ? identifier.equalsIgnoreCase(r.getGuestEmail())
                        : com.hotel.backend.service.GuestContactHelper.phonesMatch(r.getGuestPhone(), identifier))
                .map(r -> r.getRoomNumber()).findFirst().orElse("unknown");
    }

    private void registerInHouseStay(AuthPair staff, String slug, String room, String guestName, String email) throws Exception {
        UpsertStayRequest req = new UpsertStayRequest();
        req.setRoomNumber(room);
        req.setGuestName(guestName);
        req.setGuestEmail(email);
        req.setCategory("in_house");
        req.setCheckInDate(LocalDate.now().toString());
        req.setCheckOutDate(LocalDate.now().plusDays(3).toString());
        req.setIdDocType("Passport");
        req.setIdDocNumber("P9876543");

        mockMvc.perform(post("/api/hotels/" + slug + "/stays")
                        .cookie(staff.authCookie(), staff.xsrfCookie())
                        .header("X-XSRF-TOKEN", staff.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(req)))
                .andExpect(status().isOk());
    }

    @Test
    @DisplayName("Guest creates reminder in Guest Portal -> visible & manageable at Front Desk, with strict room and tenant isolation")
    void guestToFrontDeskReminderLifecycle() throws Exception {
        AuthPair fdA = signInStaff("fd.a@horizon.test");
        AuthPair fdB = signInStaff("fd.b@coastal.test");

        registerInHouseStay(fdA, "grand-horizon", "402", "Anya Sharma", "anya@stay.test");
        registerInHouseStay(fdA, "grand-horizon", "403", "Liam Chen", "liam@stay.test");
        var vipRoom = roomRepository.findByHotelAndRoomNumber(hotelA, "402").orElseThrow();
        vipRoom.setVip(true);
        roomRepository.save(vipRoom);

        // Unauthenticated guest request fails with 401
        mockMvc.perform(get("/api/guest-reminders"))
                .andExpect(status().isUnauthorized());

        AuthPair guest402 = signInGuest(hotelA, "anya@stay.test");
        AuthPair guest403 = signInGuest(hotelA, "liam@stay.test");

        // Guest 402 creates a reminder (even if body tries to spoof room/guestName, backend binds to verified session)
        CreateGuestReminderRequest createReq = new CreateGuestReminderRequest();
        createReq.setRoom("999");
        createReq.setGuestName("Spoofed Name");
        createReq.setTitle("Wake-up Call");
        createReq.setText("Please call room telephone at 06:30 AM");
        createReq.setSpecialInstructions("Ring twice gently");
        createReq.setDueDateTime("Tomorrow, 06:30 AM");
        createReq.setPriority("vip");

        MvcResult createdRes = mockMvc.perform(post("/api/guest-reminders")
                        .cookie(guest402.authCookie(), guest402.xsrfCookie())
                        .header("X-XSRF-TOKEN", guest402.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(createReq)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.room").value("402"))
                .andExpect(jsonPath("$.guestName").value("Anya Sharma"))
                .andExpect(jsonPath("$.title").value("Wake-up Call"))
                .andExpect(jsonPath("$.dueDate").value("Tomorrow"))
                .andExpect(jsonPath("$.dueTime").value("06:30 AM"))
                .andExpect(jsonPath("$.dueDateTime").value("Tomorrow, 06:30 AM"))
                .andExpect(jsonPath("$.priority").value("vip"))
                .andExpect(jsonPath("$.status").value("pending"))
                .andReturn();

        mockMvc.perform(get("/api/hotels/grand-horizon/notifications")
                        .cookie(fdA.authCookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].hotelId").value(hotelA.getId()))
                .andExpect(jsonPath("$[0].category").value("GUEST_REMINDER_VIP"))
                .andExpect(jsonPath("$[0].actionTab").value("reminders"));
        mockMvc.perform(get("/api/hotels/coastal-suites/notifications")
                        .cookie(fdB.authCookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(0)));

        JsonNode createdJson = objectMapper.readTree(createdRes.getResponse().getContentAsString());
        String reminderId = createdJson.get("id").asText();

        // Guest 402 sees their reminder; Guest 403 does NOT see it
        mockMvc.perform(get("/api/guest-reminders")
                        .cookie(guest402.authCookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].id").value(reminderId));

        mockMvc.perform(get("/api/guest-reminders")
                        .cookie(guest403.authCookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(0)));

        // Guest 403 cannot update or delete Guest 402's reminder
        mockMvc.perform(patch("/api/guest-reminders/" + reminderId + "/status")
                        .cookie(guest403.authCookie(), guest403.xsrfCookie())
                        .header("X-XSRF-TOKEN", guest403.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new UpdateReminderStatusRequest("completed"))))
                .andExpect(status().isForbidden());

        mockMvc.perform(delete("/api/guest-reminders/" + reminderId)
                        .cookie(guest403.authCookie(), guest403.xsrfCookie())
                        .header("X-XSRF-TOKEN", guest403.xsrfCookie().getValue()))
                .andExpect(status().isForbidden());

        // Front Desk of Hotel A sees Guest 402's reminder
        mockMvc.perform(get("/api/hotels/grand-horizon/reminders")
                        .cookie(fdA.authCookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].room").value("402"))
                .andExpect(jsonPath("$[0].guestName").value("Anya Sharma"))
                .andExpect(jsonPath("$[0].title").value("Wake-up Call"));

        // Cross-tenant Front Desk B cannot access Hotel A's reminders
        mockMvc.perform(get("/api/hotels/grand-horizon/reminders")
                        .cookie(fdB.authCookie()))
                .andExpect(status().isForbidden());

        // Front Desk A updates reminder time & marks completed -> Guest 402 sees completed status
        UpdateGuestReminderRequest updateReq = new UpdateGuestReminderRequest();
        updateReq.setDueTime("06:15");
        updateReq.setDueDateTime("Tomorrow, 06:15");
        updateReq.setAssignedTo("Sunita Patel (Front Desk)");

        mockMvc.perform(patch("/api/hotels/grand-horizon/reminders/" + reminderId)
                        .cookie(fdA.authCookie(), fdA.xsrfCookie())
                        .header("X-XSRF-TOKEN", fdA.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(updateReq)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.dueTime").value("06:15"))
                .andExpect(jsonPath("$.assignedTo").value("Sunita Patel (Front Desk)"));

        mockMvc.perform(patch("/api/hotels/grand-horizon/reminders/" + reminderId + "/status")
                        .cookie(fdA.authCookie(), fdA.xsrfCookie())
                        .header("X-XSRF-TOKEN", fdA.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new UpdateReminderStatusRequest("completed"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("completed"))
                .andExpect(jsonPath("$.alarm.state").value("completed"));

        mockMvc.perform(get("/api/guest-reminders")
                        .cookie(guest402.authCookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].status").value("completed"))
                .andExpect(jsonPath("$[0].dueTime").value("06:15"));
        mockMvc.perform(get("/api/hotels/grand-horizon/reminders")
                        .cookie(fdA.authCookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].status").value("completed"));

        // Front Desk A creates a reminder for Room 402 -> Guest 402 sees it too
        CreateGuestReminderRequest fdCreate = new CreateGuestReminderRequest();
        fdCreate.setRoom("402");
        fdCreate.setGuestName("Anya Sharma");
        fdCreate.setTitle("Airport Limo Ready");
        fdCreate.setText("Driver waiting at portico");
        fdCreate.setDueTime("10:00");
        fdCreate.setPriority("vip");

        mockMvc.perform(post("/api/hotels/grand-horizon/reminders")
                        .cookie(fdA.authCookie(), fdA.xsrfCookie())
                        .header("X-XSRF-TOKEN", fdA.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(fdCreate)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.room").value("402"));

        mockMvc.perform(get("/api/guest-reminders")
                        .cookie(guest402.authCookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(2)));

        // After Room 402 checkout and new guest check-in, new guest does NOT see previous guest's reminders
        mockMvc.perform(post("/api/hotels/grand-horizon/stays/402/check-out")
                        .cookie(fdA.authCookie(), fdA.xsrfCookie())
                        .header("X-XSRF-TOKEN", fdA.xsrfCookie().getValue()))
                .andExpect(status().isOk());

        mockMvc.perform(get("/api/guest-reminders")
                        .cookie(guest402.authCookie()))
                .andExpect(status().isUnauthorized());

        registerInHouseStay(fdA, "grand-horizon", "402", "New Guest", "new@stay.test");
        AuthPair newGuest402 = signInGuest(hotelA, "new@stay.test");
        mockMvc.perform(get("/api/guest-reminders")
                        .cookie(newGuest402.authCookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(0)));

        // Front Desk A can delete reminder
        mockMvc.perform(delete("/api/hotels/grand-horizon/reminders/" + reminderId)
                        .cookie(fdA.authCookie(), fdA.xsrfCookie())
                        .header("X-XSRF-TOKEN", fdA.xsrfCookie().getValue()))
                .andExpect(status().isNoContent());
        mockMvc.perform(get("/api/hotels/grand-horizon/reminders")
                        .cookie(fdA.authCookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].title").value("Airport Limo Ready"));

        // Guest creating reminder with time-only dueDateTime ("09:45 PM") preserves exact chosen time
        // and leaves alertAtMs unscheduled until Front Desk manually sets an alarm.
        long requestedMs = System.currentTimeMillis() + 3_600_000L;
        CreateGuestReminderRequest timeOnlyReq = new CreateGuestReminderRequest();
        timeOnlyReq.setTitle("Luggage Collection");
        timeOnlyReq.setDueDateTime("09:45 PM");
        timeOnlyReq.setDueDate("09:45 PM");
        timeOnlyReq.setDueTime("09:45 PM");
        timeOnlyReq.setRequestedAtMs(requestedMs);
        long expectedScheduledMs = LocalDate.now(ZoneId.of("Asia/Kolkata")).plusDays(1)
                .atTime(21, 45).atZone(ZoneId.of("Asia/Kolkata")).toInstant().toEpochMilli();

        MvcResult guestManualRes = mockMvc.perform(post("/api/guest-reminders")
                        .cookie(newGuest402.authCookie(), newGuest402.xsrfCookie())
                        .header("X-XSRF-TOKEN", newGuest402.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(timeOnlyReq)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.dueDate").value("Tomorrow"))
                .andExpect(jsonPath("$.dueTime").value("09:45 PM"))
                .andExpect(jsonPath("$.dueDateTime").value("Tomorrow, 09:45 PM"))
                .andExpect(jsonPath("$.requestedAtMs").value(expectedScheduledMs))
                .andExpect(jsonPath("$.alertAtMs").isEmpty())
                .andExpect(jsonPath("$.alarm.state").value("unscheduled"))
                .andReturn();

        String guestRemId = objectMapper.readTree(guestManualRes.getResponse().getContentAsString()).get("id").asText();
        long fdAlarmMs = System.currentTimeMillis() + 120_000L;
        UpdateGuestReminderRequest setAlarmReq = new UpdateGuestReminderRequest();
        setAlarmReq.setAlertAtMs(fdAlarmMs);
        setAlarmReq.setAlarmState("scheduled");

        mockMvc.perform(patch("/api/hotels/grand-horizon/reminders/" + guestRemId)
                        .cookie(fdA.authCookie(), fdA.xsrfCookie())
                        .header("X-XSRF-TOKEN", fdA.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(setAlarmReq)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.alertAtMs").value(fdAlarmMs))
                .andExpect(jsonPath("$.alarm.state").value("scheduled"));
    }
}
