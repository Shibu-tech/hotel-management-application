package com.hotel.backend.integration;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.hotel.backend.dto.GuestLoginRequest;
import com.hotel.backend.dto.LoginRequest;
import com.hotel.backend.dto.UpsertStayRequest;
import com.hotel.backend.model.Department;
import com.hotel.backend.model.Hotel;
import com.hotel.backend.model.Role;
import com.hotel.backend.model.ServiceKey;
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

import static org.hamcrest.Matchers.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
class ServiceVisibilityIntegrationTest {

    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private HotelServicePermissionRepository hotelServicePermissionRepository;
    @Autowired private PlatformServiceRepository platformServiceRepository;
    @Autowired private RoleServiceMappingRepository roleServiceMappingRepository;
    @Autowired private LostFoundClaimRepository lostFoundClaimRepository;
    @Autowired private LostFoundItemRepository lostFoundItemRepository;
    @Autowired private GuestLostReportRepository guestLostReportRepository;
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

    private void cleanupAll() {
        hotelServicePermissionRepository.deleteAll();
        lostFoundClaimRepository.deleteAll();
        guestLostReportRepository.deleteAll();
        lostFoundItemRepository.deleteAll();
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
        platformServiceRepository.deleteAll();
        roleServiceMappingRepository.deleteAll();
    }

    @BeforeEach
    void setUp() {
        loginRateLimiter.clearAll();
        cleanupAll();

        userRepository.save(User.builder()
                .fullName("Platform Super Admin")
                .email("superadmin@platform.test")
                .password(passwordEncoder.encode("Pass#2026!"))
                .role(Role.ADMIN)
                .hotel(null)
                .active(true)
                .build());

        hotelA = hotelRepository.save(Hotel.builder().name("Alpha Resort").slug("hotel-alpha").active(true).build());
        hotelB = hotelRepository.save(Hotel.builder().name("Beta Suites").slug("hotel-beta").active(true).build());

        Department fnbA = departmentRepository.save(Department.builder().hotel(hotelA).name("Food & Beverages").active(true).build());
        Department maintA = departmentRepository.save(Department.builder().hotel(hotelA).name("Maintenance & Engineering").active(true).build());
        Department wellnessA = departmentRepository.save(Department.builder().hotel(hotelA).name("Spa & Wellness").active(true).build());

        userRepository.save(User.builder()
                .fullName("GM Alpha")
                .email("gm@alpha.test")
                .password(passwordEncoder.encode("Pass#2026!"))
                .role(Role.GENERAL_MANAGER)
                .hotel(hotelA)
                .active(true)
                .build());

        userRepository.save(User.builder()
                .fullName("FD Alpha")
                .email("fd@alpha.test")
                .password(passwordEncoder.encode("Pass#2026!"))
                .role(Role.FRONT_DESK)
                .hotel(hotelA)
                .active(true)
                .build());

        userRepository.save(User.builder()
                .fullName("FnB Supervisor Alpha")
                .email("sup.fnb@alpha.test")
                .password(passwordEncoder.encode("Pass#2026!"))
                .role(Role.SUPERVISOR)
                .department(fnbA)
                .hotel(hotelA)
                .active(true)
                .build());

        userRepository.save(User.builder()
                .fullName("Wellness Supervisor Alpha")
                .email("sup.spa@alpha.test")
                .password(passwordEncoder.encode("Pass#2026!"))
                .role(Role.SUPERVISOR)
                .department(wellnessA)
                .hotel(hotelA)
                .active(true)
                .build());

        userRepository.save(User.builder()
                .fullName("Maint Fulfiller Alpha")
                .email("ful.maint@alpha.test")
                .password(passwordEncoder.encode("Pass#2026!"))
                .role(Role.FULFILLER)
                .department(maintA)
                .hotel(hotelA)
                .active(true)
                .build());

        userRepository.save(User.builder()
                .fullName("GM Beta")
                .email("gm@beta.test")
                .password(passwordEncoder.encode("Pass#2026!"))
                .role(Role.GENERAL_MANAGER)
                .hotel(hotelB)
                .active(true)
                .build());

        userRepository.save(User.builder()
                .fullName("FD Beta")
                .email("fd@beta.test")
                .password(passwordEncoder.encode("Pass#2026!"))
                .role(Role.FRONT_DESK)
                .hotel(hotelB)
                .active(true)
                .build());
    }

