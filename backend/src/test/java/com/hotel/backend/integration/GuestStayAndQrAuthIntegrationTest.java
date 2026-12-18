package com.hotel.backend.integration;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.hotel.backend.dto.CreateGuestIdTypeRequest;
import com.hotel.backend.dto.GuestLoginRequest;
import com.hotel.backend.dto.LoginRequest;
import com.hotel.backend.dto.MoveStayRequest;
import com.hotel.backend.dto.RoomDndDtos.UpdateGuestDndRequest;
import com.hotel.backend.dto.UpdateRoomStatusRequest;
import com.hotel.backend.dto.UpdateStayContactRequest;
import com.hotel.backend.dto.UpsertStayRequest;
import com.hotel.backend.dto.VerifyStayIdRequest;
import com.hotel.backend.model.Hotel;
import com.hotel.backend.model.Role;
import com.hotel.backend.model.Room;
import com.hotel.backend.model.RoomType;
import com.hotel.backend.model.User;
import com.hotel.backend.repository.DepartmentRepository;
import com.hotel.backend.repository.FloorRepository;
import com.hotel.backend.repository.FrontDeskNotificationRepository;
import com.hotel.backend.repository.GuestIdTypeRepository;
import com.hotel.backend.repository.GuestOrderRepository;
import com.hotel.backend.repository.GuestPortalSessionRepository;
import com.hotel.backend.repository.GuestServiceChargeRepository;
import com.hotel.backend.repository.HotelRepository;
import com.hotel.backend.repository.RoomDndLogRepository;
import com.hotel.backend.repository.RoomRepository;
import com.hotel.backend.repository.RoomTypeRepository;
import com.hotel.backend.repository.UserRepository;
import com.hotel.backend.repository.VipGuestRepository;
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

import java.math.BigDecimal;
import java.time.Instant;
import java.time.Duration;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;

import static org.hamcrest.Matchers.containsString;
import static org.awaitility.Awaitility.await;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
class GuestStayAndQrAuthIntegrationTest {

    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private UserRepository userRepository;
    @Autowired private HotelRepository hotelRepository;
    @Autowired private DepartmentRepository departmentRepository;
    @Autowired private RoomRepository roomRepository;
    @Autowired private RoomTypeRepository roomTypeRepository;
    @Autowired private FloorRepository floorRepository;
    @Autowired private GuestIdTypeRepository guestIdTypeRepository;
    @Autowired private GuestOrderRepository guestOrderRepository;
    @Autowired private GuestPortalSessionRepository guestPortalSessionRepository;
    @Autowired private GuestServiceChargeRepository guestServiceChargeRepository;
    @Autowired private VipGuestRepository vipGuestRepository;
    @Autowired private RoomDndLogRepository roomDndLogRepository;
    @Autowired private FrontDeskNotificationRepository frontDeskNotificationRepository;
    @Autowired private PasswordEncoder passwordEncoder;
    @Autowired private LoginRateLimiter loginRateLimiter;

    private Hotel hotelA;
    private Hotel hotelB;

    private record AuthPair(Cookie authCookie, Cookie xsrfCookie) {}

