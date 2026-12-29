package com.hotel.backend.integration;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.hotel.backend.dto.CreateDishRequest;
import com.hotel.backend.dto.LoginRequest;
import com.hotel.backend.dto.UpdateDishRequest;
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
class HotelDishIntegrationTest {

    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private DishRepository dishRepository;
    @Autowired private GuestOrderRepository guestOrderRepository;
    @Autowired private VipGuestRepository vipGuestRepository;
    @Autowired private RoomServiceRequestRepository roomServiceRequestRepository;
    @Autowired private RoomRepository roomRepository;
    @Autowired private RoomTypeRepository roomTypeRepository;
    @Autowired private GuestIdTypeRepository guestIdTypeRepository;
    @Autowired private FloorRepository floorRepository;
    @Autowired private DepartmentRepository departmentRepository;
    @Autowired private HotelRepository hotelRepository;
    @Autowired private UserRepository userRepository;
    @Autowired private PasswordEncoder passwordEncoder;

    private Hotel hotelA;
    private Hotel hotelB;

    @BeforeEach
    void setup() {
        vipGuestRepository.deleteAll();
        guestOrderRepository.deleteAll();
        dishRepository.deleteAll();
        roomServiceRequestRepository.deleteAll();
        roomRepository.deleteAll();
        roomTypeRepository.deleteAll();
        guestIdTypeRepository.deleteAll();
        floorRepository.deleteAll();
        userRepository.deleteAll();
        departmentRepository.deleteAll();
        hotelRepository.deleteAll();

        hotelA = new Hotel();
        hotelA.setName("Hotel Alpha");
        hotelA.setSlug("hotel-alpha");
        hotelA.setActive(true);
        hotelA = hotelRepository.save(hotelA);

        hotelB = new Hotel();
        hotelB.setName("Hotel Beta");
        hotelB.setSlug("hotel-beta");
        hotelB.setActive(true);
        hotelB = hotelRepository.save(hotelB);

        createUser("gm.alpha@test.local", "Secret123!", "GM Alpha", Role.GENERAL_MANAGER, hotelA);
        createUser("sup.alpha@test.local", "Secret123!", "Sup Alpha", Role.SUPERVISOR, hotelA);
        createUser("ful.alpha@test.local", "Secret123!", "Ful Alpha", Role.FULFILLER, hotelA);
        createUser("gm.beta@test.local", "Secret123!", "GM Beta", Role.GENERAL_MANAGER, hotelB);
    }

    private void createUser(String email, String rawPass, String fullName, Role role, Hotel hotel) {
        User u = User.builder()
                .email(email)
                .password(passwordEncoder.encode(rawPass))
                .fullName(fullName)
                .role(role)
                .hotel(hotel)
                .active(true)
                .build();
        userRepository.save(u);
    }

