package com.hotel.backend.integration;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.hotel.backend.dto.GuestLoginRequest;
import com.hotel.backend.dto.LoginRequest;
import com.hotel.backend.dto.RoomServiceDtos;
import com.hotel.backend.dto.SpaRoomTypePriceDto;
import com.hotel.backend.dto.UpsertSpaServiceRequest;
import com.hotel.backend.model.Department;
import com.hotel.backend.model.Hotel;
import com.hotel.backend.model.Role;
import com.hotel.backend.model.Room;
import com.hotel.backend.model.RoomType;
import com.hotel.backend.model.SpaPricingMode;
import com.hotel.backend.model.User;
import com.hotel.backend.repository.DepartmentRepository;
import com.hotel.backend.repository.FloorRepository;
import com.hotel.backend.repository.HotelRepository;
import com.hotel.backend.repository.HotelSpaConfigRepository;
import com.hotel.backend.repository.RoomRepository;
import com.hotel.backend.repository.RoomServiceRequestRepository;
import com.hotel.backend.repository.RoomTypeRepository;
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
import java.util.Locale;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;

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
    @Autowired private RoomTypeRepository roomTypeRepository;
    @Autowired private FloorRepository floorRepository;
    @Autowired private SpaServiceRepository spaServiceRepository;
    @Autowired private HotelSpaConfigRepository hotelSpaConfigRepository;
    @Autowired private RoomServiceRequestRepository roomServiceRequestRepository;
    @Autowired private PasswordEncoder passwordEncoder;
    @Autowired private LoginRateLimiter loginRateLimiter;

    private Hotel hotelA;
    private Hotel hotelB;

    private record AuthPair(Cookie authCookie, Cookie xsrfCookie) {}

    @BeforeEach
    void setUp() {
        loginRateLimiter.clearAll();
        roomServiceRequestRepository.deleteAll();
        spaServiceRepository.deleteAll();
        hotelSpaConfigRepository.deleteAll();
        roomRepository.deleteAll();
        roomTypeRepository.deleteAll();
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

        Department spaDept = departmentRepository.save(Department.builder()
                .hotel(hotelA)
                .name("Spa")
                .build());

        userRepository.save(User.builder()
                .fullName("Elena Brandt")
                .email("spa.fulfiller@grandadp.test")
                .password(passwordEncoder.encode("GmPass#2026"))
                .role(Role.FULFILLER)
                .employeeCode("EMP-SP1")
                .hotel(hotelA)
                .department(spaDept)
                .active(true)
                .gender("FEMALE")
                .dutyStatus("ON_DUTY")
                .build());

        userRepository.save(User.builder()
                .fullName("Spa Supervisor")
                .email("spa.supervisor@grandadp.test")
                .password(passwordEncoder.encode("GmPass#2026"))
                .role(Role.SUPERVISOR)
                .employeeCode("EMP-SP2")
                .hotel(hotelA)
                .department(spaDept)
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

        roomTypeRepository.save(new RoomType(hotelA, "STD", "Standard", BigDecimal.valueOf(5000)));
        roomTypeRepository.save(new RoomType(hotelA, "DLX", "Deluxe", BigDecimal.valueOf(7500)));
        roomTypeRepository.save(new RoomType(hotelA, "SUT", "Suite", BigDecimal.valueOf(12000)));
        roomTypeRepository.save(new RoomType(hotelA, "STE", "Executive Suite", BigDecimal.valueOf(15000)));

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

    private AuthPair signInGuestAuth(Long hotelId, String email) throws Exception {
        GuestLoginRequest req = new GuestLoginRequest();
        req.setHotelId(hotelId);
        req.setIdentifier(email);
        MvcResult res = mockMvc.perform(post("/api/guest-auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(req)))
                .andExpect(status().isOk())
                .andReturn();
        return new AuthPair(res.getResponse().getCookie("hotel_guest_token"), res.getResponse().getCookie("XSRF-TOKEN"));
    }

    private Cookie signInGuest(Long hotelId, String email) throws Exception {
        return signInGuestAuth(hotelId, email).authCookie();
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

    @Test
    @DisplayName("Group Spa booking multiplies price by guest count and posts to room folio only after fulfiller completes")
    void groupSpaBookingPostsToFolioOnlyUponFulfillerCompletion() throws Exception {
        AuthPair gm = signInStaff("gm@grandadp.test");
        AuthPair fulfiller = signInStaff("spa.fulfiller@grandadp.test");
        AuthPair suiteGuest = signInGuestAuth(hotelA.getId(), "elena.rostova@example.com");
        Cookie suiteGuestCookie = suiteGuest.authCookie();

        // Fetch seeded services so we have a real numeric service ID and its uniform price
        MvcResult catalogRes = mockMvc.perform(get("/api/guest-auth/spa-services").cookie(suiteGuestCookie))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.services", not(empty())))
                .andReturn();
        var firstService = objectMapper.readTree(catalogRes.getResponse().getContentAsString()).get("services").get(0);
        String serviceId = firstService.get("id").asText();
        int unitPrice = firstService.get("effectivePrice").asInt();
        int expectedChargeMinor = unitPrice * 3 * 100;
        String expectedRoomFolio = String.format(Locale.ROOT, "₹%.2f", unitPrice * 3.0);

        // 1. Guest books Spa for 3 people in the same room ("group" session type)
        RoomServiceDtos.CreateSpaBookingRequest bookingReq = new RoomServiceDtos.CreateSpaBookingRequest(
                UUID.randomUUID(),
                serviceId,
                "group",
                3,
                "Today · 16:30",
                "none",
                true,
                "Room 402 · 3 guests together"
        );

        MvcResult bookingRes = mockMvc.perform(post("/api/guest-auth/spa-bookings")
                        .cookie(suiteGuest.authCookie(), suiteGuest.xsrfCookie())
                        .header("X-XSRF-TOKEN", suiteGuest.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(bookingReq)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.chargeMinor").value(expectedChargeMinor))
                .andExpect(jsonPath("$.status").value("ASSIGNED"))
                .andReturn();

        var bookingNode = objectMapper.readTree(bookingRes.getResponse().getContentAsString());
        String requestId = bookingNode.get("id").asText();
        long v2 = bookingNode.get("version").asLong();

        // 2. Before completion: room folio has 0 posted lines and Room 402 balance is not charged yet
        mockMvc.perform(get("/api/guest-auth/room-service/folio").cookie(suiteGuestCookie))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));
        assertNotEquals(expectedRoomFolio,
                roomRepository.findByHotelAndRoomNumber(hotelA, "402").orElseThrow().getFolioBalance());

        // 3. Assigned Spa Task Fulfiller starts the booking -> still not billed while IN_PROGRESS
        MvcResult startRes = mockMvc.perform(post("/api/hotels/grand-adp/room-service/" + requestId + "/actions")
                        .cookie(fulfiller.authCookie(), fulfiller.xsrfCookie())
                        .header("X-XSRF-TOKEN", fulfiller.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                new RoomServiceDtos.ActionRequest(RoomServiceDtos.Action.START, v2, "Starting treatment", null))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("IN_PROGRESS"))
                .andReturn();
        long v3 = objectMapper.readTree(startRes.getResponse().getContentAsString()).get("version").asLong();

        mockMvc.perform(get("/api/guest-auth/room-service/folio").cookie(suiteGuestCookie))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));
        assertNotEquals(expectedRoomFolio,
                roomRepository.findByHotelAndRoomNumber(hotelA, "402").orElseThrow().getFolioBalance());

        // 4. The fulfiller requests inspection and the supervisor approves it.
        MvcResult inspection = mockMvc.perform(post("/api/hotels/grand-adp/room-service/" + requestId + "/actions")
                        .cookie(fulfiller.authCookie(), fulfiller.xsrfCookie())
                        .header("X-XSRF-TOKEN", fulfiller.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                new RoomServiceDtos.ActionRequest(RoomServiceDtos.Action.SUBMIT_INSPECTION, v3, "All 3 guests serviced", null))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("AWAITING_INSPECTION"))
                .andReturn();
        mockMvc.perform(get("/api/guest-auth/room-service/folio").cookie(suiteGuestCookie))
                .andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(0));
        long inspectionVersion = objectMapper.readTree(inspection.getResponse().getContentAsString()).get("version").asLong();
        AuthPair spaSupervisor = signInStaff("spa.supervisor@grandadp.test");
        mockMvc.perform(post("/api/hotels/grand-adp/room-service/" + requestId + "/actions")
                        .cookie(spaSupervisor.authCookie(), spaSupervisor.xsrfCookie())
                        .header("X-XSRF-TOKEN", spaSupervisor.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                new RoomServiceDtos.ActionRequest(RoomServiceDtos.Action.COMPLETE, inspectionVersion, null, null))))
                .andExpect(status().isOk()).andExpect(jsonPath("$.status").value("COMPLETED"));

        mockMvc.perform(get("/api/guest-auth/room-service/folio").cookie(suiteGuestCookie))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].amountMinor").value(expectedChargeMinor));
        assertEquals(expectedRoomFolio,
                roomRepository.findByHotelAndRoomNumber(hotelA, "402").orElseThrow().getFolioBalance());

        // 5. GM room folio endpoint and Guest session both reflect the completed Spa charge
        mockMvc.perform(get("/api/guest-auth/session").cookie(suiteGuestCookie))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.folioBalance").value(expectedRoomFolio));
        mockMvc.perform(get("/api/hotels/grand-adp/rooms/402/room-service-folio")
                        .cookie(gm.authCookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].amountMinor").value(expectedChargeMinor));
    }

    @Test
    @DisplayName("Routes Spa bookings strictly to active On-Duty Spa Task Fulfillers matching therapist gender preference")
    void routesSpaBookingByGenderAndActiveOnDutyStatus() throws Exception {
        var spaDept = departmentRepository.findByHotelIdAndNameIgnoreCase(hotelA.getId(), "Spa").orElseThrow();
        User maleFulfiller = userRepository.save(User.builder()
                .fullName("Rohan Mehta")
                .email("male.spa@grandadp.test")
                .password(passwordEncoder.encode("GmPass#2026"))
                .role(Role.FULFILLER)
                .employeeCode("EMP-SP2")
                .hotel(hotelA)
                .department(spaDept)
                .active(true)
                .gender("MALE")
                .dutyStatus("ON_DUTY")
                .build());

        User secondFemaleFulfiller = userRepository.save(User.builder()
                .fullName("Priya Verma")
                .email("female2.spa@grandadp.test")
                .password(passwordEncoder.encode("GmPass#2026"))
                .role(Role.FULFILLER)
                .employeeCode("EMP-SP3")
                .hotel(hotelA)
                .department(spaDept)
                .active(true)
                .gender("FEMALE")
                .dutyStatus("ON_DUTY")
                .build());

        AuthPair gm = signInStaff("gm@grandadp.test");
        AuthPair elena = signInStaff("spa.fulfiller@grandadp.test");
        AuthPair rohan = signInStaff("male.spa@grandadp.test");
        AuthPair suiteGuest = signInGuestAuth(hotelA.getId(), "elena.rostova@example.com");

        MvcResult catalogRes = mockMvc.perform(get("/api/guest-auth/spa-services").cookie(suiteGuest.authCookie()))
                .andExpect(status().isOk())
                .andReturn();
        String serviceId = objectMapper.readTree(catalogRes.getResponse().getContentAsString())
                .get("services").get(0).get("id").asText();

        // 1. Male therapist preference directs specifically to active On-Duty Male Spa Fulfiller (Rohan Mehta)
        RoomServiceDtos.CreateSpaBookingRequest maleReq = new RoomServiceDtos.CreateSpaBookingRequest(
                UUID.randomUUID(), serviceId, "single", 1, "Today · 17:00", "male", true, "Prefer male therapist");
        MvcResult maleRes = mockMvc.perform(post("/api/guest-auth/spa-bookings")
                        .cookie(suiteGuest.authCookie(), suiteGuest.xsrfCookie())
                        .header("X-XSRF-TOKEN", suiteGuest.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(maleReq)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("ASSIGNED"))
                .andReturn();
        String maleReqId = objectMapper.readTree(maleRes.getResponse().getContentAsString()).get("id").asText();

        mockMvc.perform(get("/api/hotels/grand-adp/room-service").cookie(rohan.authCookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.id == '" + maleReqId + "')].assigneeId").value(hasItem(maleFulfiller.getId().intValue())))
                .andExpect(jsonPath("$[?(@.id == '" + maleReqId + "')].assignee").value(hasItem("Rohan Mehta")));

        // 2. Female therapist preference directs specifically to active On-Duty Female Spa Fulfiller (Elena or Priya)
        RoomServiceDtos.CreateSpaBookingRequest femaleReq = new RoomServiceDtos.CreateSpaBookingRequest(
                UUID.randomUUID(), serviceId, "single", 1, "Today · 18:00", "female", true, "Prefer female therapist");
        MvcResult femaleRes = mockMvc.perform(post("/api/guest-auth/spa-bookings")
                        .cookie(suiteGuest.authCookie(), suiteGuest.xsrfCookie())
                        .header("X-XSRF-TOKEN", suiteGuest.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(femaleReq)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("ASSIGNED"))
                .andReturn();
        String femaleReqId = objectMapper.readTree(femaleRes.getResponse().getContentAsString()).get("id").asText();

        // Confirm it was NOT assigned to Rohan
        mockMvc.perform(get("/api/hotels/grand-adp/room-service").cookie(rohan.authCookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.id == '" + femaleReqId + "')].assignee").value(not(hasItem("Rohan Mehta"))));

        // 3. Elena goes OFF_DUTY; Female therapist request must skip Elena and route directly to Priya Verma
        mockMvc.perform(patch("/api/auth/duty-status")
                        .cookie(elena.authCookie(), elena.xsrfCookie())
                        .header("X-XSRF-TOKEN", elena.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"dutyStatus\":\"OFF_DUTY\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.dutyStatus").value("OFF_DUTY"));

        RoomServiceDtos.CreateSpaBookingRequest femaleWhenElenaOffReq = new RoomServiceDtos.CreateSpaBookingRequest(
                UUID.randomUUID(), serviceId, "single", 1, "Today · 18:30", "female", true, "Female therapist needed");
        MvcResult femaleWhenElenaOffRes = mockMvc.perform(post("/api/guest-auth/spa-bookings")
                        .cookie(suiteGuest.authCookie(), suiteGuest.xsrfCookie())
                        .header("X-XSRF-TOKEN", suiteGuest.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(femaleWhenElenaOffReq)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("ASSIGNED"))
                .andReturn();
        String femaleWhenElenaOffId = objectMapper.readTree(femaleWhenElenaOffRes.getResponse().getContentAsString()).get("id").asText();

        AuthPair spaSupervisor = signInStaff("spa.supervisor@grandadp.test");
        mockMvc.perform(get("/api/hotels/grand-adp/room-service").cookie(spaSupervisor.authCookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.id == '" + femaleWhenElenaOffId + "')].assigneeId")
                        .value(hasItem(secondFemaleFulfiller.getId().intValue())))
                .andExpect(jsonPath("$[?(@.id == '" + femaleWhenElenaOffId + "')].assignee")
                        .value(hasItem("Priya Verma")));

        // 4. Rohan goes ON_BREAK; Male therapist request finds no active On-Duty male fulfiller so stays QUEUED
        mockMvc.perform(patch("/api/auth/duty-status")
                        .cookie(rohan.authCookie(), rohan.xsrfCookie())
                        .header("X-XSRF-TOKEN", rohan.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"dutyStatus\":\"ON_BREAK\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.dutyStatus").value("ON_BREAK"));

        RoomServiceDtos.CreateSpaBookingRequest maleWhileBreakReq = new RoomServiceDtos.CreateSpaBookingRequest(
                UUID.randomUUID(), serviceId, "single", 1, "Today · 19:00", "male", true, "Male while on break");
        mockMvc.perform(post("/api/guest-auth/spa-bookings")
                        .cookie(suiteGuest.authCookie(), suiteGuest.xsrfCookie())
                        .header("X-XSRF-TOKEN", suiteGuest.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(maleWhileBreakReq)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("QUEUED"));
    }

    @Test
    @DisplayName("New hotel starts with zero default Spa services and Guest Portal shows only what GM adds")
    void newHotelStartsWithZeroDefaultSpaServicesAndSyncsGmAdditionsToGuest() throws Exception {
        roomTypeRepository.save(new RoomType(hotelB, "LV", "Lagoon Villa", BigDecimal.valueOf(18000)));
        roomTypeRepository.save(new RoomType(hotelB, "DLX", "Deluxe", BigDecimal.valueOf(9500)));
        roomRepository.save(Room.builder()
                .hotel(hotelB)
                .roomNumber("201")
                .floor(2)
                .typeTag("DLX")
                .typeFull("Deluxe")
                .occupied(true)
                .badgeStatus("OCCUPIED")
                .guestName("Aarav Sen")
                .guestEmail("aarav.itown@example.com")
                .bookingRef("STAY-ITOWN-201")
                .build());
        // Legacy/unregistered Room row whose type was removed from Room Types must NOT pollute availableRoomTypes
        roomRepository.save(Room.builder()
                .hotel(hotelB)
                .roomNumber("202")
                .floor(2)
                .typeTag("OLD")
                .typeFull("Retired Legacy Room")
                .occupied(false)
                .badgeStatus("READY")
                .build());

        AuthPair newHotelGm = signInStaff("gm@itown.test");
        Cookie newHotelGuestCookie = signInGuest(hotelB.getId(), "aarav.itown@example.com");

        // 1. Both GM portal and Guest Portal start completely empty (0 default services)
        // and availableRoomTypes reflects ONLY this hotel's current Room Types in Hotel-Wide Room Matrix
        mockMvc.perform(get("/api/hotels/i-town/spa/services")
                        .cookie(newHotelGm.authCookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.services", hasSize(0)))
                .andExpect(jsonPath("$.availableRoomTypes", containsInAnyOrder("Lagoon Villa", "Deluxe")));

        mockMvc.perform(get("/api/hotels/i-town/public-spa"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.services", hasSize(0)));

        mockMvc.perform(get("/api/guest-auth/spa-services")
                        .cookie(newHotelGuestCookie))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.services", hasSize(0)));

        // 2. GM adds one custom Spa service -> appears strictly for both GM and Guest Portal
        UpsertSpaServiceRequest addReq = new UpsertSpaServiceRequest();
        addReq.setName("Ocean Breeze Signature Therapy");
        addReq.setCategory("Essential Spa");
        addReq.setDuration("60 min");
        addReq.setDurationMins(60);
        addReq.setDesc("Custom coastal spa ritual.");
        addReq.setPricingMode(SpaPricingMode.UNIFORM);
        addReq.setUniformPrice(BigDecimal.valueOf(4200));
        addReq.setUniformCouplePrice(BigDecimal.valueOf(7800));
        addReq.setSupportsCouple(true);
        addReq.setAvailable(true);

        mockMvc.perform(post("/api/hotels/i-town/spa/services")
                        .cookie(newHotelGm.authCookie(), newHotelGm.xsrfCookie())
                        .header("X-XSRF-TOKEN", newHotelGm.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(addReq)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.name").value("Ocean Breeze Signature Therapy"));

        mockMvc.perform(get("/api/hotels/i-town/spa/services")
                        .cookie(newHotelGm.authCookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.services", hasSize(1)))
                .andExpect(jsonPath("$.services[0].name").value("Ocean Breeze Signature Therapy"));

        mockMvc.perform(get("/api/hotels/i-town/public-spa"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.services", hasSize(1)))
                .andExpect(jsonPath("$.services[0].name").value("Ocean Breeze Signature Therapy"))
                .andExpect(jsonPath("$.services[0].effectivePrice").value(4200.0));

        mockMvc.perform(get("/api/guest-auth/spa-services")
                        .cookie(newHotelGuestCookie))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.services", hasSize(1)))
                .andExpect(jsonPath("$.services[0].name").value("Ocean Breeze Signature Therapy"))
                .andExpect(jsonPath("$.services[0].effectivePrice").value(4200.0));
    }

    @Test
    @DisplayName("Time slots reflect active On-Duty therapist availability and block overlapping bookings until completed")
    void spaSlotsReflectFulfillerDutyAndPreventBookingConflicts() throws Exception {
        var spaDept = departmentRepository.findByHotelIdAndNameIgnoreCase(hotelA.getId(), "Spa").orElseThrow();
        userRepository.save(User.builder()
                .fullName("Rohan Mehta")
                .email("male.slot@grandadp.test")
                .password(passwordEncoder.encode("GmPass#2026"))
                .role(Role.FULFILLER)
                .employeeCode("EMP-SL2")
                .hotel(hotelA)
                .department(spaDept)
                .active(true)
                .gender("MALE")
                .dutyStatus("ON_DUTY")
                .build());
        userRepository.save(User.builder()
                .fullName("Priya Verma")
                .email("female2.slot@grandadp.test")
                .password(passwordEncoder.encode("GmPass#2026"))
                .role(Role.FULFILLER)
                .employeeCode("EMP-SL3")
                .hotel(hotelA)
                .department(spaDept)
                .active(true)
                .gender("FEMALE")
                .dutyStatus("ON_DUTY")
                .build());

        AuthPair rohan = signInStaff("male.slot@grandadp.test");
        AuthPair elena = signInStaff("spa.fulfiller@grandadp.test");
        AuthPair suiteGuest = signInGuestAuth(hotelA.getId(), "elena.rostova@example.com");
        AuthPair stdGuest = signInGuestAuth(hotelA.getId(), "std.guest@example.com");

        MvcResult catalogRes = mockMvc.perform(get("/api/guest-auth/spa-services").cookie(suiteGuest.authCookie()))
                .andExpect(status().isOk())
                .andReturn();
        String serviceId = objectMapper.readTree(catalogRes.getResponse().getContentAsString())
                .get("services").get(0).get("id").asText();

        // 1. Both 1 Female + 1 Male active ON_DUTY -> Tomorrow 08:30 AM - 10:00 AM (510..600) is available
        mockMvc.perform(get("/api/guest-auth/spa-slots")
                        .cookie(suiteGuest.authCookie())
                        .param("date", "tomorrow")
                        .param("durationMins", "90")
                        .param("femaleTherapists", "1")
                        .param("maleTherapists", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.activeFemaleTherapists").value(2))
                .andExpect(jsonPath("$.activeMaleTherapists").value(1))
                .andExpect(jsonPath("$.slots[0].startMins").value(510))
                .andExpect(jsonPath("$.slots[0].endMins").value(600))
                .andExpect(jsonPath("$.slots[0].available").value(true));

        // 2. When Rohan goes ON_BREAK, 1 Female + 1 Male slots become unavailable ("Male off-duty"),
        //    while Female-only slots remain available.
        mockMvc.perform(patch("/api/auth/duty-status")
                        .cookie(rohan.authCookie(), rohan.xsrfCookie())
                        .header("X-XSRF-TOKEN", rohan.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"dutyStatus\":\"ON_BREAK\"}"))
                .andExpect(status().isOk());

        mockMvc.perform(get("/api/guest-auth/spa-slots")
                        .cookie(suiteGuest.authCookie())
                        .param("date", "tomorrow")
                        .param("durationMins", "90")
                        .param("femaleTherapists", "1")
                        .param("maleTherapists", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.activeMaleTherapists").value(0))
                .andExpect(jsonPath("$.slots[0].available").value(false))
                .andExpect(jsonPath("$.slots[0].unavailableReason").value("Male off-duty"));

        mockMvc.perform(get("/api/guest-auth/spa-slots")
                        .cookie(suiteGuest.authCookie())
                        .param("date", "tomorrow")
                        .param("durationMins", "90")
                        .param("femaleTherapists", "1")
                        .param("maleTherapists", "0"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.slots[0].available").value(true));

        // 3. Rohan returns ON_DUTY; Guest 1 books 08:30 AM - 10:00 AM with 1 Female + 1 Male
        mockMvc.perform(patch("/api/auth/duty-status")
                        .cookie(rohan.authCookie(), rohan.xsrfCookie())
                        .header("X-XSRF-TOKEN", rohan.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"dutyStatus\":\"ON_DUTY\"}"))
                .andExpect(status().isOk());

        RoomServiceDtos.CreateSpaBookingRequest mixedBooking = new RoomServiceDtos.CreateSpaBookingRequest(
                UUID.randomUUID(),
                serviceId,
                "group",
                2,
                "Tomorrow at 08:30 AM – 10:00 AM",
                "mixed",
                true,
                "Couples ritual with 1 male and 1 female",
                1,
                1,
                "tomorrow",
                510,
                600);
        MvcResult firstRes = mockMvc.perform(post("/api/guest-auth/spa-bookings")
                        .cookie(suiteGuest.authCookie(), suiteGuest.xsrfCookie())
                        .header("X-XSRF-TOKEN", suiteGuest.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(mixedBooking)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("ASSIGNED"))
                .andReturn();
        var firstNode = objectMapper.readTree(firstRes.getResponse().getContentAsString());
        String firstBookingId = firstNode.get("id").asText();
        long firstVersion = firstNode.get("version").asLong();

        // 4. Immediately: Tomorrow 08:30 AM - 10:00 AM is blocked for (1F + 1M) because Male is busy,
        //    adjacent 10:20 AM - 11:50 AM (slots[1]) remains available,
        //    and Second Female (Priya) is still free at 08:30 AM for Female-only requests.
        mockMvc.perform(get("/api/guest-auth/spa-slots")
                        .cookie(stdGuest.authCookie())
                        .param("date", "tomorrow")
                        .param("durationMins", "90")
                        .param("femaleTherapists", "1")
                        .param("maleTherapists", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.slots[0].available").value(false))
                .andExpect(jsonPath("$.slots[0].unavailableReason").value("Male busy"))
                .andExpect(jsonPath("$.slots[1].startMins").value(620))
                .andExpect(jsonPath("$.slots[1].available").value(true));

        mockMvc.perform(get("/api/guest-auth/spa-slots")
                        .cookie(stdGuest.authCookie())
                        .param("date", "tomorrow")
                        .param("durationMins", "90")
                        .param("femaleTherapists", "1")
                        .param("maleTherapists", "0"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.slots[0].available").value(true));

        // 5. Conflicting booking attempt in the occupied slot must be rejected (no double booking)
        RoomServiceDtos.CreateSpaBookingRequest conflictBooking = new RoomServiceDtos.CreateSpaBookingRequest(
                UUID.randomUUID(),
                serviceId,
                "single",
                1,
                "Tomorrow at 08:30 AM – 10:00 AM",
                "male",
                true,
                "Trying same male therapist slot",
                0,
                1,
                "tomorrow",
                510,
                600);
        mockMvc.perform(post("/api/guest-auth/spa-bookings")
                        .cookie(stdGuest.authCookie(), stdGuest.xsrfCookie())
                        .header("X-XSRF-TOKEN", stdGuest.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(conflictBooking)))
                .andExpect(status().is4xxClientError());

        // 6. Supervisor approval of the completed work opens the booking slot again.
        AuthPair assignedStaff = firstNode.get("assignee").asText().contains("Rohan") ? rohan : elena;
        MvcResult startRes = mockMvc.perform(post("/api/hotels/grand-adp/room-service/" + firstBookingId + "/actions")
                        .cookie(assignedStaff.authCookie(), assignedStaff.xsrfCookie())
                        .header("X-XSRF-TOKEN", assignedStaff.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                new RoomServiceDtos.ActionRequest(RoomServiceDtos.Action.START, firstVersion, "Started", null))))
                .andExpect(status().isOk())
                .andReturn();
        long startedVersion = objectMapper.readTree(startRes.getResponse().getContentAsString()).get("version").asLong();

        String actionsPath = "/api/hotels/grand-adp/room-service/" + firstBookingId + "/actions";
        MvcResult inspection = mockMvc.perform(post(actionsPath)
                        .cookie(assignedStaff.authCookie(), assignedStaff.xsrfCookie())
                        .header("X-XSRF-TOKEN", assignedStaff.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                new RoomServiceDtos.ActionRequest(RoomServiceDtos.Action.SUBMIT_INSPECTION, startedVersion, "Treatment finished", null))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("AWAITING_INSPECTION"))
                .andReturn();
        long inspectionVersion = objectMapper.readTree(inspection.getResponse().getContentAsString()).get("version").asLong();
        AuthPair supervisor = signInStaff("spa.supervisor@grandadp.test");
        mockMvc.perform(post(actionsPath)
                        .cookie(supervisor.authCookie(), supervisor.xsrfCookie())
                        .header("X-XSRF-TOKEN", supervisor.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                new RoomServiceDtos.ActionRequest(RoomServiceDtos.Action.COMPLETE, inspectionVersion, "Approved", null))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("COMPLETED"));

        mockMvc.perform(get("/api/guest-auth/spa-slots")
                        .cookie(stdGuest.authCookie())
                        .param("date", "tomorrow")
                        .param("durationMins", "90")
                        .param("femaleTherapists", "1")
                        .param("maleTherapists", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.slots[0].available").value(true));
    }
}
