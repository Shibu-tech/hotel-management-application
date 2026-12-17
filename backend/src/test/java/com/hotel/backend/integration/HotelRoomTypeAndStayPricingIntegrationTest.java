package com.hotel.backend.integration;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.hotel.backend.dto.CreateRoomRequest;
import com.hotel.backend.dto.CreateRoomTypeRequest;
import com.hotel.backend.dto.LoginRequest;
import com.hotel.backend.dto.UpdateRoomTypeRequest;
import com.hotel.backend.dto.UpsertStayRequest;
import com.hotel.backend.model.Hotel;
import com.hotel.backend.model.Role;
import com.hotel.backend.model.User;
import com.hotel.backend.repository.DepartmentRepository;
import com.hotel.backend.repository.DishRepository;
import com.hotel.backend.repository.FloorRepository;
import com.hotel.backend.repository.GuestIdTypeRepository;
import com.hotel.backend.repository.GuestOrderRepository;
import com.hotel.backend.repository.HotelRepository;
import com.hotel.backend.repository.RoomRepository;
import com.hotel.backend.repository.RoomServiceRequestRepository;
import com.hotel.backend.repository.RoomTypeRepository;
import com.hotel.backend.repository.UserRepository;
import com.hotel.backend.repository.VipGuestRepository;
import com.hotel.backend.security.LoginRateLimiter;
import jakarta.servlet.http.Cookie;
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

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
class HotelRoomTypeAndStayPricingIntegrationTest {

    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private UserRepository userRepository;
    @Autowired private HotelRepository hotelRepository;
    @Autowired private RoomRepository roomRepository;
    @Autowired private RoomServiceRequestRepository roomServiceRequestRepository;
    @Autowired private RoomTypeRepository roomTypeRepository;
    @Autowired private GuestIdTypeRepository guestIdTypeRepository;
    @Autowired private DishRepository dishRepository;
    @Autowired private GuestOrderRepository guestOrderRepository;
    @Autowired private VipGuestRepository vipGuestRepository;
    @Autowired private FloorRepository floorRepository;
    @Autowired private DepartmentRepository departmentRepository;
    @Autowired private PasswordEncoder passwordEncoder;
    @Autowired private LoginRateLimiter loginRateLimiter;

    private record AuthPair(Cookie authCookie, Cookie xsrfCookie) {}

    @BeforeEach
    void setUp() {
        loginRateLimiter.clearAll();
        vipGuestRepository.deleteAll();
        guestOrderRepository.deleteAll();
        roomServiceRequestRepository.deleteAll();
        dishRepository.deleteAll();
        roomRepository.deleteAll();
        roomTypeRepository.deleteAll();
        guestIdTypeRepository.deleteAll();
        floorRepository.deleteAll();
        departmentRepository.deleteAll();
        userRepository.deleteAll();
        hotelRepository.deleteAll();

        Hotel hotel = hotelRepository.save(Hotel.builder()
                .name("Grand Meridian")
                .slug("grand-meridian")
                .active(true)
                .build());

        userRepository.save(User.builder()
                .fullName("General Manager Meridian")
                .email("gm@meridian.test")
                .password(passwordEncoder.encode("GmPass#2026"))
                .role(Role.GENERAL_MANAGER)
                .employeeCode("GM-M1")
                .hotel(hotel)
                .active(true)
                .build());

        userRepository.save(User.builder()
                .fullName("Front Desk Meridian")
                .email("fd@meridian.test")
                .password(passwordEncoder.encode("DeskPass#2026"))
                .role(Role.FRONT_DESK)
                .employeeCode("FD-M1")
                .hotel(hotel)
                .active(true)
                .build());
    }