    @AfterEach
    void tearDown() {
        cleanupAll();
    }

    private AuthPair signInStaff(String email) throws Exception {
        MvcResult res = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                LoginRequest.builder().email(email).password("Pass#2026!").build())))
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

    private void checkInGuest(AuthPair fd, String slug, String room, String name, String email) throws Exception {
        UpsertStayRequest req = new UpsertStayRequest();
        req.setRoomNumber(room);
        req.setGuestName(name);
        req.setGuestEmail(email);
        req.setCategory("in_house");
        req.setIdDocType("Passport");
        req.setIdDocNumber("P1234567");

        mockMvc.perform(post("/api/hotels/" + slug + "/stays")
                        .cookie(fd.authCookie(), fd.xsrfCookie())
                        .header("X-XSRF-TOKEN", fd.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(req)))
                .andExpect(status().isOk());
    }

    @Test
    @DisplayName("Super Admin Global Kill-Switch removes service from all GMs, Staff portals, Guest portals, and blocks API routes globally")
    void globalKillSwitchCascadesAcrossAllTenants() throws Exception {
        AuthPair admin = signInStaff("superadmin@platform.test");
        AuthPair gmA = signInStaff("gm@alpha.test");
        AuthPair fdA = signInStaff("fd@alpha.test");
        AuthPair gmB = signInStaff("gm@beta.test");

        checkInGuest(fdA, "hotel-alpha", "101", "Alice Alpha", "alice@alpha.test");
        AuthPair guestA = signInGuest(hotelA, "alice@alpha.test");

        // All 10 master services exist globally
        mockMvc.perform(get("/api/admin/services/global")
                        .cookie(admin.authCookie(), admin.xsrfCookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(ServiceKey.values().length)));

        // Non-admin cannot access Super Admin service endpoints
        mockMvc.perform(get("/api/admin/services/global")
                        .cookie(gmA.authCookie(), gmA.xsrfCookie()))
                .andExpect(status().isForbidden());

        // Super Admin globally kills LOST_AND_FOUND
        mockMvc.perform(patch("/api/admin/services/global/LOST_AND_FOUND")
                        .cookie(admin.authCookie(), admin.xsrfCookie())
                        .header("X-XSRF-TOKEN", admin.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"enabled\":false}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.globallyEnabled").value(false));

        // Disappears completely from EVERY GM's service list (9 remaining out of 10)
        mockMvc.perform(get("/api/hotels/hotel-alpha/services")
                        .cookie(gmA.authCookie(), gmA.xsrfCookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(9)))
                .andExpect(jsonPath("$[*].serviceKey", not(hasItem("LOST_AND_FOUND"))));

        mockMvc.perform(get("/api/hotels/hotel-beta/services")
                        .cookie(gmB.authCookie(), gmB.xsrfCookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(9)))
                .andExpect(jsonPath("$[*].serviceKey", not(hasItem("LOST_AND_FOUND"))));

        // GM cannot override a globally killed service
        mockMvc.perform(patch("/api/hotels/hotel-alpha/services/LOST_AND_FOUND")
                        .cookie(gmA.authCookie(), gmA.xsrfCookie())
                        .header("X-XSRF-TOKEN", gmA.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"enabled\":true}"))
                .andExpect(status().isForbidden());

        // Front Desk & Guest effective payloads hide LOST_AND_FOUND + its linked modules
        mockMvc.perform(get("/api/hotels/hotel-alpha/services/effective")
                        .cookie(fdA.authCookie(), fdA.xsrfCookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.services.LOST_AND_FOUND").value(false))
                .andExpect(jsonPath("$.hiddenModules", hasItem("fd_lost_found_tab")));

        mockMvc.perform(get("/api/guest-auth/services")
                        .cookie(guestA.authCookie(), guestA.xsrfCookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.services.LOST_AND_FOUND").value(false))
                .andExpect(jsonPath("$.hiddenModules", hasItem("guest_lost_found")));

        // Backend route guard enforces 403 on Lost & Found endpoints across Guest and Staff portals
        mockMvc.perform(get("/api/guest-lost-found")
                        .cookie(guestA.authCookie(), guestA.xsrfCookie()))
                .andExpect(status().isForbidden());

        mockMvc.perform(get("/api/hotels/hotel-alpha/lost-found")
                        .cookie(fdA.authCookie(), fdA.xsrfCookie()))
                .andExpect(status().isForbidden());

        mockMvc.perform(get("/api/hotels/hotel-beta/lost-found")
                        .cookie(gmB.authCookie(), gmB.xsrfCookie()))
                .andExpect(status().isForbidden());

        // Re-enable globally -> restored everywhere
        mockMvc.perform(patch("/api/admin/services/global/LOST_AND_FOUND")
                        .cookie(admin.authCookie(), admin.xsrfCookie())
                        .header("X-XSRF-TOKEN", admin.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"enabled\":true}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.globallyEnabled").value(true));

        mockMvc.perform(get("/api/guest-lost-found")
                        .cookie(guestA.authCookie(), guestA.xsrfCookie()))
                .andExpect(status().isOk());
    }

    @Test
    @DisplayName("Super Admin per-hotel service assignment isolates GM visibility and Staff permissions per property")
    void perHotelAssignmentControlsGmVisibility() throws Exception {
        AuthPair admin = signInStaff("superadmin@platform.test");
        AuthPair gmA = signInStaff("gm@alpha.test");
        AuthPair supSpaA = signInStaff("sup.spa@alpha.test");
        AuthPair gmB = signInStaff("gm@beta.test");

        // Super Admin unassigns SPA from Hotel A only
        mockMvc.perform(patch("/api/admin/services/hotels/" + hotelA.getId() + "/SPA")
                        .cookie(admin.authCookie(), admin.xsrfCookie())
                        .header("X-XSRF-TOKEN", admin.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"allowed\":false}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.superAdminAllowed").value(false))
                .andExpect(jsonPath("$.effectiveEnabled").value(false));

        // Hotel A GM no longer sees SPA; Hotel B GM STILL sees SPA
        mockMvc.perform(get("/api/hotels/hotel-alpha/services")
                        .cookie(gmA.authCookie(), gmA.xsrfCookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[*].serviceKey", not(hasItem("SPA"))));

        mockMvc.perform(get("/api/hotels/hotel-beta/services")
                        .cookie(gmB.authCookie(), gmB.xsrfCookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[*].serviceKey", hasItem("SPA")));

        // Hotel A GM gets 403 trying to toggle an unassigned service
        mockMvc.perform(patch("/api/hotels/hotel-alpha/services/SPA")
                        .cookie(gmA.authCookie(), gmA.xsrfCookie())
                        .header("X-XSRF-TOKEN", gmA.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"enabled\":true}"))
                .andExpect(status().isForbidden());

        // Wellness Supervisor in Hotel A has sup_wellness_queue hidden
        mockMvc.perform(get("/api/hotels/hotel-alpha/services/effective")
                        .cookie(supSpaA.authCookie(), supSpaA.xsrfCookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.services.SPA").value(false))
                .andExpect(jsonPath("$.hiddenModules", hasItem("sup_wellness_queue")));
    }

    @Test
    @DisplayName("GM service toggles cascade strictly within their hotel across Guest, Front Desk, Supervisor, and Fulfiller portals")
    void gmHotelScopedTogglesCascadeAndIsolateTenants() throws Exception {
        AuthPair gmA = signInStaff("gm@alpha.test");
        AuthPair fdA = signInStaff("fd@alpha.test");
        AuthPair supFnbA = signInStaff("sup.fnb@alpha.test");
        AuthPair fulMaintA = signInStaff("ful.maint@alpha.test");
        AuthPair fdB = signInStaff("fd@beta.test");

        checkInGuest(fdA, "hotel-alpha", "101", "Alice Alpha", "alice@alpha.test");
        AuthPair guestA = signInGuest(hotelA, "alice@alpha.test");

        // Non-GM staff cannot toggle services
        mockMvc.perform(patch("/api/hotels/hotel-alpha/services/DINING")
                        .cookie(fdA.authCookie(), fdA.xsrfCookie())
                        .header("X-XSRF-TOKEN", fdA.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"enabled\":false}"))
                .andExpect(status().isForbidden());

        // GM Alpha cannot toggle or view Hotel Beta services
        mockMvc.perform(get("/api/hotels/hotel-beta/services")
                        .cookie(gmA.authCookie(), gmA.xsrfCookie()))
                .andExpect(status().isForbidden());

        // GM Alpha disables DINING, MAINTENANCE, DND, REMINDER, FRONT_DESK_REQUEST, ROOM_CELEBRATION
        for (String svc : new String[]{
                "DINING", "MAINTENANCE", "DND", "REMINDER",
                "FRONT_DESK_REQUEST", "ROOM_SERVICE"
        }) {
            mockMvc.perform(patch("/api/hotels/hotel-alpha/services/" + svc)
                            .cookie(gmA.authCookie(), gmA.xsrfCookie())
                            .header("X-XSRF-TOKEN", gmA.xsrfCookie().getValue())
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{\"enabled\":false}"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.gmEnabled").value(false))
                    .andExpect(jsonPath("$.effectiveEnabled").value(false));
        }

        // Verify F&B Supervisor & Maintenance Fulfiller effective module cascades in Hotel A
        mockMvc.perform(get("/api/hotels/hotel-alpha/services/effective")
                        .cookie(supFnbA.authCookie(), supFnbA.xsrfCookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.services.DINING").value(false))
                .andExpect(jsonPath("$.hiddenModules", hasItems("sup_fnb_orders")));

        mockMvc.perform(get("/api/hotels/hotel-alpha/services/effective")
                        .cookie(fulMaintA.authCookie(), fulMaintA.xsrfCookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.services.MAINTENANCE").value(false))
                .andExpect(jsonPath("$.hiddenModules", hasItem("ful_maint_tasks")));

        // Verify Guest A & Staff A backend routes return 403 Forbidden for disabled modules
        mockMvc.perform(get("/api/guest-auth/orders")
                        .cookie(guestA.authCookie(), guestA.xsrfCookie()))
                .andExpect(status().isForbidden());

        mockMvc.perform(get("/api/hotels/hotel-alpha/dishes"))
                .andExpect(status().isForbidden());

        mockMvc.perform(get("/api/hotels/hotel-alpha/orders")
                        .cookie(fdA.authCookie(), fdA.xsrfCookie()))
                .andExpect(status().isForbidden());

        // Front Desk folio room lookup by ?roomNumber= remains allowed even when live Dining is disabled
        mockMvc.perform(get("/api/hotels/hotel-alpha/orders?roomNumber=101")
                        .cookie(fdA.authCookie(), fdA.xsrfCookie()))
                .andExpect(status().isOk());

        mockMvc.perform(get("/api/hotels/hotel-alpha/maintenance-issues")
                        .cookie(fulMaintA.authCookie(), fulMaintA.xsrfCookie()))
                .andExpect(status().isForbidden());

        mockMvc.perform(get("/api/guest-auth/maintenance-issues")
                        .cookie(guestA.authCookie(), guestA.xsrfCookie()))
                .andExpect(status().isForbidden());

        mockMvc.perform(get("/api/hotels/hotel-alpha/front-desk-requests")
                        .cookie(fdA.authCookie(), fdA.xsrfCookie()))
                .andExpect(status().isForbidden());

        mockMvc.perform(get("/api/guest-reminders")
                        .cookie(guestA.authCookie(), guestA.xsrfCookie()))
                .andExpect(status().isForbidden());

        mockMvc.perform(get("/api/hotels/hotel-alpha/rooms/101/dnd")
                        .cookie(fdA.authCookie(), fdA.xsrfCookie()))
                .andExpect(status().isForbidden());

        // Activating DND on room status returns 403 via HotelRoomService + ServiceVisibilityService
        MvcResult statusRes = mockMvc.perform(patch("/api/hotels/hotel-alpha/rooms/101/status")
                        .cookie(fdA.authCookie(), fdA.xsrfCookie())
                        .header("X-XSRF-TOKEN", fdA.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"dnd\":true}"))
                .andExpect(status().isForbidden())
                .andReturn();
        JsonNode errJson = objectMapper.readTree(statusRes.getResponse().getContentAsString());
        org.junit.jupiter.api.Assertions.assertTrue(
                errJson.get("message").asText().contains("Do Not Disturb"),
                "Expected DND disabled message, got: " + errJson);

        mockMvc.perform(get("/api/guest-auth/room-service")
                        .cookie(guestA.authCookie(), guestA.xsrfCookie()))
                .andExpect(status().isForbidden());

        // Express Checkout & Folio remain always active for guests even when services are toggled off
        mockMvc.perform(post("/api/guest-auth/checkout")
                        .cookie(guestA.authCookie(), guestA.xsrfCookie())
                        .header("X-XSRF-TOKEN", guestA.xsrfCookie().getValue()))
                .andExpect(status().isOk());

        // Verify strict Hotel B isolation: Hotel B still works cleanly!
        mockMvc.perform(get("/api/hotels/hotel-beta/services/effective")
                        .cookie(fdB.authCookie(), fdB.xsrfCookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.services.DINING").value(true))
                .andExpect(jsonPath("$.services.MAINTENANCE").value(true))
                .andExpect(jsonPath("$.services.DND").value(true));

        mockMvc.perform(get("/api/hotels/hotel-beta/dishes"))
                .andExpect(status().isOk());

        mockMvc.perform(get("/api/hotels/hotel-beta/front-desk-requests")
                        .cookie(fdB.authCookie(), fdB.xsrfCookie()))
                .andExpect(status().isOk());
    }

    @Test
    @DisplayName("Concurrent GM /services and /services/effective calls never fail with 409 Conflict during catalog seeding")
    void concurrentServiceRequestsSeedSafelyWithout409() throws Exception {
        hotelServicePermissionRepository.deleteAll();
        roleServiceMappingRepository.deleteAll();
        platformServiceRepository.deleteAll();

        AuthPair gmA = signInStaff("gm@alpha.test");
        AuthPair fdA = signInStaff("fd@alpha.test");

        int threads = 8;
        java.util.concurrent.ExecutorService pool = java.util.concurrent.Executors.newFixedThreadPool(threads);
        java.util.concurrent.CountDownLatch startGate = new java.util.concurrent.CountDownLatch(1);
        java.util.List<java.util.concurrent.Future<Integer>> futures = new java.util.ArrayList<>();

        for (int i = 0; i < threads; i++) {
            final boolean isGmServices = (i % 2 == 0);
            futures.add(pool.submit(() -> {
                startGate.await();
                if (isGmServices) {
                    return mockMvc.perform(get("/api/hotels/hotel-alpha/services")
                                    .cookie(gmA.authCookie(), gmA.xsrfCookie()))
                            .andReturn().getResponse().getStatus();
                } else {
                    return mockMvc.perform(get("/api/hotels/hotel-alpha/services/effective")
                                    .cookie(fdA.authCookie(), fdA.xsrfCookie()))
                            .andReturn().getResponse().getStatus();
                }
            }));
        }

        startGate.countDown();
        for (var f : futures) {
            org.junit.jupiter.api.Assertions.assertEquals(200, f.get().intValue(),
                    "Concurrent /services calls must all return 200 without 409 constraint errors");
        }
        pool.shutdown();
    }
}
