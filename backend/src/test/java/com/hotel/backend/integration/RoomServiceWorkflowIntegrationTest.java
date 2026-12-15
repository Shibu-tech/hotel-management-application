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

import java.util.Map;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
class RoomServiceWorkflowIntegrationTest {
    private static final String STAFF_PATH = "/api/hotels/room-service-test/room-service";
    private static final String GUEST_PATH = "/api/guest-auth/room-service";
    private static final String PASSWORD = "RoomWorkflowTest#1";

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
        guest = guestLogin("guest@example.test");
        fulfiller = staff("Fulfiller", Role.FULFILLER, housekeeping, hotel);
        otherFulfiller = staff("Other Fulfiller", Role.FULFILLER, housekeeping, hotel);
        supervisor = staff("Supervisor", Role.SUPERVISOR, housekeeping, hotel);
        frontDesk = staff("Front Desk", Role.FRONT_DESK, null, hotel);
        staff("Dining", Role.FULFILLER, dining, hotel);
        staff("Other Hotel", Role.FRONT_DESK, null, otherHotel);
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
        mvc.perform(get(GUEST_PATH).cookie(guestLogin("other-guest@example.test").session()))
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
        action(STAFF_PATH, otherFulfiller, restarted, "COMPLETE", "", "COMPLETED");
        assertEveryView("COMPLETED", 9);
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
                .andExpect(jsonPath("$[0].status").value("ASSIGNED"))
                .andExpect(jsonPath("$[1].title").value("Extra towels"))
                .andExpect(jsonPath("$[1].status").value("CANCELLED"));
    }

    @Test
    void guestCleaningRequestMarksRoomGuestRequestCleaningAndResetsOnComplete() throws Exception {
        JsonNode cleaning = body(mvc.perform(authenticated(post(GUEST_PATH), guest)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(Map.of(
                                "requestId", UUID.randomUUID(),
                                "title", "Full Room Clean & Refresh",
                                "description", "Please refresh linen and vacuum",
                                "requestedFor", "Housekeeping Cleaning"))))
                .andExpect(status().isCreated()).andReturn());

        Room duringClean = rooms.findByHotelAndRoomNumber(hotel, "101").orElseThrow();
        assertEquals("guest_request", duringClean.getCleaningCategory());
        assertEquals("cleaning", duringClean.getReadiness());
        assertEquals("CLEANING", duringClean.getBadgeStatus());

        JsonNode assigned = action(STAFF_PATH, fulfiller, cleaning, "CLAIM", "", "ASSIGNED");
        JsonNode started = action(STAFF_PATH, fulfiller, assigned, "START", "", "IN_PROGRESS");
        action(STAFF_PATH, fulfiller, started, "COMPLETE", "", "COMPLETED");

        Room afterClean = rooms.findByHotelAndRoomNumber(hotel, "101").orElseThrow();
        assertEquals("ready", afterClean.getReadiness());
        assertEquals("OCCUPIED", afterClean.getBadgeStatus());
        assertEquals(null, afterClean.getCleaningCategory());

        // Another cleaning request followed by Front Desk checkout must clear guest_request and switch to checkout
        mvc.perform(authenticated(post(GUEST_PATH), guest)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(Map.of(
                                "requestId", UUID.randomUUID(),
                                "title", "Room Cleaning · Evening Turndown",
                                "description", "Cleaning Services:\n• 1× Room Cleaning",
                                "requestedFor", "Housekeeping Cleaning"))))
                .andExpect(status().isCreated());
        assertEquals("guest_request", rooms.findByHotelAndRoomNumber(hotel, "101").orElseThrow().getCleaningCategory());

        mvc.perform(authenticated(post("/api/hotels/room-service-test/stays/101/check-out"), frontDesk))
                .andExpect(status().isOk());
        Room checkedOut = rooms.findByHotelAndRoomNumber(hotel, "101").orElseThrow();
        assertEquals(false, checkedOut.isOccupied());
        assertEquals("checkout", checkedOut.getCleaningCategory());

        // Completing the auto-dispatched Check-Out Deep Cleaning task moves room 101 directly to READY
        JsonNode deepClean = body(mvc.perform(get(STAFF_PATH).cookie(frontDesk.session()))
                        .andExpect(status().isOk())
                        .andReturn())
                .get(0);
        assertEquals("Check-Out Deep Cleaning", deepClean.get("title").asText());
        Sessions assignedFulfiller = "Other Fulfiller".equals(deepClean.get("assignee").asText())
                ? otherFulfiller
                : fulfiller;
        JsonNode deepCleanStarted = action(STAFF_PATH, assignedFulfiller, deepClean, "START", "", "IN_PROGRESS");
        action(STAFF_PATH, assignedFulfiller, deepCleanStarted, "COMPLETE", "", "COMPLETED");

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

    private JsonNode submit(UUID id) throws Exception {
        return body(mvc.perform(authenticated(post(GUEST_PATH), guest)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(Map.of("requestId", id, "title", "Extra towels",
                                "description", "Please bring two towels", "requestedFor", "As soon as possible"))))
                .andExpect(status().isCreated()).andReturn());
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
                .guestName("Test Guest").guestEmail(contact).bookingRef("STAY-" + room).build());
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

    private Sessions guestLogin(String identifier) throws Exception {
        return login("/api/guest-auth/login", "hotel_guest_token", Map.of("hotelId", hotel.getId(), "identifier", identifier));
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
