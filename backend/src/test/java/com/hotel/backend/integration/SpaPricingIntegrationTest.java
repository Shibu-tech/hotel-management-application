package com.hotel.backend.integration;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.hotel.backend.dto.GuestLoginRequest;
import com.hotel.backend.dto.LoginRequest;
import com.hotel.backend.dto.SpaRoomTypePriceDto;
import com.hotel.backend.dto.UpsertSpaServiceRequest;
import com.hotel.backend.model.Hotel;
import com.hotel.backend.model.Role;
import com.hotel.backend.model.Room;
import com.hotel.backend.model.SpaPricingMode;
import com.hotel.backend.model.User;
import com.hotel.backend.repository.DepartmentRepository;
import com.hotel.backend.repository.FloorRepository;
import com.hotel.backend.repository.HotelRepository;
import com.hotel.backend.repository.HotelSpaConfigRepository;
import com.hotel.backend.repository.RoomRepository;
import com.hotel.backend.repository.SpaServiceRepository;
import com.hotel.backend.repository.UserRepository;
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
import java.util.List;

import static org.hamcrest.Matchers.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
class SpaPricingIntegrationTest {

    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private UserRepository userRepository;
    @Autowired private HotelRepository hotelRepository;
    @Autowired private DepartmentRepository departmentRepository;
    @Autowired private RoomRepository roomRepository;
    @Autowired private FloorRepository floorRepository;
    @Autowired private SpaServiceRepository spaServiceRepository;
    @Autowired private HotelSpaConfigRepository hotelSpaConfigRepository;
    @Autowired private PasswordEncoder passwordEncoder;
    @Autowired private LoginRateLimiter loginRateLimiter;

    private Hotel hotelA;
    private Hotel hotelB;

    private record AuthPair(Cookie authCookie, Cookie xsrfCookie) {}

    @BeforeEach
    void setUp() {
        loginRateLimiter.clearAll();
        spaServiceRepository.deleteAll();
        hotelSpaConfigRepository.deleteAll();
        roomRepository.deleteAll();
        floorRepository.deleteAll();
        userRepository.deleteAll();
        departmentRepository.deleteAll();
        hotelRepository.deleteAll();

        hotelA = hotelRepository.save(Hotel.builder()
                .name("The Grand ADP Resort & Residences")
                .slug("grand-adp")
                .active(true)
                .build());

        hotelB = hotelRepository.save(Hotel.builder()
                .name("I Town")
                .slug("i-town")
                .active(true)
                .build());

        userRepository.save(User.builder()
                .fullName("Rajesh Sharma")
                .email("gm@grandadp.test")
                .password(passwordEncoder.encode("GmPass#2026"))
                .role(Role.GENERAL_MANAGER)
                .employeeCode("EMP-GM1")
                .hotel(hotelA)
                .active(true)
                .build());

        userRepository.save(User.builder()
                .fullName("Elena Brandt")
                .email("spa.fulfiller@grandadp.test")
                .password(passwordEncoder.encode("GmPass#2026"))
                .role(Role.FULFILLER)
                .employeeCode("EMP-SP1")
                .hotel(hotelA)
                .active(true)
                .build());

        userRepository.save(User.builder()
                .fullName("I Town GM")
                .email("gm@itown.test")
                .password(passwordEncoder.encode("GmPass#2026"))
                .role(Role.GENERAL_MANAGER)
                .employeeCode("EMP-IT1")
                .hotel(hotelB)
                .active(true)
                .build());

        roomRepository.save(Room.builder()
                .hotel(hotelA)
                .roomNumber("101")
                .floor(1)
                .typeTag("STD")
                .typeFull("Standard")
                .occupied(true)
                .badgeStatus("OCCUPIED")
                .guestName("Guest Standard")
                .guestEmail("std.guest@example.com")
                .bookingRef("STAY-STD-101")
                .build());

        roomRepository.save(Room.builder()
                .hotel(hotelA)
                .roomNumber("402")
                .floor(4)
                .typeTag("STE")
                .typeFull("Executive Suite")
                .occupied(true)
                .badgeStatus("OCCUPIED")
                .guestName("Elena Rostova")
                .guestEmail("elena.rostova@example.com")
                .bookingRef("STAY-STE-402")
                .build());
    }