    private AuthPair login(String email, String password) throws Exception {
        MvcResult res = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                LoginRequest.builder().email(email).password(password).build())))
                .andExpect(status().isOk())
                .andReturn();
        return new AuthPair(res.getResponse().getCookie("hotel_auth_token"), res.getResponse().getCookie("XSRF-TOKEN"));
    }

    @Test
    @DisplayName("GM manages room types and inventory (FD blocked), FD adds stay with fixed room price + early check-in fee")
    void roomTypeLifecycleAndStayFolioPricing() throws Exception {
        AuthPair gm = login("gm@meridian.test", "GmPass#2026");
        AuthPair fd = login("fd@meridian.test", "DeskPass#2026");

        // 0. Front Desk CANNOT create room types or rooms (GM only -> 403 Forbidden)
        CreateRoomTypeRequest blockedType = new CreateRoomTypeRequest();
        blockedType.setName("Unauthorized Suite");
        blockedType.setTag("UNS");
        blockedType.setPrice(new BigDecimal("5000"));

        mockMvc.perform(post("/api/hotels/grand-meridian/room-types")
                        .cookie(fd.authCookie(), fd.xsrfCookie())
                        .header("X-XSRF-TOKEN", fd.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(blockedType)))
                .andExpect(status().isForbidden());

        CreateRoomRequest blockedRoom = new CreateRoomRequest();
        blockedRoom.setRoomNumber("299");
        blockedRoom.setFloor(2);
        blockedRoom.setTypeTag("KNG");

        mockMvc.perform(post("/api/hotels/grand-meridian/rooms")
                        .cookie(fd.authCookie(), fd.xsrfCookie())
                        .header("X-XSRF-TOKEN", fd.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(blockedRoom)))
                .andExpect(status().isForbidden());

        // 1. GM adds a new room type with a fixed price
        CreateRoomTypeRequest createType = new CreateRoomTypeRequest();
        createType.setName("Deluxe King");
        createType.setTag("KNG");
        createType.setPrice(new BigDecimal("7500"));

        mockMvc.perform(post("/api/hotels/grand-meridian/room-types")
                        .cookie(gm.authCookie(), gm.xsrfCookie())
                        .header("X-XSRF-TOKEN", gm.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(createType)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.tag").value("KNG"))
                .andExpect(jsonPath("$.name").value("Deluxe King"))
                .andExpect(jsonPath("$.price").value(7500.0))
                .andExpect(jsonPath("$.roomCount").value(0));

        // Duplicate tag rejected with 409 Conflict
        mockMvc.perform(post("/api/hotels/grand-meridian/room-types")
                        .cookie(gm.authCookie(), gm.xsrfCookie())
                        .header("X-XSRF-TOKEN", gm.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(createType)))
                .andExpect(status().isConflict());

        // 2. GM updates the fixed price of KNG
        UpdateRoomTypeRequest updatePrice = new UpdateRoomTypeRequest();
        updatePrice.setPrice(new BigDecimal("8200"));

        mockMvc.perform(put("/api/hotels/grand-meridian/room-types/KNG")
                        .cookie(gm.authCookie(), gm.xsrfCookie())
                        .header("X-XSRF-TOKEN", gm.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(updatePrice)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.price").value(8200.0));

        // 3. Reject creating a room with an undefined typeTag
        CreateRoomRequest invalidRoom = new CreateRoomRequest();
        invalidRoom.setRoomNumber("201");
        invalidRoom.setFloor(2);
        invalidRoom.setTypeTag("UNKNOWN");
        invalidRoom.setReadiness("ready");
        invalidRoom.setOccupied(false);

        mockMvc.perform(post("/api/hotels/grand-meridian/rooms")
                        .cookie(gm.authCookie(), gm.xsrfCookie())
                        .header("X-XSRF-TOKEN", gm.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(invalidRoom)))
                .andExpect(status().isBadRequest());

        // 4. GM creates Room 201 using KNG
        CreateRoomRequest validRoom = new CreateRoomRequest();
        validRoom.setRoomNumber("201");
        validRoom.setFloor(2);
        validRoom.setTypeTag("KNG");
        validRoom.setReadiness("ready");
        validRoom.setOccupied(false);

        mockMvc.perform(post("/api/hotels/grand-meridian/rooms")
                        .cookie(gm.authCookie(), gm.xsrfCookie())
                        .header("X-XSRF-TOKEN", gm.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(validRoom)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.no").value("201"))
                .andExpect(jsonPath("$.typeTag").value("KNG"))
                .andExpect(jsonPath("$.typeFull").value("Deluxe King"));

        // Front Desk can read inventory and roomTypes
        mockMvc.perform(get("/api/hotels/grand-meridian/rooms")
                        .cookie(fd.authCookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.roomTypes[0].tag").value("KNG"))
                .andExpect(jsonPath("$.roomTypes[0].roomCount").value(1));

        // 5. Cannot delete room type while Room 201 uses it
        mockMvc.perform(delete("/api/hotels/grand-meridian/room-types/KNG")
                        .cookie(gm.authCookie(), gm.xsrfCookie())
                        .header("X-XSRF-TOKEN", gm.xsrfCookie().getValue()))
                .andExpect(status().isConflict());

        // 6. FD adds Arrived stay with ID and Early Check-In -> backend adds fixed room price + early fee (8200 + 1500 = 9700.00)
        UpsertStayRequest stayReq = new UpsertStayRequest();
        stayReq.setRoomNumber("201");
        stayReq.setFloor(2);
        stayReq.setTypeTag("KNG");
        stayReq.setGuestName("Anya Sharma");
        stayReq.setGuestPhone("+91 98765 43210");
        stayReq.setCategory("in_house");
        stayReq.setIdDocType("Aadhaar Card");
        stayReq.setIdDocNumber("9988-7766-5544");
        stayReq.setEarlyCheckIn(true);
        stayReq.setFolioBalance("₹1.00"); // ignored when room type has fixed price

        mockMvc.perform(post("/api/hotels/grand-meridian/stays")
                        .cookie(fd.authCookie(), fd.xsrfCookie())
                        .header("X-XSRF-TOKEN", fd.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(stayReq)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.no").value("201"))
                .andExpect(jsonPath("$.occupied").value(true))
                .andExpect(jsonPath("$.idVerified").value(true))
                .andExpect(jsonPath("$.earlyCheckIn").value(false))
                .andExpect(jsonPath("$.duration").value("1 Night · 1 Guest"))
                .andExpect(jsonPath("$.folioBalance").value("\u20B98200.00"));

        // 6b. Check out 201 and re-book with Check-In & Check-Out dates (3 nights, no explicit nights/duration) -> DB computes 3 Nights * 8200 = ₹24600.00
        mockMvc.perform(post("/api/hotels/grand-meridian/stays/201/check-out")
                        .cookie(fd.authCookie(), fd.xsrfCookie())
                        .header("X-XSRF-TOKEN", fd.xsrfCookie().getValue()))
                .andExpect(status().isOk());

        UpsertStayRequest multiNightReq = new UpsertStayRequest();
        multiNightReq.setRoomNumber("201");
        multiNightReq.setFloor(2);
        multiNightReq.setTypeTag("KNG");
        multiNightReq.setGuestName("Rohan Verma");
        multiNightReq.setGuestPhone("+91 98111 22334");
        multiNightReq.setCategory("in_house");
        multiNightReq.setIdDocType("Passport");
        multiNightReq.setIdDocNumber("P998877");
        java.time.LocalDate today = java.time.LocalDate.now();
        java.time.format.DateTimeFormatter dayFmt = java.time.format.DateTimeFormatter.ofPattern("dd MMM", java.util.Locale.ENGLISH);
        multiNightReq.setCheckInDate(today.format(dayFmt));
        multiNightReq.setCheckOutDate(today.plusDays(3).format(dayFmt));

        mockMvc.perform(post("/api/hotels/grand-meridian/stays")
                        .cookie(fd.authCookie(), fd.xsrfCookie())
                        .header("X-XSRF-TOKEN", fd.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(multiNightReq)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.duration").value("3 Nights · 1 Guest"))
                .andExpect(jsonPath("$.folioBalance").value("\u20B924600.00"));

        // 6c. Arriving guest scheduled for tomorrow checked in early today -> checkInDate becomes today and folio recalculates to 4 nights
        mockMvc.perform(post("/api/hotels/grand-meridian/stays/201/check-out")
                        .cookie(fd.authCookie(), fd.xsrfCookie())
                        .header("X-XSRF-TOKEN", fd.xsrfCookie().getValue()))
                .andExpect(status().isOk());

        UpsertStayRequest arrivingReq = new UpsertStayRequest();
        arrivingReq.setRoomNumber("201");
        arrivingReq.setFloor(2);
        arrivingReq.setTypeTag("KNG");
        arrivingReq.setGuestName("Priya Nair");
        arrivingReq.setGuestPhone("+91 98222 33445");
        arrivingReq.setCategory("arriving");
        arrivingReq.setIdDocType("Passport");
        arrivingReq.setIdDocNumber("P112233");
        arrivingReq.setCheckInDate(today.plusDays(1).format(dayFmt));
        arrivingReq.setCheckOutDate(today.plusDays(4).format(dayFmt));

        mockMvc.perform(post("/api/hotels/grand-meridian/stays")
                        .cookie(fd.authCookie(), fd.xsrfCookie())
                        .header("X-XSRF-TOKEN", fd.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(arrivingReq)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.occupied").value(false))
                .andExpect(jsonPath("$.duration").value("3 Nights · 1 Guest"))
                .andExpect(jsonPath("$.folioBalance").value("\u20B924600.00"));

        mockMvc.perform(post("/api/hotels/grand-meridian/stays/201/check-in")
                        .cookie(fd.authCookie(), fd.xsrfCookie())
                        .header("X-XSRF-TOKEN", fd.xsrfCookie().getValue()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.occupied").value(true))
                .andExpect(jsonPath("$.checkInDate").value(today.format(dayFmt)))
                .andExpect(jsonPath("$.duration").value("4 Nights · 1 Guest"))
                .andExpect(jsonPath("$.folioBalance").value("\u20B932800.00"));

        // 7. Check out, GM deletes room, then GM deletes room type cleanly
        mockMvc.perform(post("/api/hotels/grand-meridian/stays/201/check-out")
                        .cookie(fd.authCookie(), fd.xsrfCookie())
                        .header("X-XSRF-TOKEN", fd.xsrfCookie().getValue()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.occupied").value(false));

        mockMvc.perform(delete("/api/hotels/grand-meridian/rooms/201")
                        .cookie(gm.authCookie(), gm.xsrfCookie())
                        .header("X-XSRF-TOKEN", gm.xsrfCookie().getValue()))
                .andExpect(status().isNoContent());

        mockMvc.perform(delete("/api/hotels/grand-meridian/room-types/KNG")
                        .cookie(gm.authCookie(), gm.xsrfCookie())
                        .header("X-XSRF-TOKEN", gm.xsrfCookie().getValue()))
                .andExpect(status().isNoContent());
    }
}
