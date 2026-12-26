package com.hotel.backend.integration;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.hotel.backend.model.Department;
import com.hotel.backend.model.Hotel;
import com.hotel.backend.model.Role;
import com.hotel.backend.model.Room;
import com.hotel.backend.model.User;
import com.hotel.backend.repository.DepartmentRepository;
import com.hotel.backend.repository.FrontDeskNotificationRepository;
import com.hotel.backend.repository.HotelRepository;
import com.hotel.backend.repository.RoomRepository;
import com.hotel.backend.repository.RoomServiceRequestRepository;
import com.hotel.backend.repository.UserRepository;
import com.hotel.backend.security.LoginRateLimiter;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.test.context.jdbc.Sql;

import java.util.Map;
import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@Sql(scripts = {"/db/migration/V11__room_service_catalog.sql", "/db/migration/V21__service_categories.sql", "/db/migration/V19__room_service_quantity.sql"}, executionPhase = Sql.ExecutionPhase.BEFORE_TEST_CLASS)
class RoomServiceWorkflowIntegrationTest {
    private static final String STAFF_PATH = "/api/hotels/room-service-test/room-service";
    private static final String GUEST_PATH = "/api/guest-auth/room-service";
    private static final String PASSWORD = "RoomWorkflowTest#1";

    @Autowired org.springframework.jdbc.core.JdbcTemplate jdbc;
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired RoomServiceRequestRepository requests;
    @Autowired FrontDeskNotificationRepository frontDeskNotifications;
    @Autowired HotelRepository hotels;
    @Autowired RoomRepository rooms;
    @Autowired DepartmentRepository departments;
    @Autowired UserRepository users;
    @Autowired PasswordEncoder passwords;
    @Autowired LoginRateLimiter limiter;
    @Autowired TransactionTemplate transactions;

    private Sessions guest;
    private Sessions manager;
    private UUID serviceId;
    private static final String CATALOG = STAFF_PATH + "/catalog";
    private Sessions fulfiller;
    private Sessions otherFulfiller;
    private Sessions supervisor;
    private Sessions frontDesk;
    private Hotel hotel;
    private Hotel otherHotel;

    @BeforeEach
    void provisionStayAndRoles() throws Exception {
        limiter.clearAll();
        hotel = hotels.save(Hotel.builder().name("Room Service Test").slug("room-service-test").active(true).build());
        otherHotel = hotels.save(Hotel.builder().name("Other Hotel").slug("room-service-other").active(true).build());
        Department housekeeping = departments.save(Department.builder().hotel(hotel).name("Housekeeping").build());
        Department dining = departments.save(Department.builder().hotel(hotel).name("Dining").build());
        createRoom("101", "guest@example.test");
        createRoom("102", "other-guest@example.test");
        guest = guestLogin("guest@example.test", "101");
        fulfiller = staff("Fulfiller", Role.FULFILLER, housekeeping, hotel);
        otherFulfiller = staff("Other Fulfiller", Role.FULFILLER, housekeeping, hotel);
        supervisor = staff("Supervisor", Role.SUPERVISOR, housekeeping, hotel);
        frontDesk = staff("Front Desk", Role.FRONT_DESK, null, hotel);
        staff("Dining", Role.FULFILLER, dining, hotel);
        staff("Other Hotel", Role.FRONT_DESK, null, otherHotel);
        manager = staff("Manager", Role.GENERAL_MANAGER, null, hotel);
        staff("Other Manager", Role.GENERAL_MANAGER, null, otherHotel);
        serviceId = createService("FREE", 0, 0, "STAY");
    }

    @AfterEach
    void removeFixtures() {
        transactions.executeWithoutResult(ignored -> {
            if (hotel != null) remove(hotel.getId());
            if (otherHotel != null) remove(otherHotel.getId());
        });
    }