    @BeforeEach
    void setUp() {
        loginRateLimiter.clearAll();
        vipGuestRepository.deleteAll();
        guestServiceChargeRepository.deleteAll();
        guestOrderRepository.deleteAll();
        guestPortalSessionRepository.deleteAll();
        frontDeskNotificationRepository.deleteAll();
        roomDndLogRepository.deleteAll();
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
        vipGuestRepository.deleteAll();
        guestOrderRepository.deleteAll();
        frontDeskNotificationRepository.deleteAll();
        roomDndLogRepository.deleteAll();
        roomRepository.deleteAll();
        roomTypeRepository.deleteAll();
        guestIdTypeRepository.deleteAll();
        floorRepository.deleteAll();
        userRepository.deleteAll();
        departmentRepository.deleteAll();
        hotelRepository.deleteAll();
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

    @Test
    @DisplayName("Add Stay requires at least one contact (email or phone) and supports phone-only, email-only, or both")
    void contactRequirementAndFormatValidation() throws Exception {
        AuthPair fd = signInStaff("fd.a@horizon.test");

        // 1. Neither email nor phone -> 400 Bad Request
        UpsertStayRequest missingBoth = new UpsertStayRequest();
        missingBoth.setRoomNumber("101");
        missingBoth.setGuestName("Ravi Kumar");
        missingBoth.setCategory("in_house");

        mockMvc.perform(post("/api/hotels/grand-horizon/stays")
                        .cookie(fd.authCookie(), fd.xsrfCookie())
                        .header("X-XSRF-TOKEN", fd.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(missingBoth)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message", containsString("phone number or an email address")));

        // 2. Phone ONLY -> 200 OK & guest can login passwordlessly via phone (even formatted vs plain digits)
        UpsertStayRequest phoneOnly = new UpsertStayRequest();
        phoneOnly.setRoomNumber("101");
        phoneOnly.setGuestName("Ravi Kumar");
        phoneOnly.setGuestPhone("+91 98765 43210");
        phoneOnly.setCategory("in_house");
        phoneOnly.setIdDocType("Aadhaar Card");
        phoneOnly.setIdDocNumber("1234-5678-9012");

        mockMvc.perform(post("/api/hotels/grand-horizon/stays")
                        .cookie(fd.authCookie(), fd.xsrfCookie())
                        .header("X-XSRF-TOKEN", fd.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(phoneOnly)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.no").value("101"))
                .andExpect(jsonPath("$.occupied").value(true));

        MvcResult phoneLogin = mockMvc.perform(post("/api/guest-auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(guestLoginRequest(hotelA, "9876543210"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.roomNumber").value("101"))
                .andExpect(jsonPath("$.guestName").value("Ravi Kumar"))
                .andExpect(jsonPath("$.redirectUrl").value("/hotel/grand-horizon/guest?room=101"))
                .andExpect(cookie().exists("hotel_guest_token"))
                .andExpect(cookie().httpOnly("hotel_guest_token", true))
                .andReturn();

        Cookie phoneGuestCookie = phoneLogin.getResponse().getCookie("hotel_guest_token");
        assertNotNull(phoneGuestCookie);

        mockMvc.perform(post("/api/guest-auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new GuestLoginRequest(hotelA.getId(), "9876543210", "102"))))
                .andExpect(status().isUnauthorized());

        // Invalid non-Indian phone rejected (400)
        UpsertStayRequest badPhone = new UpsertStayRequest();
        badPhone.setRoomNumber("102");
        badPhone.setGuestName("Bad Phone Guest");
        badPhone.setGuestPhone("1234567890");
        badPhone.setCategory("arriving");

        mockMvc.perform(post("/api/hotels/grand-horizon/stays")
                        .cookie(fd.authCookie(), fd.xsrfCookie())
                        .header("X-XSRF-TOKEN", fd.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(badPhone)))
                .andExpect(status().isBadRequest());

        // 3. Email ONLY -> 200 OK & guest logs in passwordlessly via case-insensitive email
        UpsertStayRequest emailOnly = new UpsertStayRequest();
        emailOnly.setRoomNumber("102");
        emailOnly.setGuestName("Anya Sharma");
        emailOnly.setGuestEmail("Anya.Sharma@Example.com");
        emailOnly.setCategory("in_house");
        emailOnly.setIdDocType("Passport");
        emailOnly.setIdDocNumber("P9876543");

        mockMvc.perform(post("/api/hotels/grand-horizon/stays")
                        .cookie(fd.authCookie(), fd.xsrfCookie())
                        .header("X-XSRF-TOKEN", fd.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(emailOnly)))
                .andExpect(status().isOk());

        mockMvc.perform(post("/api/guest-auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(guestLoginRequest(hotelA, "anya.sharma@example.com"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.roomNumber").value("102"))
                .andExpect(jsonPath("$.redirectUrl").value("/hotel/grand-horizon/guest?room=102"));

        // 4. Both Email + Phone in Room 103 -> guest can log in with either, and duplicate contact on Room 104 is rejected (409)
        UpsertStayRequest bothReq = new UpsertStayRequest();
        bothReq.setRoomNumber("103");
        bothReq.setGuestName("Meera Nair");
        bothReq.setGuestEmail("meera@nair.test");
        bothReq.setGuestPhone("9123456789");
        bothReq.setCategory("in_house");
        bothReq.setIdDocType("Aadhaar Card");
        bothReq.setIdDocNumber("9876-5432-1098");

        mockMvc.perform(post("/api/hotels/grand-horizon/stays")
                        .cookie(fd.authCookie(), fd.xsrfCookie())
                        .header("X-XSRF-TOKEN", fd.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(bothReq)))
                .andExpect(status().isOk());

        UpsertStayRequest duplicateContact = new UpsertStayRequest();
        duplicateContact.setRoomNumber("104");
        duplicateContact.setGuestName("Clone Guest");
        duplicateContact.setGuestPhone("+91 91234-56789");
        duplicateContact.setCategory("in_house");

        mockMvc.perform(post("/api/hotels/grand-horizon/stays")
                        .cookie(fd.authCookie(), fd.xsrfCookie())
                        .header("X-XSRF-TOKEN", fd.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(duplicateContact)))
                .andExpect(status().isConflict());
    }

    @Test
    @DisplayName("Guest access activates on check-in and is immediately revoked after Front Desk check-out or room move")
    void checkInMoveAndCheckoutRevocation() throws Exception {
        AuthPair fd = signInStaff("fd.a@horizon.test");

        // Register arriving guest
        UpsertStayRequest arriving = new UpsertStayRequest();
        arriving.setRoomNumber("205");
        arriving.setGuestName("Kabir Singh");
        arriving.setGuestEmail("kabir@stay.test");
        arriving.setGuestPhone("9988776655");
        arriving.setCategory("arriving");

        mockMvc.perform(post("/api/hotels/grand-horizon/stays")
                        .cookie(fd.authCookie(), fd.xsrfCookie())
                        .header("X-XSRF-TOKEN", fd.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(arriving)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.occupied").value(false));

        // Before check-in: 403 Forbidden explaining check-in pending
        mockMvc.perform(post("/api/guest-auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(guestLoginRequest(hotelA, "kabir@stay.test"))))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.message", containsString("Room 205")));

        // Front Desk checks in Kabir
        mockMvc.perform(post("/api/hotels/grand-horizon/stays/205/check-in")
                        .cookie(fd.authCookie(), fd.xsrfCookie())
                        .header("X-XSRF-TOKEN", fd.xsrfCookie().getValue()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.occupied").value(true));

        // Guest logs in via QR phone number (passwordless)
        MvcResult loginRes = mockMvc.perform(post("/api/guest-auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(guestLoginRequest(hotelA, "9988776655"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.roomNumber").value("205"))
                .andReturn();

        Cookie room205Cookie = loginRes.getResponse().getCookie("hotel_guest_token");
        assertNotNull(room205Cookie);

        mockMvc.perform(get("/api/guest-auth/session").cookie(room205Cookie))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.roomNumber").value("205"));

        // Front Desk moves Kabir to Room 306 -> Room 205 session immediately dies
        MoveStayRequest moveReq = new MoveStayRequest();
        moveReq.setFromRoomNumber("205");
        moveReq.setToRoomNumber("306");
        mockMvc.perform(post("/api/hotels/grand-horizon/stays/move")
                        .cookie(fd.authCookie(), fd.xsrfCookie())
                        .header("X-XSRF-TOKEN", fd.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(moveReq)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.no").value("306"))
                .andExpect(jsonPath("$.occupied").value(true));

        mockMvc.perform(get("/api/guest-auth/session").cookie(room205Cookie))
                .andExpect(status().isUnauthorized());

        // Logging in again redirects directly to Room 306
        MvcResult movedLogin = mockMvc.perform(post("/api/guest-auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(guestLoginRequest(hotelA, "kabir@stay.test"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.roomNumber").value("306"))
                .andExpect(jsonPath("$.redirectUrl").value("/hotel/grand-horizon/guest?room=306"))
                .andReturn();

        Cookie room306Cookie = movedLogin.getResponse().getCookie("hotel_guest_token");
        assertNotNull(room306Cookie);

        // Front Desk checks Kabir out -> all email/phone access & active cookies cut immediately!
        mockMvc.perform(post("/api/hotels/grand-horizon/stays/306/check-out")
                        .cookie(fd.authCookie(), fd.xsrfCookie())
                        .header("X-XSRF-TOKEN", fd.xsrfCookie().getValue()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.occupied").value(false));

        // Active cookie immediately revoked
        mockMvc.perform(get("/api/guest-auth/session").cookie(room306Cookie))
                .andExpect(status().isUnauthorized());

        // Both email AND phone login rejected after checkout
        mockMvc.perform(post("/api/guest-auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(guestLoginRequest(hotelA, "kabir@stay.test"))))
                .andExpect(status().isUnauthorized());

        mockMvc.perform(post("/api/guest-auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(guestLoginRequest(hotelA, "9988776655"))))
                .andExpect(status().isUnauthorized());

        Room checkedOutRoom = roomRepository.findByHotelAndRoomNumber(hotelA, "306").orElseThrow();
        assertNull(checkedOutRoom.getGuestEmail());
        assertNull(checkedOutRoom.getGuestPhone());
        assertNull(checkedOutRoom.getGuestName());
    }

    @Test
    @DisplayName("Guest session persists securely and explicit logout revokes the server token")
    void guestSessionCookieIsPersistentSecureAndRevocable() throws Exception {
        UpsertStayRequest stay = new UpsertStayRequest();
        stay.setRoomNumber("512");
        stay.setGuestName("Sana Iyer");
        stay.setGuestEmail("sana@stay.test");
        stay.setCategory("in_house");
        stay.setIdDocType("Passport");
        stay.setIdDocNumber("P1122334");
        createCheckedInStay(stay);

        MvcResult login = mockMvc.perform(post("/api/guest-auth/login")
                        .secure(true)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new GuestLoginRequest(hotelA.getId(), "sana@stay.test", "512"))))
                .andExpect(status().isOk())
                .andExpect(cookie().httpOnly("hotel_guest_token", true))
                .andReturn();

        Cookie guestCookie = login.getResponse().getCookie("hotel_guest_token");
        Cookie xsrfCookie = login.getResponse().getCookie("XSRF-TOKEN");
        assertNotNull(guestCookie);
        assertNotNull(xsrfCookie);
        assertTrue(guestCookie.getSecure(), "HTTPS guest auth cookies must be Secure");
        assertEquals(30 * 24 * 60 * 60, guestCookie.getMaxAge(), "The persistent cookie must match the stay-long 30-day minimum JWT lifetime");
        assertEquals(1, guestPortalSessionRepository.count());

        mockMvc.perform(get("/api/guest-auth/session").cookie(guestCookie))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.hotelName").value("Grand Horizon"))
                .andExpect(jsonPath("$.roomNumber").value("512"));

        mockMvc.perform(post("/api/guest-auth/logout")
                        .cookie(guestCookie, xsrfCookie)
                        .header("X-XSRF-TOKEN", xsrfCookie.getValue()))
                .andExpect(status().isOk())
                .andExpect(cookie().maxAge("hotel_guest_token", 0));

        mockMvc.perform(get("/api/guest-auth/session").cookie(guestCookie))
                .andExpect(status().isUnauthorized());
    }

    private void createCheckedInStay(UpsertStayRequest stay) throws Exception {
        AuthPair fd = signInStaff("fd.a@horizon.test");
        mockMvc.perform(post("/api/hotels/grand-horizon/stays")
                        .cookie(fd.authCookie(), fd.xsrfCookie())
                        .header("X-XSRF-TOKEN", fd.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(stay)))
                .andExpect(status().isOk());
    }

    private GuestLoginRequest guestLoginRequest(Hotel hotel, String identifier) {
        String room = roomRepository.findByHotelOrderByFloorAscRoomNumberAsc(hotel).stream()
                .filter(r -> identifier.contains("@") ? identifier.equalsIgnoreCase(r.getGuestEmail())
                        : com.hotel.backend.service.GuestContactHelper.phonesMatch(r.getGuestPhone(), identifier))
                .map(r -> r.getRoomNumber()).findFirst().orElse("unknown");
        return new GuestLoginRequest(hotel.getId(), identifier, room);
    }

    @Test
    @DisplayName("Multi-tenant isolation and guest express checkout cut access immediately")
    void crossTenantIsolationAndExpressCheckout() throws Exception {
        AuthPair fdA = signInStaff("fd.a@horizon.test");
        AuthPair fdB = signInStaff("fd.b@coastal.test");

        UpsertStayRequest req = new UpsertStayRequest();
        req.setRoomNumber("402");
        req.setGuestName("Maya Lin");
        req.setGuestEmail("maya@hotelA.test");
        req.setCategory("in_house");
        req.setIdDocType("Passport");
        req.setIdDocNumber("Z9911223");

        mockMvc.perform(post("/api/hotels/grand-horizon/stays")
                        .cookie(fdA.authCookie(), fdA.xsrfCookie())
                        .header("X-XSRF-TOKEN", fdA.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(req)))
                .andExpect(status().isOk());

        // Cross-tenant Front Desk B cannot modify stays in Hotel A
        mockMvc.perform(post("/api/hotels/grand-horizon/stays/402/check-out")
                        .cookie(fdB.authCookie(), fdB.xsrfCookie())
                        .header("X-XSRF-TOKEN", fdB.xsrfCookie().getValue()))
                .andExpect(status().isForbidden());

        // Guest registered in Hotel A cannot log into Hotel B QR code
        mockMvc.perform(post("/api/guest-auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(guestLoginRequest(hotelB, "maya@hotelA.test"))))
                .andExpect(status().isUnauthorized());

        // Guest logs into Hotel A QR
        MvcResult guestLogin = mockMvc.perform(post("/api/guest-auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(guestLoginRequest(hotelA, "maya@hotelA.test"))))
                .andExpect(status().isOk())
                .andReturn();

        Cookie guestCookie = guestLogin.getResponse().getCookie("hotel_guest_token");
        Cookie xsrfCookie = guestLogin.getResponse().getCookie("XSRF-TOKEN");
        assertNotNull(guestCookie);
        assertNotNull(xsrfCookie);

        // Session exposes ID number + guest can post and read live service folio charges
        mockMvc.perform(get("/api/guest-auth/session").cookie(guestCookie))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.idDocNumber").value("Z9911223"));

        mockMvc.perform(post("/api/guest-auth/folio-charges")
                        .cookie(guestCookie, xsrfCookie)
                        .header("X-XSRF-TOKEN", xsrfCookie.getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"reference\":\"SPA-402-1\",\"label\":\"Spa · Swedish Massage\",\"amount\":3500.00}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.label").value("Spa · Swedish Massage"))
                .andExpect(jsonPath("$.updatedRoomFolioBalance").value("₹3500.00"));

        mockMvc.perform(get("/api/guest-auth/folio-charges").cookie(guestCookie))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].label").value("Spa · Swedish Massage"));

        guestServiceChargeRepository.deleteAll();

        // Guest triggers Express Checkout -> cuts own email/phone access immediately
        mockMvc.perform(post("/api/guest-auth/checkout")
                        .cookie(guestCookie, xsrfCookie)
                        .header("X-XSRF-TOKEN", xsrfCookie.getValue()))
                .andExpect(status().isOk());

        mockMvc.perform(post("/api/guest-auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(guestLoginRequest(hotelA, "maya@hotelA.test"))))
                .andExpect(status().isUnauthorized());
    }

    @Test
    @DisplayName("Front Desk manages ID types, arriving stays without ID can be verified later, and Arrived stays require ID")
    void idTypesAndArrivalVerificationFlow() throws Exception {
        AuthPair fd = signInStaff("fd.a@horizon.test");

        // 1. Default ID types listed + custom ID type added and deleted
        mockMvc.perform(get("/api/hotels/grand-horizon/id-types")
                        .cookie(fd.authCookie(), fd.xsrfCookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].name").exists());

        MvcResult createIdRes = mockMvc.perform(post("/api/hotels/grand-horizon/id-types")
                        .cookie(fd.authCookie(), fd.xsrfCookie())
                        .header("X-XSRF-TOKEN", fd.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new CreateGuestIdTypeRequest() {{ setName("PAN Card"); }})))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.name").value("PAN Card"))
                .andReturn();
        long panId = objectMapper.readTree(createIdRes.getResponse().getContentAsString()).get("id").asLong();

        mockMvc.perform(delete("/api/hotels/grand-horizon/id-types/" + panId)
                        .cookie(fd.authCookie(), fd.xsrfCookie())
                        .header("X-XSRF-TOKEN", fd.xsrfCookie().getValue()))
                .andExpect(status().isNoContent());

        // 2. Arrived (in_house) without ID is rejected (400)
        UpsertStayRequest arrivedNoId = new UpsertStayRequest();
        arrivedNoId.setRoomNumber("301");
        arrivedNoId.setGuestName("Rohan Das");
        arrivedNoId.setGuestPhone("9876501234");
        arrivedNoId.setCategory("in_house");

        mockMvc.perform(post("/api/hotels/grand-horizon/stays")
                        .cookie(fd.authCookie(), fd.xsrfCookie())
                        .header("X-XSRF-TOKEN", fd.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(arrivedNoId)))
                .andExpect(status().isBadRequest());

        // 3. Arriving without ID succeeds with idVerified=false -> later verified via /verify-id -> idVerified=true
        UpsertStayRequest arrivingNoId = new UpsertStayRequest();
        arrivingNoId.setRoomNumber("301");
        arrivingNoId.setGuestName("Rohan Das");
        arrivingNoId.setGuestPhone("9876501234");
        arrivingNoId.setCategory("arriving");

        mockMvc.perform(post("/api/hotels/grand-horizon/stays")
                        .cookie(fd.authCookie(), fd.xsrfCookie())
                        .header("X-XSRF-TOKEN", fd.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(arrivingNoId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.idVerified").value(false));

        VerifyStayIdRequest verifyReq = new VerifyStayIdRequest();
        verifyReq.setIdDocType("Aadhaar Card");
        verifyReq.setIdDocNumber("7788-9900-1122");

        mockMvc.perform(post("/api/hotels/grand-horizon/stays/301/verify-id")
                        .cookie(fd.authCookie(), fd.xsrfCookie())
                        .header("X-XSRF-TOKEN", fd.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(verifyReq)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.idVerified").value(true))
                .andExpect(jsonPath("$.idDocType").value("Aadhaar Card"))
                .andExpect(jsonPath("$.idDocNumber").value("7788-9900-1122"));

        // 4. Add another custom ID type, assign it to Room 302, then delete the ID type -> Room 302 keeps its recorded ID!
        MvcResult voterCustom = mockMvc.perform(post("/api/hotels/grand-horizon/id-types")
                        .cookie(fd.authCookie(), fd.xsrfCookie())
                        .header("X-XSRF-TOKEN", fd.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new CreateGuestIdTypeRequest() {{ setName("Corporate Badge"); }})))
                .andExpect(status().isCreated())
                .andReturn();
        long badgeId = objectMapper.readTree(voterCustom.getResponse().getContentAsString()).get("id").asLong();

        UpsertStayRequest stay302 = new UpsertStayRequest();
        stay302.setRoomNumber("302");
        stay302.setGuestName("Kiran Verma");
        stay302.setGuestEmail("kiran@stay.test");
        stay302.setCategory("in_house");
        stay302.setIdDocType("Corporate Badge");
        stay302.setIdDocNumber("CORP-8811");
        stay302.setCheckInDate("Mon 14 Dec · 14:00");
        stay302.setCheckOutDate("Thu 17 Dec · 11:00");
        stay302.setDuration("3 Nights · 1 Guest");
        stay302.setNights(3);

        mockMvc.perform(post("/api/hotels/grand-horizon/stays")
                        .cookie(fd.authCookie(), fd.xsrfCookie())
                        .header("X-XSRF-TOKEN", fd.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(stay302)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.guestEmail").value("kiran@stay.test"))
                .andExpect(jsonPath("$.duration").value("3 Nights · 1 Guest"));

        mockMvc.perform(delete("/api/hotels/grand-horizon/id-types/" + badgeId)
                        .cookie(fd.authCookie(), fd.xsrfCookie())
                        .header("X-XSRF-TOKEN", fd.xsrfCookie().getValue()))
                .andExpect(status().isNoContent());

        Room keptStay = roomRepository.findByHotelAndRoomNumber(hotelA, "302").orElseThrow();
        assertEquals("Corporate Badge", keptStay.getIdDocType());
        assertEquals("CORP-8811", keptStay.getIdDocNumber());
        assertEquals("kiran@stay.test", keptStay.getGuestEmail());
    }

    @Test
    @DisplayName("Front Desk can edit guest contact and move stay to a custom room type preserving folio & ID")
    void editContactAndMoveToCustomRoomType() throws Exception {
        AuthPair fd = signInStaff("fd.a@horizon.test");
        roomTypeRepository.save(new RoomType(hotelA, "SKY", "Skyline Villa", new BigDecimal("14500.00")));

        UpsertStayRequest stayReq = new UpsertStayRequest();
        stayReq.setRoomNumber("401");
        stayReq.setGuestName("Riya Sen");
        stayReq.setGuestPhone("9876500001");
        stayReq.setGuestEmail("old.riya@stay.test");
        stayReq.setCategory("in_house");
        stayReq.setIdDocType("Passport");
        stayReq.setIdDocNumber("P9988776");
        stayReq.setFolioBalance("₹12000.00");

        mockMvc.perform(post("/api/hotels/grand-horizon/stays")
                        .cookie(fd.authCookie(), fd.xsrfCookie())
                        .header("X-XSRF-TOKEN", fd.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(stayReq)))
                .andExpect(status().isOk());

        // Edit phone & email
        UpdateStayContactRequest contactReq = new UpdateStayContactRequest();
        contactReq.setGuestPhone("9876500099");
        contactReq.setGuestEmail("new.riya@stay.test");

        mockMvc.perform(patch("/api/hotels/grand-horizon/stays/401/contact")
                        .cookie(fd.authCookie(), fd.xsrfCookie())
                        .header("X-XSRF-TOKEN", fd.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(contactReq)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.guestPhone").value("9876500099"))
                .andExpect(jsonPath("$.guestEmail").value("new.riya@stay.test"));

        // Old phone fails QR login; new phone succeeds
        mockMvc.perform(post("/api/guest-auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(guestLoginRequest(hotelA, "9876500001"))))
                .andExpect(status().isUnauthorized());

        mockMvc.perform(post("/api/guest-auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(guestLoginRequest(hotelA, "9876500099"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.roomNumber").value("401"));

        // Move room to custom Skyline Villa (SKY) Room 505 -> preserves folio & ID
        MoveStayRequest moveReq = new MoveStayRequest();
        moveReq.setFromRoomNumber("401");
        moveReq.setToRoomNumber("505");
        moveReq.setToTypeTag("SKY");
        moveReq.setToTypeFull("Skyline Villa");

        mockMvc.perform(post("/api/hotels/grand-horizon/stays/move")
                        .cookie(fd.authCookie(), fd.xsrfCookie())
                        .header("X-XSRF-TOKEN", fd.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(moveReq)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.no").value("505"))
                .andExpect(jsonPath("$.typeTag").value("SKY"))
                .andExpect(jsonPath("$.typeFull").value("Skyline Villa"))
                .andExpect(jsonPath("$.folioBalance").value("₹12000.00"))
                .andExpect(jsonPath("$.idVerified").value(true));

        // Vacated source Room 401 automatically moves under Required Inspection
        Room movedFrom = roomRepository.findByHotelAndRoomNumber(hotelA, "401").orElseThrow();
        assertFalse(movedFrom.isOccupied());
        assertEquals("inspection_pending", movedFrom.getReadiness());
        assertEquals("REQUIRED INSPECTION", movedFrom.getBadgeStatus());
    }

    @Test
    @DisplayName("Guest Portal DND syncs to DB/FD and checkout clears DND and sets checkout deep clean")
    void guestDndAndCheckoutCleaningWorkflow() throws Exception {
        AuthPair fd = signInStaff("fd.a@horizon.test");

        UpsertStayRequest stayReq = new UpsertStayRequest();
        stayReq.setRoomNumber("305");
        stayReq.setGuestName("Nikhil Verma");
        stayReq.setGuestPhone("9811122233");
        stayReq.setGuestEmail("nikhil@stay.test");
        stayReq.setCategory("in_house");
        stayReq.setIdDocType("Passport");
        stayReq.setIdDocNumber("Z123456");
        stayReq.setCheckOutDate(LocalDate.now(ZoneId.of("Asia/Kolkata")).plusDays(2).toString());

        mockMvc.perform(post("/api/hotels/grand-horizon/stays")
                        .cookie(fd.authCookie(), fd.xsrfCookie())
                        .header("X-XSRF-TOKEN", fd.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(stayReq)))
                .andExpect(status().isOk());

        // Guest logs into QR portal and enables DND
        MvcResult guestLoginRes = mockMvc.perform(post("/api/guest-auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(guestLoginRequest(hotelA, "9811122233"))))
                .andExpect(status().isOk())
                .andReturn();
        Cookie guestCookie = guestLoginRes.getResponse().getCookie("hotel_guest_token");
        Cookie guestXsrf = guestLoginRes.getResponse().getCookie("XSRF-TOKEN");
        assertNotNull(guestCookie);
        assertNotNull(guestXsrf);

        UpdateGuestDndRequest dndOn = new UpdateGuestDndRequest(true, "Until 8:00 AM Tomorrow", "Do not knock before 8 AM");
        mockMvc.perform(post("/api/guest-auth/dnd")
                        .cookie(guestCookie, guestXsrf)
                        .header("X-XSRF-TOKEN", guestXsrf.getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(dndOn)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.dnd").value(true))
                .andExpect(jsonPath("$.duration").value("Until 8:00 AM Tomorrow"));

        mockMvc.perform(get("/api/guest-auth/dnd").cookie(guestCookie))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.dnd").value(true))
                .andExpect(jsonPath("$.history.length()").value(1));

        Room dndRoom = roomRepository.findByHotelAndRoomNumber(hotelA, "305").orElseThrow();
        assertTrue(dndRoom.isDnd());
        assertEquals("DND", dndRoom.getBadgeStatus());
        assertFalse(frontDeskNotificationRepository.findByHotelIdAndIsReadFalseOrderByCreatedAtDesc(hotelA.getId()).isEmpty());

        Instant until = Instant.now().plusSeconds(3600).truncatedTo(ChronoUnit.SECONDS);
        var scheduled = new UpdateGuestDndRequest(true, null, "", until);
        mockMvc.perform(post("/api/guest-auth/dnd")
                        .cookie(guestCookie, guestXsrf)
                        .header("X-XSRF-TOKEN", guestXsrf.getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(scheduled)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.dndUntil").value(until.toString()));
        assertEquals(until, roomRepository.findByHotelAndRoomNumber(hotelA, "305").orElseThrow().getDndUntil());

        var afterCheckout = new UpdateGuestDndRequest(true, null, "", Instant.now().plusSeconds(4 * 86400));
        mockMvc.perform(post("/api/guest-auth/dnd")
                        .cookie(guestCookie, guestXsrf)
                        .header("X-XSRF-TOKEN", guestXsrf.getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(afterCheckout)))
                .andExpect(status().isBadRequest());

        Room due = roomRepository.findByHotelAndRoomNumber(hotelA, "305").orElseThrow();
        due.setDndUntil(Instant.now().plusSeconds(1));
        roomRepository.saveAndFlush(due);
        await().atMost(Duration.ofSeconds(10)).untilAsserted(() -> {
            Room expired = roomRepository.findByHotelAndRoomNumber(hotelA, "305").orElseThrow();
            assertFalse(expired.isDnd());
            assertNull(expired.getDndUntil());
            assertEquals("OCCUPIED", expired.getBadgeStatus());
        });

        // Occupied room rejects Out of Order and Awaiting Inspection, allows Dirty / Cleaning
        UpdateRoomStatusRequest invalidOcc = new UpdateRoomStatusRequest();
        invalidOcc.setReadiness("out_of_order");
        mockMvc.perform(patch("/api/hotels/grand-horizon/rooms/305/status")
                        .cookie(fd.authCookie(), fd.xsrfCookie())
                        .header("X-XSRF-TOKEN", fd.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(invalidOcc)))
                .andExpect(status().is4xxClientError());

        UpdateRoomStatusRequest occClean = new UpdateRoomStatusRequest();
        occClean.setReadiness("cleaning");
        occClean.setDnd(false);
        mockMvc.perform(patch("/api/hotels/grand-horizon/rooms/305/status")
                        .cookie(fd.authCookie(), fd.xsrfCookie())
                        .header("X-XSRF-TOKEN", fd.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(occClean)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.badgeStatus").value("CLEANING"));

        // Front Desk clears DND via room status endpoint
        UpdateRoomStatusRequest clearDnd = new UpdateRoomStatusRequest();
        clearDnd.setReadiness("ready");
        clearDnd.setDnd(false);
        mockMvc.perform(patch("/api/hotels/grand-horizon/rooms/305/status")
                        .cookie(fd.authCookie(), fd.xsrfCookie())
                        .header("X-XSRF-TOKEN", fd.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(clearDnd)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.dnd").value(false));

        // Front Desk checks out stay -> room becomes vacant checkout deep-clean without post_departure
        mockMvc.perform(post("/api/hotels/grand-horizon/stays/305/check-out")
                        .cookie(fd.authCookie(), fd.xsrfCookie())
                        .header("X-XSRF-TOKEN", fd.xsrfCookie().getValue()))
                .andExpect(status().isOk());

        Room checkedOut = roomRepository.findByHotelAndRoomNumber(hotelA, "305").orElseThrow();
        assertFalse(checkedOut.isOccupied());
        assertFalse(checkedOut.isDnd());
        assertEquals("dirty", checkedOut.getReadiness());
        assertEquals("CLEANING", checkedOut.getBadgeStatus());
        assertEquals("checkout", checkedOut.getCleaningCategory());

        // Vacant room cycle: DND blocked -> Ready -> Awaiting Inspection -> Out of Order -> Ready
        UpdateRoomStatusRequest vacantDnd = new UpdateRoomStatusRequest();
        vacantDnd.setDnd(true);
        mockMvc.perform(patch("/api/hotels/grand-horizon/rooms/305/status")
                        .cookie(fd.authCookie(), fd.xsrfCookie())
                        .header("X-XSRF-TOKEN", fd.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(vacantDnd)))
                .andExpect(status().is4xxClientError());

        UpdateRoomStatusRequest makeReady = new UpdateRoomStatusRequest();
        makeReady.setReadiness("ready");
        mockMvc.perform(patch("/api/hotels/grand-horizon/rooms/305/status")
                        .cookie(fd.authCookie(), fd.xsrfCookie())
                        .header("X-XSRF-TOKEN", fd.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(makeReady)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.badgeStatus").value("READY"));

        // Ready & Vacant cannot jump straight to Out of Order; must move to Awaiting Inspection first
        UpdateRoomStatusRequest jumpOoo = new UpdateRoomStatusRequest();
        jumpOoo.setReadiness("out_of_order");
        mockMvc.perform(patch("/api/hotels/grand-horizon/rooms/305/status")
                        .cookie(fd.authCookie(), fd.xsrfCookie())
                        .header("X-XSRF-TOKEN", fd.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(jumpOoo)))
                .andExpect(status().is4xxClientError());

        UpdateRoomStatusRequest awaitingInsp = new UpdateRoomStatusRequest();
        awaitingInsp.setReadiness("inspection_pending");
        mockMvc.perform(patch("/api/hotels/grand-horizon/rooms/305/status")
                        .cookie(fd.authCookie(), fd.xsrfCookie())
                        .header("X-XSRF-TOKEN", fd.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(awaitingInsp)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.badgeStatus").value("REQUIRED INSPECTION"));

        // Front Desk activates DND after re-occupying or Guest turns off DND -> synced cleanly
        UpsertStayRequest reOcc = new UpsertStayRequest();
        reOcc.setRoomNumber("305");
        reOcc.setGuestName("Nikhil Verma");
        reOcc.setGuestPhone("9811122233");
        reOcc.setCategory("in_house");
        reOcc.setIdDocType("Passport");
        reOcc.setIdDocNumber("Z123456");
        mockMvc.perform(post("/api/hotels/grand-horizon/stays")
                        .cookie(fd.authCookie(), fd.xsrfCookie())
                        .header("X-XSRF-TOKEN", fd.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(reOcc)))
                .andExpect(status().isOk());

        MvcResult reLoginRes = mockMvc.perform(post("/api/guest-auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(guestLoginRequest(hotelA, "9811122233"))))
                .andExpect(status().isOk())
                .andReturn();
        Cookie reGuestCookie = reLoginRes.getResponse().getCookie("hotel_guest_token");
        Cookie reGuestXsrf = reLoginRes.getResponse().getCookie("XSRF-TOKEN");

        UpdateRoomStatusRequest fdSetDnd = new UpdateRoomStatusRequest();
        fdSetDnd.setDnd(true);
        fdSetDnd.setDndDuration("Set by Front Desk");
        mockMvc.perform(patch("/api/hotels/grand-horizon/rooms/305/status")
                        .cookie(fd.authCookie(), fd.xsrfCookie())
                        .header("X-XSRF-TOKEN", fd.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(fdSetDnd)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.dnd").value(true))
                .andExpect(jsonPath("$.badgeStatus").value("DND"));

        // Guest Portal sees FD-set DND active, then Guest turns it off -> FD room clears DND
        mockMvc.perform(get("/api/guest-auth/dnd").cookie(reGuestCookie))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.dnd").value(true));

        UpdateGuestDndRequest guestDndOff = new UpdateGuestDndRequest(false, "Manual release", "");
        mockMvc.perform(post("/api/guest-auth/dnd")
                        .cookie(reGuestCookie, reGuestXsrf)
                        .header("X-XSRF-TOKEN", reGuestXsrf.getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(guestDndOff)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.dnd").value(false));

        Room afterGuestDndOff = roomRepository.findByHotelAndRoomNumber(hotelA, "305").orElseThrow();
        assertFalse(afterGuestDndOff.isDnd());
        assertEquals("OCCUPIED", afterGuestDndOff.getBadgeStatus());

        // Checkout clears for Out of Order -> Ready check below
        mockMvc.perform(post("/api/hotels/grand-horizon/stays/305/check-out")
                        .cookie(fd.authCookie(), fd.xsrfCookie())
                        .header("X-XSRF-TOKEN", fd.xsrfCookie().getValue()))
                .andExpect(status().isOk());
        mockMvc.perform(patch("/api/hotels/grand-horizon/rooms/305/status")
                        .cookie(fd.authCookie(), fd.xsrfCookie())
                        .header("X-XSRF-TOKEN", fd.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(awaitingInsp)))
                .andExpect(status().isOk());

        mockMvc.perform(patch("/api/hotels/grand-horizon/rooms/305/status")
                        .cookie(fd.authCookie(), fd.xsrfCookie())
                        .header("X-XSRF-TOKEN", fd.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(jumpOoo)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.badgeStatus").value("OUT_OF_ORDER"));

        mockMvc.perform(patch("/api/hotels/grand-horizon/rooms/305/status")
                        .cookie(fd.authCookie(), fd.xsrfCookie())
                        .header("X-XSRF-TOKEN", fd.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(makeReady)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.badgeStatus").value("READY"));
    }
}
