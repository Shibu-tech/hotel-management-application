package com.hotel.backend.integration;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.hotel.backend.dto.GuestLoginRequest;
import com.hotel.backend.dto.LoginRequest;
import com.hotel.backend.dto.RegisterVipGuestRequest;
import com.hotel.backend.model.Floor;
import com.hotel.backend.model.Hotel;
import com.hotel.backend.model.Role;
import com.hotel.backend.model.Room;
import com.hotel.backend.model.RoomType;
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
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import java.math.BigDecimal;
import java.util.Map;

import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.is;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
class VipGuestIntegrationTest {

    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper objectMapper;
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

        hotel = hotelRepository.save(Hotel.builder().name("VIP Resort").slug("vip-resort").active(true).build());
        otherHotel = hotelRepository.save(Hotel.builder().name("Other Inn").slug("other-inn").active(true).build());

        userRepository.save(User.builder()
                .fullName("Front Desk VIP")
                .email("fd@vipresort.test")
                .password(passwordEncoder.encode("FdPass#2026"))
                .role(Role.FRONT_DESK)
                .hotel(hotel)
                .active(true)
                .build());

        userRepository.save(User.builder()
                .fullName("Other GM")
                .email("gm@otherinn.test")
                .password(passwordEncoder.encode("OtherPass#2026"))
                .role(Role.GENERAL_MANAGER)
                .hotel(otherHotel)
                .active(true)
                .build());

        floorRepository.save(Floor.builder().hotel(hotel).floorNumber(5).name("FLOOR 5").wing("Presidential").build());
        roomTypeRepository.save(new RoomType(hotel, "PRS", "Presidential Suite", new BigDecimal("15000.00")));
        roomRepository.save(Room.builder()
                .hotel(hotel)
                .roomNumber("501")
                .floor(5)
                .typeTag("PRS")
                .typeFull("Presidential Suite")
                .readiness("ready")
                .occupied(false)
                .badgeStatus("READY")
                .pin("5511#")
                .build());
    }

    private AuthPair login(String email, String password) throws Exception {
        MvcResult res = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new LoginRequest(email, password, null))))
                .andExpect(status().isOk())
                .andReturn();
        return new AuthPair(res.getResponse().getCookie("hotel_auth_token"), res.getResponse().getCookie("XSRF-TOKEN"));
    }

    @Test
    void vipLifecycleAssignsRoomEnablesGuestPortalMultiNightFolioAndArchivesOnCheckout() throws Exception {
        AuthPair fd = login("fd@vipresort.test", "FdPass#2026");

        // 1. Contact validation requires phone or email
        RegisterVipGuestRequest missingContact = new RegisterVipGuestRequest();
        missingContact.setGuestName("Vikram Singhania");
        missingContact.setRoomNumber("501");
        missingContact.setTypeTag("PRS");
        missingContact.setIdDocType("Passport");
        missingContact.setIdDocNumber("Z991122");
        mockMvc.perform(post("/api/hotels/vip-resort/vip-guests")
                        .cookie(fd.authCookie(), fd.xsrfCookie())
                        .header("X-XSRF-TOKEN", fd.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(missingContact)))
                .andExpect(status().isBadRequest());

        // 2. Register VIP with email + phone, 3 nights (15000 * 3 + 1500 early = ₹46500.00), room/food preferences, and notes
        RegisterVipGuestRequest req = new RegisterVipGuestRequest();
        req.setGuestName("Vikram Singhania");
        req.setGuestPhone("9876543210");
        req.setGuestEmail("vikram@singhania.in");
        req.setRoomNumber("501");
        req.setTypeTag("PRS");
        req.setCategory("in_house");
        req.setCheckInDate("Mon 14 Dec");
        req.setCheckOutDate("Thu 17 Dec");
        req.setNights(3);
        req.setIdDocType("Passport");
        req.setIdDocNumber("Z991122");
        req.setEarlyCheckIn(true);
        req.setEarlyCheckInFee(new BigDecimal("1500.00"));
        req.setRoomPreferences("Hypoallergenic Pillows");
        req.setFoodPreferences("Pure Jain Vegetarian");
        req.setNotes("Executive Summit VIP");

        mockMvc.perform(post("/api/hotels/vip-resort/vip-guests")
                        .cookie(fd.authCookie(), fd.xsrfCookie())
                        .header("X-XSRF-TOKEN", fd.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(req)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.guestName", is("Vikram Singhania")))
                .andExpect(jsonPath("$.vipTag", is("VIP")))
                .andExpect(jsonPath("$.roomNumber", is("501")))
                .andExpect(jsonPath("$.duration", is("3 Nights · 1 Guest")))
                .andExpect(jsonPath("$.folioBalance", is("\u20B946500.00")))
                .andExpect(jsonPath("$.roomPreferences", is("Hypoallergenic Pillows")))
                .andExpect(jsonPath("$.foodPreferences", is("Pure Jain Vegetarian")))
                .andExpect(jsonPath("$.notes", is("Executive Summit VIP")));

        // 3. VIP appears in list; cross-tenant GM blocked (403)
        mockMvc.perform(get("/api/hotels/vip-resort/vip-guests")
                        .cookie(fd.authCookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].status", is("ACTIVE")));

        AuthPair otherGm = login("gm@otherinn.test", "OtherPass#2026");
        mockMvc.perform(get("/api/hotels/vip-resort/vip-guests")
                        .cookie(otherGm.authCookie()))
                .andExpect(status().isForbidden());

        // 4. VIP can log in to Guest Portal via phone OR email cleanly without password
        MvcResult guestLoginRes = mockMvc.perform(post("/api/guest-auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new GuestLoginRequest(hotel.getId(), "9876543210", "501"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.roomNumber", is("501")))
                .andExpect(jsonPath("$.guestName", is("Vikram Singhania")))
                .andReturn();
        Cookie guestCookie = guestLoginRes.getResponse().getCookie("hotel_guest_token");

        mockMvc.perform(get("/api/guest-auth/session").cookie(guestCookie))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.roomNumber", is("501")));

        // 5. Checkout clears room & Guest Portal login, marks VIP profile CHECKED_OUT
        mockMvc.perform(post("/api/hotels/vip-resort/stays/501/check-out")
                        .cookie(fd.authCookie(), fd.xsrfCookie())
                        .header("X-XSRF-TOKEN", fd.xsrfCookie().getValue()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.occupied").value(false));

        mockMvc.perform(get("/api/hotels/vip-resort/vip-guests")
                        .cookie(fd.authCookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].status", is("CHECKED_OUT")));

        mockMvc.perform(post("/api/guest-auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new GuestLoginRequest(hotel.getId(), "vikram@singhania.in", "501"))))
                .andExpect(status().isUnauthorized());
    }
}
