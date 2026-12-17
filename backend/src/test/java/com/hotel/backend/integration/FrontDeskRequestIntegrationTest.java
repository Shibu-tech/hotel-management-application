package com.hotel.backend.integration;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.hotel.backend.dto.FrontDeskRequestDtos.*;
import com.hotel.backend.dto.GuestLoginRequest;
import com.hotel.backend.dto.LoginRequest;
import com.hotel.backend.model.Hotel;
import com.hotel.backend.model.Role;
import com.hotel.backend.model.Room;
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

import java.util.List;

import static org.hamcrest.Matchers.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
class FrontDeskRequestIntegrationTest {

    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private FrontDeskRequestRepository frontDeskRequestRepository;
    @Autowired private FrontDeskRequestCategoryRepository frontDeskRequestCategoryRepository;
    @Autowired private FrontDeskNotificationRepository frontDeskNotificationRepository;
    @Autowired private VipGuestRepository vipGuestRepository;
    @Autowired private GuestOrderRepository guestOrderRepository;
    @Autowired private RoomServiceRequestRepository roomServiceRequestRepository;
    @Autowired private DishRepository dishRepository;
    @Autowired private RoomRepository roomRepository;
    @Autowired private RoomTypeRepository roomTypeRepository;
    @Autowired private GuestIdTypeRepository guestIdTypeRepository;
    @Autowired private FloorRepository floorRepository;
    @Autowired private DepartmentRepository departmentRepository;
    @Autowired private UserRepository userRepository;
    @Autowired private HotelRepository hotelRepository;
    @Autowired private PasswordEncoder passwordEncoder;
    @Autowired private LoginRateLimiter loginRateLimiter;

    private Hotel hotel;
    private Hotel otherHotel;
    private Room room101;

    private record AuthPair(Cookie authCookie, Cookie xsrfCookie) {}

    @BeforeEach
    void setUp() {
        cleanAll();
        hotel = hotelRepository.save(Hotel.builder().name("Horizon Grand").slug("horizon-grand").active(true).build());
        otherHotel = hotelRepository.save(Hotel.builder().name("Other Palace").slug("other-palace").active(true).build());

        userRepository.save(User.builder()
                .fullName("Front Desk Lead")
                .email("fd@horizon.local")
                .password(passwordEncoder.encode("Secret123!"))
                .role(Role.FRONT_DESK)
                .hotel(hotel)
                .active(true)
                .build());

        userRepository.save(User.builder()
                .fullName("Other FD")
                .email("fd@other.local")
                .password(passwordEncoder.encode("Secret123!"))
                .role(Role.FRONT_DESK)
                .hotel(otherHotel)
                .active(true)
                .build());

        Room r = new Room();
        r.setHotel(hotel);
        r.setRoomNumber("101");
        r.setFloor(1);
        r.setTypeTag("DLX");
        r.setTypeFull("Deluxe Suite");
        r.setOccupied(true);
        r.setBadgeStatus("OCCUPIED");
        r.setReadiness("ready");
        r.setGuestName("Aarav Mehta");
        r.setGuestPhone("+919820144021");
        r.setGuestEmail("aarav@guest.local");
        r.setBookingRef("STAY-101-A");
        room101 = roomRepository.save(r);
    }

    @AfterEach
    void tearDown() {
        cleanAll();
    }

    private void cleanAll() {
        loginRateLimiter.clearAll();
        frontDeskNotificationRepository.deleteAll();
        frontDeskRequestRepository.deleteAll();
        frontDeskRequestCategoryRepository.deleteAll();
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
    }

