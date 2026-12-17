package com.hotel.backend.integration;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.hotel.backend.dto.*;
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

import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
class LostFoundIntegrationTest {

    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private LostFoundClaimRepository claimRepository;
    @Autowired private LostFoundItemRepository itemRepository;
    @Autowired private GuestLostReportRepository reportRepository;
    @Autowired private GuestReminderRepository guestReminderRepository;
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
        claimRepository.deleteAll();
        reportRepository.deleteAll();
        itemRepository.deleteAll();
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
    @DisplayName("Front Desk publishes found items -> Guest Portal hides sensitive items, claims visible items, files lost reports, with cross-tenant isolation")
    void lostFoundEndToEndLifecycle() throws Exception {
        AuthPair fdA = signInStaff("fd.a@horizon.test");
        AuthPair fdB = signInStaff("fd.b@coastal.test");

        registerInHouseStay(fdA, "grand-horizon", "402", "Anya Sharma", "anya@stay.test");
        registerInHouseStay(fdA, "grand-horizon", "403", "Liam Chen", "liam@stay.test");

        // Unauthenticated guest fails with 401
        mockMvc.perform(get("/api/guest-lost-found"))
                .andExpect(status().isUnauthorized());

        // Front Desk A publishes 1 non-sensitive item and 1 sensitive item
        CreateLostFoundItemRequest publicReq = new CreateLostFoundItemRequest();
        publicReq.setName("Blue Umbrella");
        publicReq.setCategory("Accessories");
        publicReq.setFoundLocation("Main Lobby");
        publicReq.setFoundDate("Mon, 14 Dec");
        publicReq.setSensitive(false);
        publicReq.setPhoto("data:image/jpeg;base64,abc123");

        MvcResult publicRes = mockMvc.perform(post("/api/hotels/grand-horizon/lost-found/items")
                        .cookie(fdA.authCookie(), fdA.xsrfCookie())
                        .header("X-XSRF-TOKEN", fdA.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(publicReq)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.name").value("Blue Umbrella"))
                .andExpect(jsonPath("$.lifecycleStatus").value("Unclaimed"))
                .andExpect(jsonPath("$.photo").value("data:image/jpeg;base64,abc123"))
                .andReturn();

        String publicItemId = objectMapper.readTree(publicRes.getResponse().getContentAsString()).get("id").asText();

        CreateLostFoundItemRequest sensitiveReq = new CreateLostFoundItemRequest();
        sensitiveReq.setName("Gold Passport Wallet");
        sensitiveReq.setCategory("Valuables");
        sensitiveReq.setFoundLocation("Spa Locker");
        sensitiveReq.setSensitive(true);
        sensitiveReq.setPhoto("data:image/jpeg;base64,shouldBeStripped");

        MvcResult sensRes = mockMvc.perform(post("/api/hotels/grand-horizon/lost-found/items")
                        .cookie(fdA.authCookie(), fdA.xsrfCookie())
                        .header("X-XSRF-TOKEN", fdA.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(sensitiveReq)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.sensitive").value(true))
                .andExpect(jsonPath("$.photo").isEmpty())
                .andReturn();

        String sensitiveItemId = objectMapper.readTree(sensRes.getResponse().getContentAsString()).get("id").asText();

        // Cross-tenant Front Desk B cannot read or mutate Hotel A Lost & Found
        mockMvc.perform(get("/api/hotels/grand-horizon/lost-found")
                        .cookie(fdB.authCookie()))
                .andExpect(status().isForbidden());

        // Guest 402 sees ONLY non-sensitive item + restrictedCount = 1
        AuthPair guest402 = signInGuest(hotelA, "anya@stay.test");
        AuthPair guest403 = signInGuest(hotelA, "liam@stay.test");

        mockMvc.perform(get("/api/guest-lost-found")
                        .cookie(guest402.authCookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.foundItems", hasSize(1)))
                .andExpect(jsonPath("$.foundItems[0].name").value("Blue Umbrella"))
                .andExpect(jsonPath("$.restrictedCount").value(1));

        // Guest cannot claim a sensitive item directly
        ClaimLostFoundItemRequest claimReq = new ClaimLostFoundItemRequest();
        claimReq.setMessage("Has small silver star sticker inside.");
        mockMvc.perform(post("/api/guest-lost-found/items/" + sensitiveItemId + "/claim")
                        .cookie(guest402.authCookie(), guest402.xsrfCookie())
                        .header("X-XSRF-TOKEN", guest402.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(claimReq)))
                .andExpect(status().isBadRequest());

        // Guest 402 claims non-sensitive Blue Umbrella
        MvcResult claimRes = mockMvc.perform(post("/api/guest-lost-found/items/" + publicItemId + "/claim")
                        .cookie(guest402.authCookie(), guest402.xsrfCookie())
                        .header("X-XSRF-TOKEN", guest402.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(claimReq)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.room").value("402"))
                .andExpect(jsonPath("$.status").value("pending_verification"))
                .andReturn();

        String claimId = objectMapper.readTree(claimRes.getResponse().getContentAsString()).get("id").asText();

        // Guest 402 submits a missing item report
        CreateGuestLostReportRequest reportReq = new CreateGuestLostReportRequest();
        reportReq.setItemName("Silver AirPods Case");
        reportReq.setCategory("Electronics & Gadgets");
        reportReq.setDescription("Left near poolside lounger #4");
        reportReq.setLastLocation("Infinity Pool");
        reportReq.setDateLost("Today");
        reportReq.setTimeLost("Afternoon (12:00 - 16:00)");
        reportReq.setPhotoUrl("data:image/jpeg;base64,guestphoto123");

        MvcResult reportRes = mockMvc.perform(post("/api/guest-lost-found/reports")
                        .cookie(guest402.authCookie(), guest402.xsrfCookie())
                        .header("X-XSRF-TOKEN", guest402.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(reportReq)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.room").value("402"))
                .andExpect(jsonPath("$.status").value("Reported"))
                .andExpect(jsonPath("$.lastLocation").value("Infinity Pool"))
                .andExpect(jsonPath("$.timeLost").value("Afternoon (12:00 - 16:00)"))
                .andExpect(jsonPath("$.photoUrl").value("data:image/jpeg;base64,guestphoto123"))
                .andExpect(jsonPath("$.history[0].status").value("Reported"))
                .andExpect(jsonPath("$.history[1].status").value("Searching"))
                .andReturn();

        String reportId = objectMapper.readTree(reportRes.getResponse().getContentAsString()).get("id").asText();

        // Guest 403 does NOT see Guest 402's missing item report
        mockMvc.perform(get("/api/guest-lost-found")
                        .cookie(guest403.authCookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.lostReports", hasSize(0)));

        // Front Desk A sees both items, the pending claim, and the missing item report
        mockMvc.perform(get("/api/hotels/grand-horizon/lost-found")
                        .cookie(fdA.authCookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.foundItems", hasSize(2)))
                .andExpect(jsonPath("$.claims", hasSize(1)))
                .andExpect(jsonPath("$.claims[0].room").value("402"))
                .andExpect(jsonPath("$.lostReports", hasSize(1)))
                .andExpect(jsonPath("$.lostReports[0].itemName").value("Silver AirPods Case"));

        // Front Desk A releases the claim -> found item automatically becomes Claimed
        mockMvc.perform(post("/api/hotels/grand-horizon/lost-found/claims/" + claimId + "/release")
                        .cookie(fdA.authCookie(), fdA.xsrfCookie())
                        .header("X-XSRF-TOKEN", fdA.xsrfCookie().getValue()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("released"));

        // Front Desk A can manually mark an item Claimed (walk-in) or back to Unclaimed
        mockMvc.perform(patch("/api/hotels/grand-horizon/lost-found/items/" + sensitiveItemId + "/status")
                        .cookie(fdA.authCookie(), fdA.xsrfCookie())
                        .header("X-XSRF-TOKEN", fdA.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"lifecycleStatus\":\"Claimed\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.lifecycleStatus").value("Claimed"))
                .andExpect(jsonPath("$.claimed").value(true));

        mockMvc.perform(get("/api/hotels/grand-horizon/lost-found")
                        .cookie(fdA.authCookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.foundItems[0].lifecycleStatus").value("Claimed"))
                .andExpect(jsonPath("$.foundItems[1].lifecycleStatus").value("Claimed"));

        mockMvc.perform(patch("/api/hotels/grand-horizon/lost-found/items/" + sensitiveItemId + "/status")
                        .cookie(fdA.authCookie(), fdA.xsrfCookie())
                        .header("X-XSRF-TOKEN", fdA.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"lifecycleStatus\":\"Unclaimed\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.lifecycleStatus").value("Unclaimed"))
                .andExpect(jsonPath("$.claimed").value(false));

        // Front Desk A updates the missing report status & staffNotes -> Guest 402 sees it
        UpdateGuestLostReportRequest updateReportReq = new UpdateGuestLostReportRequest();
        updateReportReq.setStatus("Item Found");
        updateReportReq.setStaffNotes("Found by pool attendant, ready at reception.");

        mockMvc.perform(patch("/api/hotels/grand-horizon/lost-found/reports/" + reportId)
                        .cookie(fdA.authCookie(), fdA.xsrfCookie())
                        .header("X-XSRF-TOKEN", fdA.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(updateReportReq)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("Item Found"))
                .andExpect(jsonPath("$.staffNotes").value("Found by pool attendant, ready at reception."));

        mockMvc.perform(get("/api/guest-lost-found")
                        .cookie(guest402.authCookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.lostReports[0].status").value("Item Found"))
                .andExpect(jsonPath("$.lostReports[0].staffNotes").value("Found by pool attendant, ready at reception."))
                .andExpect(jsonPath("$.lostReports[0].history[2].status").value("Item Found"));

        // Front Desk A can also mark a missing report as Not Found -> Guest 402 sees it
        UpdateGuestLostReportRequest notFoundReq = new UpdateGuestLostReportRequest();
        notFoundReq.setStatus("Not Found");

        mockMvc.perform(patch("/api/hotels/grand-horizon/lost-found/reports/" + reportId)
                        .cookie(fdA.authCookie(), fdA.xsrfCookie())
                        .header("X-XSRF-TOKEN", fdA.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(notFoundReq)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("Not Found"));

        mockMvc.perform(get("/api/guest-lost-found")
                        .cookie(guest402.authCookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.lostReports[0].status").value("Not Found"))
                .andExpect(jsonPath("$.lostReports[0].history[3].status").value("Not Found"));
    }
}