    @Test
    void persistsEveryTransitionAcrossGuestStaffAndSupervisorSessions() throws Exception {
        UUID id = UUID.randomUUID();
        JsonNode queued = submit(id);
        assertEveryView("QUEUED", 1);
        assertEquals(id.toString(), submit(id).get("id").asText());
        assertEquals(1, requests.findByHotelIdOrderByCreatedAtDesc(hotel.getId()).size());

        mvc.perform(get(STAFF_PATH).cookie(staffLogin("Dining").session()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(0));
        mvc.perform(get(STAFF_PATH).cookie(staffLogin("Other Hotel").session())).andExpect(status().isForbidden());
        mvc.perform(get(GUEST_PATH).cookie(guestLogin("other-guest@example.test", "102").session()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(0));
        mvc.perform(get(GUEST_PATH)).andExpect(status().isUnauthorized());

        JsonNode assigned = action(STAFF_PATH, fulfiller, queued, "CLAIM", "", "ASSIGNED");
        assertEveryView("ASSIGNED", 2);
        mvc.perform(change(STAFF_PATH, otherFulfiller, queued, "CLAIM", ""))
                .andExpect(status().isConflict());
        mvc.perform(change(STAFF_PATH, otherFulfiller, assigned, "START", ""))
                .andExpect(status().isForbidden());

        JsonNode started = action(STAFF_PATH, fulfiller, assigned, "START", "", "IN_PROGRESS");
        assertEveryView("IN_PROGRESS", 3);
        mvc.perform(change(STAFF_PATH, fulfiller, started, "ESCALATE", " "))
                .andExpect(status().isBadRequest());
        JsonNode escalated = action(STAFF_PATH, fulfiller, started, "ESCALATE", "Supplies unavailable", "ESCALATED");
        assertEveryView("ESCALATED", 4);
        mvc.perform(get(STAFF_PATH).cookie(supervisor.session()))
                .andExpect(jsonPath("$[0].history[3].note").value("Supplies unavailable"));
        mvc.perform(get(GUEST_PATH).cookie(guest.session()))
                .andExpect(jsonPath("$[0].history[3].note").isEmpty());

        JsonNode review = action(STAFF_PATH, supervisor, escalated, "ACKNOWLEDGE", "", "UNDER_REVIEW");
        assertEveryView("UNDER_REVIEW", 5);
        JsonNode returned = action(STAFF_PATH, supervisor, review, "REQUEUE", "Supplies are ready", "QUEUED");
        assertEveryView("QUEUED", 6);
        JsonNode reassigned = action(STAFF_PATH, otherFulfiller, returned, "CLAIM", "", "ASSIGNED");
        JsonNode restarted = action(STAFF_PATH, otherFulfiller, reassigned, "START", "", "IN_PROGRESS");
        mvc.perform(change(STAFF_PATH, otherFulfiller, restarted, "COMPLETE", ""))
                .andExpect(status().isForbidden());
        JsonNode inspection = action(STAFF_PATH, otherFulfiller, restarted, "SUBMIT_INSPECTION", "", "AWAITING_INSPECTION");
        assertEveryView("AWAITING_INSPECTION", 9);
        mvc.perform(change(STAFF_PATH, otherFulfiller, inspection, "COMPLETE", ""))
                .andExpect(status().isForbidden());
        JsonNode rework = action(STAFF_PATH, supervisor, inspection, "RETURN_FOR_REWORK", "Bring fresh towels", "IN_PROGRESS");
        JsonNode resubmitted = action(STAFF_PATH, otherFulfiller, rework, "SUBMIT_INSPECTION", "", "AWAITING_INSPECTION");
        action(STAFF_PATH, supervisor, resubmitted, "COMPLETE", "", "COMPLETED");
        assertEveryView("COMPLETED", 12);
    }

    @Test
    void guestCancellationAndCheckoutLeaveNoWorkForTheNextOccupant() throws Exception {
        JsonNode one = submit(UUID.randomUUID());
        action(GUEST_PATH, guest, one, "CANCEL", "", "CANCELLED");
        assertEveryView("CANCELLED", 2);

        JsonNode two = submit(UUID.randomUUID());
        JsonNode assigned = action(STAFF_PATH, fulfiller, two, "CLAIM", "", "ASSIGNED");
        JsonNode blocked = action(STAFF_PATH, fulfiller, assigned, "ESCALATE", "Access issue", "ESCALATED");
        JsonNode review = action(STAFF_PATH, supervisor, blocked, "ACKNOWLEDGE", "", "UNDER_REVIEW");
        action(STAFF_PATH, supervisor, review, "RESOLVE", "Service provided at the desk", "COMPLETED");

        submit(UUID.randomUUID());
        mvc.perform(authenticated(post("/api/hotels/room-service-test/stays/101/check-out"), frontDesk))
                .andExpect(status().isOk());
        mvc.perform(get(GUEST_PATH).cookie(guest.session())).andExpect(status().isUnauthorized());
        mvc.perform(get(STAFF_PATH).cookie(frontDesk.session()))
                .andExpect(jsonPath("$[0].title").value("Check-Out Deep Cleaning"))
                .andExpect(jsonPath("$[0].status").value("QUEUED"))
                .andExpect(jsonPath("$[1].title").value("Extra towels"))
                .andExpect(jsonPath("$[1].status").value("CANCELLED"));
    }

    @Test
    void guestCleaningRequestMarksRoomGuestRequestCleaningAndResetsOnComplete() throws Exception {
        JsonNode cleaning = body(mvc.perform(order(UUID.randomUUID(), createCleaningService(), 0))
                .andExpect(status().isCreated()).andReturn());

        Room duringClean = rooms.findByHotelAndRoomNumber(hotel, "101").orElseThrow();
        assertEquals("guest_request", duringClean.getCleaningCategory());
        assertEquals("cleaning", duringClean.getReadiness());
        assertEquals("OCCUPIED", duringClean.getBadgeStatus());

        JsonNode assigned = action(STAFF_PATH, fulfiller, cleaning, "CLAIM", "", "ASSIGNED");
        JsonNode started = action(STAFF_PATH, fulfiller, assigned, "START", "", "IN_PROGRESS");
        JsonNode inspection = action(STAFF_PATH, fulfiller, started, "SUBMIT_INSPECTION", "", "AWAITING_INSPECTION");
        action(STAFF_PATH, supervisor, inspection, "COMPLETE", "", "COMPLETED");

        Room afterClean = rooms.findByHotelAndRoomNumber(hotel, "101").orElseThrow();
        assertEquals("ready", afterClean.getReadiness());
        assertEquals("OCCUPIED", afterClean.getBadgeStatus());
        assertEquals(null, afterClean.getCleaningCategory());

        // Another cleaning request followed by Front Desk checkout must clear guest_request and switch to checkout
        mvc.perform(order(UUID.randomUUID(), createCleaningService(), 0))
                .andExpect(status().isCreated());
        assertEquals("guest_request", rooms.findByHotelAndRoomNumber(hotel, "101").orElseThrow().getCleaningCategory());

        mvc.perform(authenticated(post("/api/hotels/room-service-test/stays/101/check-out"), frontDesk))
                .andExpect(status().isOk());
        Room checkedOut = rooms.findByHotelAndRoomNumber(hotel, "101").orElseThrow();
        assertEquals(false, checkedOut.isOccupied());
        assertEquals("checkout", checkedOut.getCleaningCategory());

        // Check-Out Deep Cleaning task is queued unassigned (no auto-assign); claiming, starting, and completing marks room 101 READY
        JsonNode deepClean = body(mvc.perform(get(STAFF_PATH).cookie(frontDesk.session()))
                        .andExpect(status().isOk())
                        .andReturn())
                .get(0);
        assertEquals("Check-Out Deep Cleaning", deepClean.get("title").asText());
        assertEquals("QUEUED", deepClean.get("status").asText());
        JsonNode deepCleanClaimed = action(STAFF_PATH, fulfiller, deepClean, "CLAIM", "", "ASSIGNED");
        JsonNode deepCleanStarted = action(STAFF_PATH, fulfiller, deepCleanClaimed, "START", "", "IN_PROGRESS");
        JsonNode deepCleanInspection = action(STAFF_PATH, fulfiller, deepCleanStarted, "SUBMIT_INSPECTION", "", "AWAITING_INSPECTION");
        action(STAFF_PATH, supervisor, deepCleanInspection, "COMPLETE", "", "COMPLETED");

        Room readyAfterDeepClean = rooms.findByHotelAndRoomNumber(hotel, "101").orElseThrow();
        assertEquals("ready", readyAfterDeepClean.getReadiness());
        assertEquals("READY", readyAfterDeepClean.getBadgeStatus());
        assertEquals(null, readyAfterDeepClean.getCleaningCategory());
    }

    private void assertEveryView(String status, int eventCount) throws Exception {
        for (Sessions staff : new Sessions[]{fulfiller, supervisor, frontDesk}) {
            mvc.perform(get(STAFF_PATH).cookie(staff.session()))
                    .andExpect(jsonPath("$[0].status").value(status))
                    .andExpect(jsonPath("$[0].history.length()").value(eventCount));
        }
        mvc.perform(get(GUEST_PATH).cookie(guest.session()))
                .andExpect(jsonPath("$[0].status").value(status))
                .andExpect(jsonPath("$[0].history.length()").value(eventCount));
    }

    @Test
    void catalogueQuotesAndPostsOnlyServerPricedChargesForTheCurrentStay() throws Exception {
        Room room = rooms.findByHotelAndRoomNumber(hotel, "101").orElseThrow();
        room.setFolioBalance("₹2,000.00");
        rooms.save(room);
        UUID item = createService("QUOTA", 1250, 1, "DAY");
        mvc.perform(get(CATALOG).cookie(staffLogin("Other Manager").session())).andExpect(status().isForbidden());
        mvc.perform(get(CATALOG).cookie(frontDesk.session())).andExpect(status().isForbidden());
        mvc.perform(get(GUEST_PATH + "/catalog").cookie(guest.session()))
                .andExpect(jsonPath("$[?(@.item.id == '" + item + "')].freeRemaining").value(org.hamcrest.Matchers.contains(1)));
        var first = UUID.randomUUID();
        mvc.perform(order(first, item, 0)).andExpect(status().isCreated()).andExpect(jsonPath("$.chargeMinor").value(0));
        mvc.perform(order(UUID.randomUUID(), item, 0)).andExpect(status().isConflict());
        var second = UUID.randomUUID();
        JsonNode paid = body(mvc.perform(order(second, item, 1250)).andExpect(status().isCreated())
                .andExpect(jsonPath("$.chargeMinor").value(1250)).andReturn());
        mvc.perform(order(second, item, 0)).andExpect(status().isCreated()).andExpect(jsonPath("$.chargeMinor").value(1250));
        mvc.perform(get(GUEST_PATH + "/folio").cookie(guest.session()))
                .andExpect(jsonPath("$.length()").value(1)).andExpect(jsonPath("$[0].amountMinor").value(1250));
        mvc.perform(get(GUEST_PATH + "/folio").cookie(guestLogin("other-guest@example.test", "102").session()))
                .andExpect(jsonPath("$.length()").value(0));
        String staffFolio = "/api/hotels/room-service-test/rooms/101/room-service-folio";
        mvc.perform(get(staffFolio).cookie(frontDesk.session()))
                .andExpect(jsonPath("$[0].amountMinor").value(1250));
        mvc.perform(get(staffFolio).cookie(staffLogin("Other Manager").session())).andExpect(status().isForbidden());
        mvc.perform(get(staffFolio).cookie(fulfiller.session())).andExpect(status().isForbidden());
        mvc.perform(get("/api/guest-auth/session").cookie(guest.session()))
                .andExpect(jsonPath("$.folioBalance").value("₹2012.50"));
        action(GUEST_PATH, guest, paid, "CANCEL", "", "CANCELLED");
        assertEquals("₹2000.00", rooms.findByHotelAndRoomNumber(hotel, "101").orElseThrow().getFolioBalance());
        mvc.perform(get(GUEST_PATH + "/folio").cookie(guest.session())).andExpect(jsonPath("$.length()").value(0));
    }

    @Test
    void paidFromFirstRequestAndCatalogueVisibilityAreEnforcedByTheApi() throws Exception {
        UUID item = createService("PAID", 875, 0, "STAY");
        mvc.perform(order(UUID.randomUUID(), item, 0)).andExpect(status().isConflict());
        mvc.perform(order(UUID.randomUUID(), item, 875)).andExpect(status().isCreated())
                .andExpect(jsonPath("$.chargeMinor").value(875));
        mvc.perform(authenticated(put(CATALOG + "/" + item), manager).contentType(MediaType.APPLICATION_JSON)
                        .content(serviceSettings("FREE", 0, 0, "STAY", false)))
                .andExpect(status().isOk());
        mvc.perform(order(UUID.randomUUID(), item, 0)).andExpect(status().isNotFound());
        mvc.perform(authenticated(delete(CATALOG + "/" + item), staffLogin("Other Manager")))
                .andExpect(status().isForbidden());
        mvc.perform(authenticated(delete(CATALOG + "/" + item), manager)).andExpect(status().isNoContent());
        mvc.perform(get(CATALOG).cookie(manager.session())).andExpect(jsonPath("$.length()").value(1));
        mvc.perform(get(GUEST_PATH + "/folio").cookie(guest.session()))
                .andExpect(jsonPath("$[0].amountMinor").value(875));
    }

    @Test
    void stayAllowanceCountsUsesAcrossDaysAndDailyAllowanceResets() throws Exception {
        UUID daily = createService("QUOTA", 750, 1, "DAY");
        UUID stay = createService("QUOTA", 1250, 2, "STAY");
        for (UUID service : List.of(daily, stay)) {
            mvc.perform(order(UUID.randomUUID(), service, 0)).andExpect(status().isCreated());
        }
        jdbc.update("UPDATE room_service_requests SET usage_day = DATE '2020-01-01' WHERE hotel_id = ?", hotel.getId());
        mvc.perform(order(UUID.randomUUID(), daily, 0)).andExpect(status().isCreated());
        mvc.perform(order(UUID.randomUUID(), stay, 0)).andExpect(status().isCreated());
        mvc.perform(order(UUID.randomUUID(), stay, 0)).andExpect(status().isConflict());
        mvc.perform(order(UUID.randomUUID(), stay, 1250)).andExpect(status().isCreated());
    }

    private byte[] serviceSettings(String mode, int price, int quota, String cycle, boolean active) throws Exception {
        return json.writeValueAsBytes(Map.of("category", "SERVICE", "name", "Extra towels",
                "description", "Please bring two towels", "specs", "", "photos", List.of(), "mode", mode,
                "priceMinor", price, "freeUses", quota, "cycle", cycle, "active", active));
    }

    private UUID createCleaningService() throws Exception {
        var settings = (com.fasterxml.jackson.databind.node.ObjectNode) json.readTree(serviceSettings("FREE", 0, 0, "STAY", true));
        settings.put("category", "CLEANING");
        String response = mvc.perform(authenticated(post(CATALOG), manager).contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsBytes(settings))).andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        return UUID.fromString(json.readTree(response).asText());
    }

    private UUID createService(String mode, int price, int quota, String cycle) throws Exception {
        String response = mvc.perform(authenticated(post(CATALOG), manager).contentType(MediaType.APPLICATION_JSON)
                .content(serviceSettings(mode, price, quota, cycle, true)))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        return UUID.fromString(json.readTree(response).asText());
    }

    @Test
    void roomServiceRoutesSeparatelyAndProtectsStaffNotes() throws Exception {
        var department = departments.save(Department.builder().hotel(hotel).name("Room Service").build());
        var agent = staff("Room Agent", Role.FULFILLER, department, hotel);
        var dispatcher = staff("Room Supervisor", Role.SUPERVISOR, department, hotel);
        JsonNode queued = submit(UUID.randomUUID());
        mvc.perform(get(STAFF_PATH).cookie(supervisor.session())).andExpect(jsonPath("$.length()").value(0));
        mvc.perform(get(STAFF_PATH).cookie(dispatcher.session())).andExpect(jsonPath("$[0].guestName").value("Test Guest"));
        JsonNode assigned = action(STAFF_PATH, agent, queued, "CLAIM", "", "ASSIGNED");
        JsonNode working = action(STAFF_PATH, agent, assigned, "START", "", "IN_PROGRESS");
        String photo = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a1J0AAAAASUVORK5CYII=";
        String actionPath = STAFF_PATH + "/" + working.path("id").asText() + "/actions";
        var inspection = new com.hotel.backend.dto.RoomServiceDtos.ActionRequest(
                com.hotel.backend.dto.RoomServiceDtos.Action.SUBMIT_INSPECTION, working.path("version").asLong(),
                "Staff only", null, List.of("data:image/svg+xml;base64,PHN2Zz4="));
        mvc.perform(authenticated(post(actionPath), agent).contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsBytes(inspection))).andExpect(status().isBadRequest());
        var validInspection = new com.hotel.backend.dto.RoomServiceDtos.ActionRequest(
                inspection.action(), inspection.version(), inspection.note(), null, List.of(photo));
        JsonNode pending = body(mvc.perform(authenticated(post(actionPath), agent).contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsBytes(validInspection))).andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("AWAITING_INSPECTION")).andReturn());
        String photoPath = STAFF_PATH + "/" + pending.path("id").asText() + "/inspection-photos/3/0";
        mvc.perform(get(photoPath).cookie(dispatcher.session())).andExpect(status().isOk())
                .andExpect(content().contentType(MediaType.IMAGE_PNG))
                .andExpect(content().bytes(java.util.Base64.getDecoder().decode(photo.substring(photo.indexOf(',') + 1))));
        mvc.perform(get(photoPath).cookie(agent.session())).andExpect(status().isForbidden());
        mvc.perform(get(photoPath).cookie(supervisor.session())).andExpect(status().isNotFound());
        mvc.perform(get(photoPath).cookie(guest.session())).andExpect(status().isUnauthorized());
        action(STAFF_PATH, dispatcher, pending, "COMPLETE", "", "COMPLETED");
        mvc.perform(get(GUEST_PATH).cookie(guest.session())).andExpect(jsonPath("$[0].assignee").value("Room Agent"))
                .andExpect(jsonPath("$[0].history[3].note").isEmpty());
        mvc.perform(get(STAFF_PATH).cookie(manager.session())).andExpect(jsonPath("$.length()").value(0));
        mvc.perform(get(STAFF_PATH).cookie(dispatcher.session()))
                .andExpect(jsonPath("$[0].history[3].note").value("Staff only"))
                .andExpect(jsonPath("$[0].history[3].inspectionPhotoCount").value(1));
        mvc.perform(get(GUEST_PATH).cookie(guest.session()))
                .andExpect(jsonPath("$[0].history[3].inspectionPhotoCount").value(0));
    }

    @Test
    void categoriesAndScheduleAreScopedAndValidated() throws Exception {
        String path = STAFF_PATH + "/categories";
        String category = json.writeValueAsString(Map.of("name", "Laundry", "kind", "CLEANING"));
        String code = body(mvc.perform(authenticated(post(path), manager).contentType(MediaType.APPLICATION_JSON)
                .content(category)).andExpect(status().isCreated()).andReturn()).path("code").asText();
        mvc.perform(authenticated(post(path), manager).contentType(MediaType.APPLICATION_JSON)
                .content(category.replace("Laundry", " laundry "))).andExpect(status().isBadRequest());
        mvc.perform(authenticated(post(path), manager).contentType(MediaType.APPLICATION_JSON)
                .content(category.replace("Laundry", " "))).andExpect(status().isBadRequest());
        mvc.perform(authenticated(post(path), supervisor).contentType(MediaType.APPLICATION_JSON)
                .content(category)).andExpect(status().isForbidden());
        mvc.perform(authenticated(put(path + "/" + code), manager).contentType(MediaType.APPLICATION_JSON)
                .content(category.replace("Laundry", "Linen"))).andExpect(status().isOk());
        var item = (com.fasterxml.jackson.databind.node.ObjectNode) json.readTree(serviceSettings("FREE", 0, 0, "STAY", false));
        item.remove("specs");
        item.put("category", code);
        mvc.perform(authenticated(post(CATALOG), supervisor).contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsBytes(item))).andExpect(status().isCreated());
        mvc.perform(get(GUEST_PATH + "/catalog").cookie(guest.session()))
                .andExpect(jsonPath("$[?(@.category.name == 'Linen')]").isNotEmpty());
        mvc.perform(authenticated(delete(path + "/" + code), manager)).andExpect(status().isBadRequest());
        for (String time : List.of("invalid", "2000-01-01T00:00:00Z", "2099-01-01T00:00:00Z")) {
            mvc.perform(order(UUID.randomUUID(), serviceId, 0, time)).andExpect(status().isBadRequest());
        }
        mvc.perform(order(UUID.randomUUID(), serviceId, 0, java.time.Instant.now().plusSeconds(600).toString()))
                .andExpect(status().isCreated()).andExpect(jsonPath("$.status").value("QUEUED"));
    }

    @Test
    void quantityIsValidatedAndVisibleToDepartmentStaffButNotGm() throws Exception {
        var settings = (com.fasterxml.jackson.databind.node.ObjectNode) json.readTree(serviceSettings("FREE", 0, 0, "STAY", true));
        settings.put("quantifiable", true);
        var created = mvc.perform(authenticated(post(CATALOG), manager).contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsBytes(settings))).andExpect(status().isCreated()).andReturn();
        UUID item = json.readValue(created.getResponse().getContentAsString(), UUID.class);
        for (int quantity : List.of(0, 21)) {
            mvc.perform(orderQuantity(item, quantity)).andExpect(status().isBadRequest());
        }
        mvc.perform(orderQuantity(serviceId, 3)).andExpect(status().isBadRequest());
        mvc.perform(orderQuantity(item, 3)).andExpect(status().isCreated()).andExpect(jsonPath("$.quantity").value(3));
        for (Sessions staff : List.of(supervisor, fulfiller)) {
            mvc.perform(get(STAFF_PATH).cookie(staff.session())).andExpect(jsonPath("$[0].quantity").value(3));
        }
        mvc.perform(get(STAFF_PATH).cookie(manager.session())).andExpect(jsonPath("$.length()").value(0));
    }

    private MockHttpServletRequestBuilder orderQuantity(UUID item, int quantity) throws Exception {
        return authenticated(post(GUEST_PATH), guest).contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("requestId", UUID.randomUUID(), "serviceId", item,
                        "expectedPriceMinor", 0, "requestedFor", "As soon as possible", "quantity", quantity)));
    }

    private MockHttpServletRequestBuilder order(UUID id, UUID item, int price) throws Exception {
        return order(id, item, price, "As soon as possible");
    }

    private MockHttpServletRequestBuilder order(UUID id, UUID item, int price, String time) throws Exception {
        return authenticated(post(GUEST_PATH), guest).contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("requestId", id, "serviceId", item,
                        "expectedPriceMinor", price, "requestedFor", time)));
    }

    private JsonNode submit(UUID id) throws Exception {
        return body(mvc.perform(order(id, serviceId, 0)).andExpect(status().isCreated()).andReturn());
    }

    private JsonNode action(String path, Sessions session, JsonNode request, String action, String note, String next)
            throws Exception {
        return body(mvc.perform(change(path, session, request, action, note))
                .andExpect(status().isOk()).andExpect(jsonPath("$.status").value(next)).andReturn());
    }

    private MockHttpServletRequestBuilder change(String path, Sessions session, JsonNode request, String action, String note)
            throws Exception {
        return authenticated(post(path + "/" + request.get("id").asText() + "/actions"), session)
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("action", action, "version", request.get("version").asLong(),
                        "note", note)));
    }

    private void createRoom(String room, String contact) {
        rooms.save(Room.builder().hotel(hotel).roomNumber(room).floor(1).occupied(true)
                .checkOutDate(java.time.LocalDate.now().plusDays(3).toString()).guestName("Test Guest").guestEmail(contact).bookingRef("STAY-" + room).build());
    }

    private Sessions staff(String name, Role role, Department department, Hotel tenant) throws Exception {
        users.save(User.builder().fullName(name).email(email(name)).role(role).hotel(tenant).department(department)
                .password(passwords.encode(PASSWORD)).active(true).build());
        return staffLogin(name);
    }

    private static String email(String name) {
        return name.toLowerCase(java.util.Locale.ROOT).replace(' ', '.') + "@room-service.test";
    }

    private Sessions staffLogin(String name) throws Exception {
        return login("/api/auth/login", "hotel_auth_token", Map.of("email", email(name), "password", PASSWORD));
    }

    private Sessions guestLogin(String identifier, String roomNumber) throws Exception {
        return login("/api/guest-auth/login", "hotel_guest_token",
                Map.of("hotelId", hotel.getId(), "identifier", identifier, "roomNumber", roomNumber));
    }

    private Sessions login(String path, String cookieName, Map<String, ?> credentials) throws Exception {
        var response = mvc.perform(post(path).contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(credentials)))
                .andExpect(status().isOk()).andReturn().getResponse();
        return new Sessions(response.getCookie(cookieName), response.getCookie("XSRF-TOKEN"));
    }

    private static MockHttpServletRequestBuilder authenticated(MockHttpServletRequestBuilder req, Sessions session) {
        return req.cookie(session.session(), session.csrf()).header("X-XSRF-TOKEN", session.csrf().getValue());
    }

    private JsonNode body(MvcResult result) throws Exception {
        return json.readTree(result.getResponse().getContentAsString());
    }

    private void remove(Long hotelId) {
        // The other integration suites share the test database context.
        requests.deleteAll(requests.findByHotelIdOrderByCreatedAtDesc(hotelId));
        frontDeskNotifications.deleteByHotelId(hotelId);
        rooms.deleteByHotelId(hotelId);
        users.deleteAll(users.findByHotelId(hotelId));
        departments.deleteAll(departments.findByHotelIdOrderByNameAsc(hotelId));
        hotels.deleteById(hotelId);
    }

    private record Sessions(Cookie session, Cookie csrf) {}
}