    private AuthPair loginStaff(String email, String password) throws Exception {
        MvcResult result = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new LoginRequest(email, password, null))))
                .andExpect(status().isOk())
                .andReturn();
        return new AuthPair(
                result.getResponse().getCookie("hotel_auth_token"),
                result.getResponse().getCookie("XSRF-TOKEN")
        );
    }

    private AuthPair loginGuest(Long hotelId, String identifier) throws Exception {
        GuestLoginRequest req = new GuestLoginRequest();
        req.setHotelId(hotelId);
        req.setIdentifier(identifier);
        req.setRoomNumber(roomRepository.findByHotelOrderByFloorAscRoomNumberAsc(hotelRepository.findById(hotelId).orElseThrow())
                .stream().filter(r -> identifier.contains("@") ? identifier.equalsIgnoreCase(r.getGuestEmail())
                        : com.hotel.backend.service.GuestContactHelper.phonesMatch(r.getGuestPhone(), identifier))
                .map(r -> r.getRoomNumber()).findFirst().orElse("unknown"));
        MvcResult result = mockMvc.perform(post("/api/guest-auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(req)))
                .andExpect(status().isOk())
                .andReturn();
        return new AuthPair(
                result.getResponse().getCookie("hotel_guest_token"),
                result.getResponse().getCookie("XSRF-TOKEN")
        );
    }

    @Test
    void frontDeskCategoryCrudSyncsToGuestPortalAndEndToEndRequestFlowWorks() throws Exception {
        AuthPair fd = loginStaff("fd@horizon.local", "Secret123!");
        AuthPair otherFd = loginStaff("fd@other.local", "Secret123!");
        AuthPair guest = loginGuest(hotel.getId(), "aarav@guest.local");

        // 1. FD lists default categories and adds a custom category
        mockMvc.perform(get("/api/hotels/horizon-grand/request-categories")
                        .cookie(fd.authCookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(greaterThanOrEqualTo(5))));

        MvcResult createdCatRes = mockMvc.perform(post("/api/hotels/horizon-grand/request-categories")
                        .cookie(fd.authCookie(), fd.xsrfCookie())
                        .header("X-XSRF-TOKEN", fd.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new CreateCategoryInput("VIP Chauffeur Drop"))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.name", is("VIP Chauffeur Drop")))
                .andReturn();

        CategoryDto createdCat = objectMapper.readValue(createdCatRes.getResponse().getContentAsString(), CategoryDto.class);

        // 2. Guest Portal & public preview both see the newly added category
        mockMvc.perform(get("/api/guest-auth/request-categories")
                        .cookie(guest.authCookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[*].name", hasItem("VIP Chauffeur Drop")));

        mockMvc.perform(get("/api/hotels/horizon-grand/public/request-categories"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[*].name", hasItem("VIP Chauffeur Drop")));

        // 3. Guest submits Front Desk Request with all 5 fields
        CreateGuestRequestInput guestReq = new CreateGuestRequestInput(
                "VIP Chauffeur Drop",
                "2026-12-16 · 08:30 AM",
                "Please arrange a sedan to Terminal 2.",
                "Two large suitcases, wait at porch.",
                List.of(new AttachmentDto("att-1", "flight_ticket.png", "12 KB", 12, "image/png", "data:image/png;base64,iVBORw0KGgo=", null))
        );

        MvcResult guestReqRes = mockMvc.perform(post("/api/guest-auth/front-desk-requests")
                        .cookie(guest.authCookie(), guest.xsrfCookie())
                        .header("X-XSRF-TOKEN", guest.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(guestReq)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.category", is("VIP Chauffeur Drop")))
                .andExpect(jsonPath("$.roomNumber", is("101")))
                .andExpect(jsonPath("$.guestName", is("Aarav Mehta")))
                .andExpect(jsonPath("$.preferredDateTime", is("2026-12-16 · 08:30 AM")))
                .andExpect(jsonPath("$.additionalInstructions", is("Two large suitcases, wait at porch.")))
                .andExpect(jsonPath("$.attachments", hasSize(1)))
                .andExpect(jsonPath("$.source", is("GUEST_PORTAL")))
                .andReturn();

        RequestDto submitted = objectMapper.readValue(guestReqRes.getResponse().getContentAsString(), RequestDto.class);

        // 4. FD deletes the custom category -> existing submitted request keeps category intact, Guest Portal hides deleted category
        mockMvc.perform(delete("/api/hotels/horizon-grand/request-categories/" + createdCat.id())
                        .cookie(fd.authCookie(), fd.xsrfCookie())
                        .header("X-XSRF-TOKEN", fd.xsrfCookie().getValue()))
                .andExpect(status().isNoContent());

        mockMvc.perform(get("/api/guest-auth/request-categories")
                        .cookie(guest.authCookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[*].name", not(hasItem("VIP Chauffeur Drop"))));

        // 5. FD sees the Guest Portal request in FD queue, replies & completes it
        mockMvc.perform(get("/api/hotels/horizon-grand/front-desk-requests")
                        .cookie(fd.authCookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].id", is(submitted.id().intValue())))
                .andExpect(jsonPath("$[0].category", is("VIP Chauffeur Drop")))
                .andExpect(jsonPath("$[0].attachments[0].name", is("flight_ticket.png")));

        mockMvc.perform(post("/api/hotels/horizon-grand/front-desk-requests/" + submitted.id() + "/action")
                        .cookie(fd.authCookie(), fd.xsrfCookie())
                        .header("X-XSRF-TOKEN", fd.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new StaffActionInput(
                                "REPLY", null, null, null, null, null, "Sedan confirmed for 08:30 AM."))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.replies[0].sender", is("front_desk")))
                .andExpect(jsonPath("$.replies[0].text", is("Sedan confirmed for 08:30 AM.")))
                .andExpect(jsonPath("$.guestUnread", is(true)))
                .andExpect(jsonPath("$.fdUnread", is(false)))
                .andExpect(jsonPath("$.lastReplySender", is("front_desk")));

        // 5b. Guest marks Front Desk message read, then sends a reply -> triggers fdUnread + guest glow
        mockMvc.perform(post("/api/guest-auth/front-desk-requests/" + submitted.id() + "/read")
                        .cookie(guest.authCookie(), guest.xsrfCookie())
                        .header("X-XSRF-TOKEN", guest.xsrfCookie().getValue()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.guestUnread", is(false)));

        mockMvc.perform(post("/api/guest-auth/front-desk-requests/" + submitted.id() + "/reply")
                        .cookie(guest.authCookie(), guest.xsrfCookie())
                        .header("X-XSRF-TOKEN", guest.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new ReplyInput("Great, waiting at porch at 8:25 AM."))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.fdUnread", is(true)))
                .andExpect(jsonPath("$.lastReplySender", is("guest")));

        // Verify unread notification is persisted in backend and clears when ticked/read
        MvcResult notifRes = mockMvc.perform(get("/api/hotels/horizon-grand/notifications")
                        .cookie(fd.authCookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(greaterThanOrEqualTo(1))))
                .andExpect(jsonPath("$[0].requestId", is(submitted.id().intValue())))
                .andReturn();
        List<?> notifs = objectMapper.readValue(notifRes.getResponse().getContentAsString(), List.class);
        Long notifId = ((Number) ((java.util.Map<?, ?>) notifs.get(0)).get("id")).longValue();

        mockMvc.perform(post("/api/hotels/horizon-grand/notifications/" + notifId + "/read")
                        .cookie(fd.authCookie(), fd.xsrfCookie())
                        .header("X-XSRF-TOKEN", fd.xsrfCookie().getValue()))
                .andExpect(status().isNoContent());

        mockMvc.perform(get("/api/hotels/horizon-grand/notifications")
                        .cookie(fd.authCookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(0)));

        mockMvc.perform(get("/api/hotels/horizon-grand/front-desk-requests")
                        .cookie(fd.authCookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].fdUnread", is(false)));

        // 6. FD creates a + New Case via staff endpoint with same inputs
        CreateStaffCaseInput staffCase = new CreateStaffCaseInput(
                "101",
                "Aarav Mehta",
                "Phone",
                "Special Assistance",
                "Immediately",
                "Needs extra key card at reception.",
                "Guest arriving at lobby in 5 mins.",
                List.of()
        );
        mockMvc.perform(post("/api/hotels/horizon-grand/front-desk-requests")
                        .cookie(fd.authCookie(), fd.xsrfCookie())
                        .header("X-XSRF-TOKEN", fd.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(staffCase)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.source", is("PHONE")))
                .andExpect(jsonPath("$.category", is("Special Assistance")));

        // 6b. FD escalates request to General Manager (note optional / custom)
        mockMvc.perform(post("/api/hotels/horizon-grand/front-desk-requests/" + submitted.id() + "/action")
                        .cookie(fd.authCookie(), fd.xsrfCookie())
                        .header("X-XSRF-TOKEN", fd.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new StaffActionInput(
                                "ESCALATE", "Guest requesting VIP escalation", null, null, null, null, null))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status", is("Escalated")))
                .andExpect(jsonPath("$.escalationReason", is("Guest requesting VIP escalation")));

        // 7. Cross-tenant isolation check
        mockMvc.perform(get("/api/hotels/horizon-grand/front-desk-requests")
                        .cookie(otherFd.authCookie()))
                .andExpect(status().isForbidden());

        // 8. Stay isolation check: new guest checking into Room 101 does NOT see previous guest's request
        room101.setBookingRef("STAY-101-NEW");
        room101.setGuestName("New Guest");
        room101.setGuestEmail("newguest@guest.local");
        roomRepository.save(room101);
        AuthPair nextGuest = loginGuest(hotel.getId(), "newguest@guest.local");

        mockMvc.perform(get("/api/guest-auth/front-desk-requests")
                        .cookie(nextGuest.authCookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(0)));
    }

    @Test
    @DisplayName("VIP-flagged rooms inherit HIGH priority, unseen tracking, and pin chronologically above standard requests")
    void vipRoomRequestsPinAboveStandardRequests() throws Exception {
        AuthPair fd = loginStaff("fd@horizon.local", "Secret123!");
        AuthPair standardGuest = loginGuest(hotel.getId(), "aarav@guest.local");

        Room vipRoom = new Room();
        vipRoom.setHotel(hotel);
        vipRoom.setRoomNumber("201");
        vipRoom.setFloor(2);
        vipRoom.setTypeTag("STE");
        vipRoom.setTypeFull("Presidential Suite");
        vipRoom.setOccupied(true);
        vipRoom.setBadgeStatus("OCCUPIED");
        vipRoom.setReadiness("ready");
        vipRoom.setVip(true);
        vipRoom.setVipTier("VIP");
        vipRoom.setGuestName("Vikram Singhania");
        vipRoom.setGuestEmail("vikram.vip@guest.local");
        vipRoom.setBookingRef("STAY-201-VIP");
        roomRepository.save(vipRoom);

        AuthPair vipGuest = loginGuest(hotel.getId(), "vikram.vip@guest.local");

        // Standard guest submits a request first
        mockMvc.perform(post("/api/guest-auth/front-desk-requests")
                        .cookie(standardGuest.authCookie(), standardGuest.xsrfCookie())
                        .header("X-XSRF-TOKEN", standardGuest.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new CreateGuestRequestInput(
                                "General Information", null, "Standard room request", null, List.of()))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.vip", is(false)))
                .andExpect(jsonPath("$.priority", is("NORMAL")))
                .andExpect(jsonPath("$.seen", is(false)))
                .andExpect(jsonPath("$.fdUnread", is(true)));

        // VIP guest submits two requests after the standard request
        MvcResult firstVipRes = mockMvc.perform(post("/api/guest-auth/front-desk-requests")
                        .cookie(vipGuest.authCookie(), vipGuest.xsrfCookie())
                        .header("X-XSRF-TOKEN", vipGuest.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new CreateGuestRequestInput(
                                "Special Assistance", null, "First VIP request", null, List.of()))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.vip", is(true)))
                .andExpect(jsonPath("$.priority", is("HIGH")))
                .andExpect(jsonPath("$.seen", is(false)))
                .andExpect(jsonPath("$.fdUnread", is(true)))
                .andReturn();
        RequestDto firstVipDto = objectMapper.readValue(firstVipRes.getResponse().getContentAsString(), RequestDto.class);

        mockMvc.perform(post("/api/guest-auth/front-desk-requests")
                        .cookie(vipGuest.authCookie(), vipGuest.xsrfCookie())
                        .header("X-XSRF-TOKEN", vipGuest.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new CreateGuestRequestInput(
                                "Special Assistance", null, "Second VIP request", null, List.of()))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.vip", is(true)))
                .andExpect(jsonPath("$.priority", is("HIGH")));

        // FD list must pin VIP requests at the very top (chronologically among VIPs), ahead of standard request
        mockMvc.perform(get("/api/hotels/horizon-grand/front-desk-requests")
                        .cookie(fd.authCookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(3)))
                .andExpect(jsonPath("$[0].description", is("First VIP request")))
                .andExpect(jsonPath("$[0].vip", is(true)))
                .andExpect(jsonPath("$[0].priority", is("HIGH")))
                .andExpect(jsonPath("$[1].description", is("Second VIP request")))
                .andExpect(jsonPath("$[1].vip", is(true)))
                .andExpect(jsonPath("$[2].description", is("Standard room request")))
                .andExpect(jsonPath("$[2].vip", is(false)));

        // Marking the first VIP request read sets seen=true and fdUnread=false
        mockMvc.perform(post("/api/hotels/horizon-grand/front-desk-requests/" + firstVipDto.id() + "/action")
                        .cookie(fd.authCookie(), fd.xsrfCookie())
                        .header("X-XSRF-TOKEN", fd.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new StaffActionInput(
                                "MARK_READ", null, null, null, null, null, null))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.seen", is(true)))
                .andExpect(jsonPath("$.fdUnread", is(false)));
    }
}