    private Cookie[] loginCookies(String email, String password) throws Exception {
        MvcResult result = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new LoginRequest(email, password, null))))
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
    @DisplayName("Guest portal starts with empty dining menu and reflects dishes added by GM and Supervisor")
    void gmAndSupervisorCanManageDishesAndGuestReadsThem() throws Exception {
        // Initially empty
        mockMvc.perform(get("/api/hotels/hotel-alpha/dishes"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(0)));

        // GM adds a dish
        Cookie[] gmCookies = loginCookies("gm.alpha@test.local", "Secret123!");
        CreateDishRequest gmDish = new CreateDishRequest(
                "Truffle Mushroom Risotto",
                "Main Course",
                "Italian",
                new BigDecimal("650.00"),
                "veg",
                "Creamy Arborio rice with wild mushrooms and truffle oil.",
                null,
                List.of("Arborio Rice", "Wild Mushrooms", "Truffle Oil"),
                List.of("Dairy"),
                List.of("lunch", "dinner"),
                true,
                false,
                true,
                true
        );

        MvcResult createdRes = mockMvc.perform(post("/api/hotels/hotel-alpha/dishes")
                        .cookie(gmCookies)
                        .header("X-XSRF-TOKEN", xsrfToken(gmCookies))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(gmDish)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.dishName", is("Truffle Mushroom Risotto")))
                .andExpect(jsonPath("$.category", is("Main Course")))
                .andExpect(jsonPath("$.dietaryClassification", is("veg")))
                .andReturn();

        Long dishId = objectMapper.readTree(createdRes.getResponse().getContentAsString()).get("id").asLong();

        // Supervisor adds a dish
        Cookie[] supCookies = loginCookies("sup.alpha@test.local", "Secret123!");
        CreateDishRequest supDish = new CreateDishRequest(
                "Smoked Tandoori Prawns",
                "Starters",
                "Indian",
                new BigDecimal("780.00"),
                "non_veg",
                "Char-grilled tiger prawns marinated in yogurt and spices.",
                null,
                List.of("Tiger Prawns", "Yogurt", "Spices"),
                List.of("Shellfish", "Dairy"),
                List.of("dinner"),
                true,
                true,
                false,
                true
        );

        mockMvc.perform(post("/api/hotels/hotel-alpha/dishes")
                        .cookie(supCookies)
                        .header("X-XSRF-TOKEN", xsrfToken(supCookies))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(supDish)))
                .andExpect(status().isCreated());

        // Public guest endpoint returns both dishes for hotel-alpha, still 0 for hotel-beta
        mockMvc.perform(get("/api/hotels/hotel-alpha/dishes?availableOnly=true"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(2)));

        mockMvc.perform(get("/api/hotels/hotel-beta/dishes"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(0)));

        // Supervisor updates price and toggles availability
        UpdateDishRequest updateReq = new UpdateDishRequest(
                null, null, null, new BigDecimal("695.00"), null, null, null,
                null, null, null, null, null, null, null
        );
        mockMvc.perform(put("/api/hotels/hotel-alpha/dishes/" + dishId)
                        .cookie(supCookies)
                        .header("X-XSRF-TOKEN", xsrfToken(supCookies))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(updateReq)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.price", is(695.00)));

        mockMvc.perform(patch("/api/hotels/hotel-alpha/dishes/" + dishId + "/availability")
                        .cookie(supCookies)
                        .header("X-XSRF-TOKEN", xsrfToken(supCookies)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.isAvailable", is(false)));

        // availableOnly=true now returns only 1 dish
        mockMvc.perform(get("/api/hotels/hotel-alpha/dishes?availableOnly=true"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1)));

        // Delete dish
        mockMvc.perform(delete("/api/hotels/hotel-alpha/dishes/" + dishId)
                        .cookie(gmCookies)
                        .header("X-XSRF-TOKEN", xsrfToken(gmCookies)))
                .andExpect(status().isNoContent());

        mockMvc.perform(get("/api/hotels/hotel-alpha/dishes"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1)));
    }

    @Test
    @DisplayName("Cross-tenant GM and unauthorized roles cannot manage another hotel's dishes")
    void enforcesTenantAndRoleIsolation() throws Exception {
        Cookie[] betaGmCookies = loginCookies("gm.beta@test.local", "Secret123!");
        Cookie[] fulAlphaCookies = loginCookies("ful.alpha@test.local", "Secret123!");

        CreateDishRequest req = new CreateDishRequest(
                "Unauthorized Dish",
                "Snacks",
                null,
                new BigDecimal("199.00"),
                "vegan",
                "Should not be created",
                null,
                null, null, null, true, false, false, true
        );

        // Cross-tenant GM blocked
        mockMvc.perform(post("/api/hotels/hotel-alpha/dishes")
                        .cookie(betaGmCookies)
                        .header("X-XSRF-TOKEN", xsrfToken(betaGmCookies))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(req)))
                .andExpect(status().isForbidden());

        // Fulfiller blocked
        mockMvc.perform(post("/api/hotels/hotel-alpha/dishes")
                        .cookie(fulAlphaCookies)
                        .header("X-XSRF-TOKEN", xsrfToken(fulAlphaCookies))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(req)))
                .andExpect(status().isForbidden());
    }

    @Test
    @DisplayName("GM and Supervisor can update dining GST percentage and public/guests can read it")
    void gmAndSupervisorCanUpdateDiningGst() throws Exception {
        // Default 5%
        mockMvc.perform(get("/api/hotels/hotel-alpha/dishes/gst"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.gstPercent").value(5.0));

        // Supervisor updates GST to 12%
        Cookie[] supCookies = loginCookies("sup.alpha@test.local", "Secret123!");
        mockMvc.perform(put("/api/hotels/hotel-alpha/dishes/gst")
                        .cookie(supCookies)
                        .header("X-XSRF-TOKEN", xsrfToken(supCookies))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"gstPercent\":12}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.gstPercent").value(12.0));

        // GM updates GST to 18%
        Cookie[] gmCookies = loginCookies("gm.alpha@test.local", "Secret123!");
        mockMvc.perform(put("/api/hotels/hotel-alpha/dishes/gst")
                        .cookie(gmCookies)
                        .header("X-XSRF-TOKEN", xsrfToken(gmCookies))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"gstPercent\":18}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.gstPercent").value(18.0));

        // Fulfiller is blocked
        Cookie[] fulCookies = loginCookies("ful.alpha@test.local", "Secret123!");
        mockMvc.perform(put("/api/hotels/hotel-alpha/dishes/gst")
                        .cookie(fulCookies)
                        .header("X-XSRF-TOKEN", xsrfToken(fulCookies))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"gstPercent\":10}"))
                .andExpect(status().isForbidden());
    }
}