    private AuthPair signInStaff(String email) throws Exception {
        MvcResult res = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                LoginRequest.builder().email(email).password("GmPass#2026").build())))
                .andExpect(status().isOk())
                .andReturn();
        return new AuthPair(res.getResponse().getCookie("hotel_auth_token"), res.getResponse().getCookie("XSRF-TOKEN"));
    }

    private Cookie signInGuest(Long hotelId, String email) throws Exception {
        GuestLoginRequest req = new GuestLoginRequest();
        req.setHotelId(hotelId);
        req.setIdentifier(email);
        MvcResult res = mockMvc.perform(post("/api/guest-auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(req)))
                .andExpect(status().isOk())
                .andReturn();
        return res.getResponse().getCookie("hotel_guest_token");
    }

    @Test
    @DisplayName("GM can switch seamlessly between Uniform and Room-Type-Specific pricing and Guest Portal updates live")
    void dualModePricingUpdatesGuestPortalByRoomType() throws Exception {
        AuthPair gm = signInStaff("gm@grandadp.test");
        Cookie stdGuestCookie = signInGuest(hotelA.getId(), "std.guest@example.com");
        Cookie suiteGuestCookie = signInGuest(hotelA.getId(), "elena.rostova@example.com");

        // 1. Baseline catalog loads and seeds 18 treatments
        mockMvc.perform(get("/api/hotels/grand-adp/spa/services")
                        .cookie(gm.authCookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.services", hasSize(18)))
                .andExpect(jsonPath("$.availableRoomTypes", hasItems("Standard", "Deluxe", "Suite", "Executive Suite")));

        // 2. GM creates custom service in Case 1: UNIFORM pricing
        UpsertSpaServiceRequest createReq = new UpsertSpaServiceRequest();
        createReq.setName("Saffron Royal Elixir Therapy");
        createReq.setCategory("Exotic & Luxury Experiences");
        createReq.setDuration("75 min");
        createReq.setDurationMins(75);
        createReq.setDesc("Warm saffron botanical ritual.");
        createReq.setPricingMode(SpaPricingMode.UNIFORM);
        createReq.setUniformPrice(BigDecimal.valueOf(3500));
        createReq.setUniformCouplePrice(BigDecimal.valueOf(6400));
        createReq.setSupportsCouple(true);
        createReq.setAvailable(true);

        MvcResult createdRes = mockMvc.perform(post("/api/hotels/grand-adp/spa/services")
                        .cookie(gm.authCookie(), gm.xsrfCookie())
                        .header("X-XSRF-TOKEN", gm.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(createReq)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.pricingMode").value("UNIFORM"))
                .andExpect(jsonPath("$.uniformPrice").value(3500))
                .andReturn();

        Long serviceId = objectMapper.readTree(createdRes.getResponse().getContentAsString()).get("id").asLong();

        // Both Standard (101) and Executive Suite (402) guests see Uniform 3500
        mockMvc.perform(get("/api/guest-auth/spa-services").cookie(stdGuestCookie))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.services[?(@.id == " + serviceId + ")].effectivePrice").value(hasItem(3500.0)))
                .andExpect(jsonPath("$.services[?(@.id == " + serviceId + ")].hasCustomRoomPrice").value(hasItem(false)));

        mockMvc.perform(get("/api/guest-auth/spa-services").cookie(suiteGuestCookie))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.services[?(@.id == " + serviceId + ")].effectivePrice").value(hasItem(3500.0)))
                .andExpect(jsonPath("$.services[?(@.id == " + serviceId + ")].hasCustomRoomPrice").value(hasItem(false)));

        // 3. GM switches to Case 2: ROOM_TYPE_SPECIFIC custom pricing
        UpsertSpaServiceRequest roomSpecificReq = new UpsertSpaServiceRequest();
        roomSpecificReq.setName("Saffron Royal Elixir Therapy");
        roomSpecificReq.setCategory("Exotic & Luxury Experiences");
        roomSpecificReq.setDuration("75 min");
        roomSpecificReq.setDurationMins(75);
        roomSpecificReq.setDesc("Warm saffron botanical ritual.");
        roomSpecificReq.setPricingMode(SpaPricingMode.ROOM_TYPE_SPECIFIC);
        roomSpecificReq.setUniformPrice(BigDecimal.valueOf(3500));
        roomSpecificReq.setUniformCouplePrice(BigDecimal.valueOf(6400));
        roomSpecificReq.setSupportsCouple(true);
        roomSpecificReq.setAvailable(true);
        roomSpecificReq.setRoomTypePrices(List.of(
                new SpaRoomTypePriceDto(null, "Standard", BigDecimal.valueOf(3100), BigDecimal.valueOf(5700), true),
                new SpaRoomTypePriceDto(null, "Deluxe", BigDecimal.valueOf(3800), BigDecimal.valueOf(7000), true),
                new SpaRoomTypePriceDto(null, "Suite", BigDecimal.valueOf(4900), BigDecimal.valueOf(9000), true)
        ));

        mockMvc.perform(put("/api/hotels/grand-adp/spa/services/" + serviceId)
                        .cookie(gm.authCookie(), gm.xsrfCookie())
                        .header("X-XSRF-TOKEN", gm.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(roomSpecificReq)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.pricingMode").value("ROOM_TYPE_SPECIFIC"))
                .andExpect(jsonPath("$.roomTypePrices", hasSize(3)));

        // Standard guest sees 3100; Executive Suite guest sees Suite tier custom rate 4900
        mockMvc.perform(get("/api/guest-auth/spa-services").cookie(stdGuestCookie))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.services[?(@.id == " + serviceId + ")].effectivePrice").value(hasItem(3100.0)))
                .andExpect(jsonPath("$.services[?(@.id == " + serviceId + ")].hasCustomRoomPrice").value(hasItem(true)));

        mockMvc.perform(get("/api/guest-auth/spa-services").cookie(suiteGuestCookie))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.services[?(@.id == " + serviceId + ")].effectivePrice").value(hasItem(4900.0)))
                .andExpect(jsonPath("$.services[?(@.id == " + serviceId + ")].appliedRoomType").value(hasItem("Suite")))
                .andExpect(jsonPath("$.services[?(@.id == " + serviceId + ")].hasCustomRoomPrice").value(hasItem(true)));

        // 4. GM switches back to Case 1: UNIFORM (preserving roomTypePrices in DB while applying uniformPrice)
        UpsertSpaServiceRequest backToUniformReq = new UpsertSpaServiceRequest();
        backToUniformReq.setName("Saffron Royal Elixir Therapy");
        backToUniformReq.setCategory("Exotic & Luxury Experiences");
        backToUniformReq.setDuration("75 min");
        backToUniformReq.setDurationMins(75);
        backToUniformReq.setDesc("Warm saffron botanical ritual.");
        backToUniformReq.setPricingMode(SpaPricingMode.UNIFORM);
        backToUniformReq.setUniformPrice(BigDecimal.valueOf(3999));
        backToUniformReq.setUniformCouplePrice(BigDecimal.valueOf(7499));
        backToUniformReq.setSupportsCouple(true);
        backToUniformReq.setAvailable(true);

        mockMvc.perform(put("/api/hotels/grand-adp/spa/services/" + serviceId)
                        .cookie(gm.authCookie(), gm.xsrfCookie())
                        .header("X-XSRF-TOKEN", gm.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(backToUniformReq)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.pricingMode").value("UNIFORM"))
                .andExpect(jsonPath("$.roomTypePrices", hasSize(3)));

        mockMvc.perform(get("/api/guest-auth/spa-services").cookie(suiteGuestCookie))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.services[?(@.id == " + serviceId + ")].effectivePrice").value(hasItem(3999.0)))
                .andExpect(jsonPath("$.services[?(@.id == " + serviceId + ")].hasCustomRoomPrice").value(hasItem(false)));

        // 5. GM pauses service -> hidden from Guest Portal
        mockMvc.perform(patch("/api/hotels/grand-adp/spa/services/" + serviceId + "/availability")
                        .cookie(gm.authCookie(), gm.xsrfCookie())
                        .header("X-XSRF-TOKEN", gm.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"available\":false}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.available").value(false));

        mockMvc.perform(get("/api/guest-auth/spa-services").cookie(suiteGuestCookie))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.services[?(@.id == " + serviceId + ")]", hasSize(0)));

        // 6. Creating a new Case 2 service directly with roomTypePrices populated persists cleanly
        UpsertSpaServiceRequest createRoomSpecificReq = new UpsertSpaServiceRequest();
        createRoomSpecificReq.setName("Lotus Crystal Ritual");
        createRoomSpecificReq.setCategory("Wellness");
        createRoomSpecificReq.setDuration("60 min");
        createRoomSpecificReq.setDurationMins(60);
        createRoomSpecificReq.setDesc("Custom room-type wellness package.");
        createRoomSpecificReq.setPricingMode(SpaPricingMode.ROOM_TYPE_SPECIFIC);
        createRoomSpecificReq.setUniformPrice(BigDecimal.valueOf(2400));
        createRoomSpecificReq.setUniformCouplePrice(BigDecimal.valueOf(4500));
        createRoomSpecificReq.setSupportsCouple(true);
        createRoomSpecificReq.setAvailable(true);
        createRoomSpecificReq.setRoomTypePrices(List.of(
                new SpaRoomTypePriceDto(null, "Standard", BigDecimal.valueOf(2100), BigDecimal.valueOf(3900), true),
                new SpaRoomTypePriceDto(null, "Deluxe", BigDecimal.valueOf(2500), BigDecimal.valueOf(4700), false),
                new SpaRoomTypePriceDto(null, "Executive Suite", BigDecimal.valueOf(3200), BigDecimal.valueOf(6000), true)
        ));

        mockMvc.perform(post("/api/hotels/grand-adp/spa/services")
                        .cookie(gm.authCookie(), gm.xsrfCookie())
                        .header("X-XSRF-TOKEN", gm.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(createRoomSpecificReq)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.pricingMode").value("ROOM_TYPE_SPECIFIC"))
                .andExpect(jsonPath("$.roomTypePrices", hasSize(3)));
    }

    @Test
    @DisplayName("Enforces RBAC and cross-tenant isolation on Spa configuration endpoints")
    void enforcesRoleAndTenantIsolation() throws Exception {
        AuthPair fulfiller = signInStaff("spa.fulfiller@grandadp.test");
        AuthPair otherHotelGm = signInStaff("gm@itown.test");

        UpsertSpaServiceRequest req = new UpsertSpaServiceRequest();
        req.setName("Unauthorized Service");
        req.setCategory("Wellness");
        req.setPricingMode(SpaPricingMode.UNIFORM);
        req.setUniformPrice(BigDecimal.valueOf(1500));

        mockMvc.perform(post("/api/hotels/grand-adp/spa/services")
                        .cookie(fulfiller.authCookie(), fulfiller.xsrfCookie())
                        .header("X-XSRF-TOKEN", fulfiller.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(req)))
                .andExpect(status().isForbidden());

        mockMvc.perform(get("/api/hotels/grand-adp/spa/services")
                        .cookie(otherHotelGm.authCookie()))
                .andExpect(status().isForbidden());
    }

    @Test
    @DisplayName("GM can add and delete Spa categories and changes sync to Guest Portal")
    void managesSpaCategoriesAndSyncsGuestPortal() throws Exception {
        AuthPair gm = signInStaff("gm@grandadp.test");

        // 1. Add custom category
        mockMvc.perform(post("/api/hotels/grand-adp/spa/categories")
                        .cookie(gm.authCookie(), gm.xsrfCookie())
                        .header("X-XSRF-TOKEN", gm.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Ayurveda & Detox\"}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.categories", hasItem("Ayurveda & Detox")));

        // Verify Guest Portal public catalog receives new category immediately
        mockMvc.perform(get("/api/hotels/grand-adp/public-spa"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.categories", hasItem("Ayurveda & Detox")));

        // 2. Delete Wellness category along with its seeded services
        mockMvc.perform(delete("/api/hotels/grand-adp/spa/categories")
                        .cookie(gm.authCookie(), gm.xsrfCookie())
                        .header("X-XSRF-TOKEN", gm.xsrfCookie().getValue())
                        .param("name", "Wellness")
                        .param("deleteServices", "true"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.categories", not(hasItem("Wellness"))))
                .andExpect(jsonPath("$.services[?(@.category == 'Wellness')]", hasSize(0)));

        // Verify Guest Portal no longer returns deleted category
        mockMvc.perform(get("/api/hotels/grand-adp/public-spa"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.categories", not(hasItem("Wellness"))))
                .andExpect(jsonPath("$.services[?(@.category == 'Wellness')]", hasSize(0)));
    }
}
