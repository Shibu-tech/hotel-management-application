package com.hotel.backend.integration;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.hotel.backend.dto.CreateGuestOrderRequest;
import com.hotel.backend.dto.GuestLoginRequest;
import com.hotel.backend.dto.LoginRequest;
import com.hotel.backend.model.Hotel;
import com.hotel.backend.model.Role;
import com.hotel.backend.model.Room;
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
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
class GuestOrderIntegrationTest {

    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private GuestOrderRepository guestOrderRepository;
    @Autowired private VipGuestRepository vipGuestRepository;
    @Autowired private RoomServiceRequestRepository roomServiceRequestRepository;
    @Autowired private DishRepository dishRepository;
    @Autowired private RoomRepository roomRepository;
    @Autowired private RoomTypeRepository roomTypeRepository;
    @Autowired private GuestIdTypeRepository guestIdTypeRepository;
    @Autowired private FloorRepository floorRepository;
    @Autowired private DepartmentRepository departmentRepository;
    @Autowired private HotelRepository hotelRepository;
    @Autowired private UserRepository userRepository;
    @Autowired private PasswordEncoder passwordEncoder;

    private Hotel hotel;
    private Room room;

    @BeforeEach
    void setup() {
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

        hotel = new Hotel();
        hotel.setName("Order Test Hotel");
        hotel.setSlug("order-test");
        hotel.setActive(true);
        hotel = hotelRepository.save(hotel);

        room = new Room();
        room.setHotel(hotel);
        room.setRoomNumber("101");
        room.setFloor(1);
        room.setOccupied(true);
        room.setBadgeStatus("OCCUPIED");
        room.setReadiness("ready");
        room.setGuestName("Arjun Mehta");
        room.setGuestEmail("arjun.guest@test.local");
        room.setBookingRef("STAY-101-TEST");
        room.setFolioBalance("₹1,000.00");
        room = roomRepository.save(room);

        User gm = User.builder()
                .email("gm.orders@test.local")
                .password(passwordEncoder.encode("Secret123!"))
                .fullName("GM Orders")
                .role(Role.GENERAL_MANAGER)
                .hotel(hotel)
                .active(true)
                .build();
        userRepository.save(gm);
    }

    private Cookie[] loginStaff(String email, String password) throws Exception {
        MvcResult result = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new LoginRequest(email, password, null))))
                .andExpect(status().isOk())
                .andReturn();
        return result.getResponse().getCookies();
    }

    private Cookie[] loginGuest(Long hotelId, String identifier) throws Exception {
        GuestLoginRequest req = new GuestLoginRequest();
        req.setHotelId(hotelId);
        req.setIdentifier(identifier);
        req.setRoomNumber(room.getRoomNumber());
        MvcResult result = mockMvc.perform(post("/api/guest-auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(req)))
                .andExpect(status().isOk())
                .andReturn();
        return result.getResponse().getCookies();
    }

    private String xsrfToken(Cookie[] cookies) {
        for (Cookie c : cookies) {
            if ("XSRF-TOKEN".equals(c.getName())) {
                return c.getValue();
            }
        }
        return "";
    }

    @Test
    @DisplayName("Guest order persists in DB, adds final amount to room folio, and hides from guest after checkout while staying in hotel DB")
    void guestOrderUpdatesFolioAndArchivesOnCheckout() throws Exception {
        Cookie[] guestCookies = loginGuest(hotel.getId(), "arjun.guest@test.local");
        Cookie[] gmCookies = loginStaff("gm.orders@test.local", "Secret123!");

        CreateGuestOrderRequest orderReq = new CreateGuestOrderRequest(
                "101",
                "FB-101-001",
                List.of(new CreateGuestOrderRequest.OrderItemInput("1", "Truffle Risotto", 2, new BigDecimal("450.00"))),
                new BigDecimal("50.00"),
                "No garlic",
                null
        );

        // 1. Place order as authenticated guest (2 * 450 + 50 = 950 -> 1000 + 950 = 1950)
        mockMvc.perform(post("/api/guest-auth/orders")
                        .cookie(guestCookies)
                        .header("X-XSRF-TOKEN", xsrfToken(guestCookies))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(orderReq)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.orderRef", is("FB-101-001")))
                .andExpect(jsonPath("$.finalAmount", is(950.00)))
                .andExpect(jsonPath("$.activeForGuest", is(true)))
                .andExpect(jsonPath("$.addedToFolio", is(true)))
                .andExpect(jsonPath("$.updatedRoomFolioBalance", is("₹1,950.00")));

        // 2. Guest Portal sees active order while stay is active
        mockMvc.perform(get("/api/guest-auth/orders")
                        .cookie(guestCookies))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].orderRef", is("FB-101-001")));

        // 3. GM / Front Desk sees updated room folio balance and itemized order
        mockMvc.perform(get("/api/hotels/order-test/orders?roomNumber=101&activeOnly=true")
                        .cookie(gmCookies))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].finalAmount", is(950.00)));

        Room updatedRoom = roomRepository.findByHotelAndRoomNumber(hotel, "101").orElseThrow();
        assertEquals("₹1,950.00", updatedRoom.getFolioBalance());

        // 4. Guest checks out via Front Desk/GM -> guest portal loses access, order archived from guest view but kept in hotel DB
        mockMvc.perform(post("/api/hotels/order-test/stays/101/check-out")
                        .cookie(gmCookies)
                        .header("X-XSRF-TOKEN", xsrfToken(gmCookies)))
                .andExpect(status().isOk());

        mockMvc.perform(get("/api/guest-auth/orders")
                        .cookie(guestCookies))
                .andExpect(status().isUnauthorized());

        // Hotel DB permanently retains the order history with activeForGuest = false
        mockMvc.perform(get("/api/hotels/order-test/orders?roomNumber=101&activeOnly=false")
                        .cookie(gmCookies))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].activeForGuest", is(false)))
                .andExpect(jsonPath("$[0].orderRef", is("FB-101-001")));
    }
}
