package com.hotel.backend.integration;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.hotel.backend.dto.LoginRequest;
import com.hotel.backend.model.Hotel;
import com.hotel.backend.model.Role;
import com.hotel.backend.model.User;
import com.hotel.backend.repository.HotelRepository;
import com.hotel.backend.repository.UserRepository;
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

import java.util.Map;
import java.util.UUID;

import static org.hamcrest.Matchers.is;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
class NotificationSoundSecurityIntegrationTest {

    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private UserRepository userRepository;
    @Autowired private HotelRepository hotelRepository;
    @Autowired private PasswordEncoder passwordEncoder;
    @Autowired private LoginRateLimiter loginRateLimiter;

    private Hotel hotelA;
    private Hotel hotelB;
    private String slugA;
    private String slugB;
    private String adminEmail;
    private String gmEmail;
    private String fdEmail;
    private String supEmail;
    private String fulEmail;

    private record AuthPair(Cookie authCookie, Cookie xsrfCookie) {}

    @BeforeEach
    void setUp() {
        loginRateLimiter.clearAll();
        String tag = UUID.randomUUID().toString().substring(0, 6);
        slugA = "alpha-sound-" + tag;
        slugB = "beta-sound-" + tag;
        adminEmail = "admin-sound-" + tag + "@test.local";
        gmEmail = "gm-alpha-" + tag + "@test.local";
        fdEmail = "fd-alpha-" + tag + "@test.local";
        supEmail = "sup-alpha-" + tag + "@test.local";
        fulEmail = "ful-alpha-" + tag + "@test.local";

        hotelA = hotelRepository.save(Hotel.builder().name("Alpha Hotel").slug(slugA).active(true).build());
        hotelB = hotelRepository.save(Hotel.builder().name("Beta Hotel").slug(slugB).active(true).build());

        saveUser("Platform Admin", adminEmail, "pass12345", Role.ADMIN, null);
        saveUser("Alpha GM", gmEmail, "pass12345", Role.GENERAL_MANAGER, hotelA);
        saveUser("Alpha FD", fdEmail, "pass12345", Role.FRONT_DESK, hotelA);
        saveUser("Alpha Supervisor", supEmail, "pass12345", Role.SUPERVISOR, hotelA);
        saveUser("Alpha Fulfiller", fulEmail, "pass12345", Role.FULFILLER, hotelA);
    }

    private void saveUser(String name, String email, String pass, Role role, Hotel hotel) {
        userRepository.save(User.builder()
                .fullName(name)
                .email(email)
                .password(passwordEncoder.encode(pass))
                .role(role)
                .hotel(hotel)
                .active(true)
                .mustChangePassword(false)
                .build());
    }

    private AuthPair login(String email, String password) throws Exception {
        MvcResult result = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new LoginRequest(email, password, null))))
                .andExpect(status().isOk())
                .andReturn();
        Cookie auth = result.getResponse().getCookie("hotel_auth_token");
        Cookie xsrf = result.getResponse().getCookie("XSRF-TOKEN");
        if (xsrf == null) {
            MvcResult health = mockMvc.perform(get("/api/health")).andReturn();
            xsrf = health.getResponse().getCookie("XSRF-TOKEN");
        }
        return new AuthPair(auth, xsrf);
    }

    @Test
    void enforcesRoleAndTenantIsolationForNotificationSoundSettings() throws Exception {
        // Unauthenticated requests -> 401 (with valid CSRF token so auth check runs on PUT)
        MvcResult unauthGet = mockMvc.perform(get("/api/hotels/" + slugA + "/notification-sound"))
                .andExpect(status().isUnauthorized())
                .andReturn();
        Cookie anonXsrf = unauthGet.getResponse().getCookie("XSRF-TOKEN");
        mockMvc.perform(put("/api/hotels/" + slugA + "/notification-sound")
                        .cookie(anonXsrf)
                        .header("X-XSRF-TOKEN", anonXsrf.getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("soundId", "bell"))))
                .andExpect(status().isUnauthorized());

        // Platform Admin can manage any hotel via both admin and tenant-scoped routes
        AuthPair admin = login(adminEmail, "pass12345");
        mockMvc.perform(put("/api/admin/hotels/" + hotelB.getId() + "/notification-sound")
                        .cookie(admin.authCookie(), admin.xsrfCookie())
                        .header("X-XSRF-TOKEN", admin.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("soundId", "urgent"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.soundId", is("urgent")));

        mockMvc.perform(put("/api/hotels/" + slugB + "/notification-sound")
                        .cookie(admin.authCookie(), admin.xsrfCookie())
                        .header("X-XSRF-TOKEN", admin.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("soundId", "gentle"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.soundId", is("gentle")));

        // General Manager can manage ONLY their own hotel (hotelA)
        AuthPair gm = login(gmEmail, "pass12345");
        mockMvc.perform(put("/api/hotels/" + slugA + "/notification-sound")
                        .cookie(gm.authCookie(), gm.xsrfCookie())
                        .header("X-XSRF-TOKEN", gm.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("soundId", "bell"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.soundId", is("bell")));

        mockMvc.perform(post("/api/hotels/" + slugA + "/notification-sound/reset")
                        .cookie(gm.authCookie(), gm.xsrfCookie())
                        .header("X-XSRF-TOKEN", gm.xsrfCookie().getValue()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.soundId", is("chime")));

        // GM cross-hotel access & admin route -> 403 Forbidden
        mockMvc.perform(get("/api/hotels/" + slugB + "/notification-sound")
                        .cookie(gm.authCookie()))
                .andExpect(status().isForbidden());
        mockMvc.perform(put("/api/hotels/" + slugB + "/notification-sound")
                        .cookie(gm.authCookie(), gm.xsrfCookie())
                        .header("X-XSRF-TOKEN", gm.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("soundId", "bell"))))
                .andExpect(status().isForbidden());
        mockMvc.perform(post("/api/hotels/" + slugB + "/notification-sound/reset")
                        .cookie(gm.authCookie(), gm.xsrfCookie())
                        .header("X-XSRF-TOKEN", gm.xsrfCookie().getValue()))
                .andExpect(status().isForbidden());
        mockMvc.perform(put("/api/admin/hotels/" + hotelA.getId() + "/notification-sound")
                        .cookie(gm.authCookie(), gm.xsrfCookie())
                        .header("X-XSRF-TOKEN", gm.xsrfCookie().getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("soundId", "bell"))))
                .andExpect(status().isForbidden());

        // Cross-hotel audio stream -> 403 Forbidden
        mockMvc.perform(get("/api/hotels/" + slugB + "/notification-sound/audio/507f1f77bcf86cd799439011")
                        .cookie(gm.authCookie()))
                .andExpect(status().isForbidden());

        // Non-GM staff can read own hotel sound, CANNOT modify or reset
        for (String email : new String[]{fdEmail, supEmail, fulEmail}) {
            AuthPair staff = login(email, "pass12345");
            mockMvc.perform(get("/api/hotels/" + slugA + "/notification-sound")
                            .cookie(staff.authCookie()))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.soundId", is("chime")));
            mockMvc.perform(put("/api/hotels/" + slugA + "/notification-sound")
                            .cookie(staff.authCookie(), staff.xsrfCookie())
                            .header("X-XSRF-TOKEN", staff.xsrfCookie().getValue())
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(objectMapper.writeValueAsString(Map.of("soundId", "bell"))))
                    .andExpect(status().isForbidden());
            mockMvc.perform(post("/api/hotels/" + slugA + "/notification-sound/reset")
                            .cookie(staff.authCookie(), staff.xsrfCookie())
                            .header("X-XSRF-TOKEN", staff.xsrfCookie().getValue()))
                    .andExpect(status().isForbidden());
            mockMvc.perform(get("/api/hotels/" + slugB + "/notification-sound")
                            .cookie(staff.authCookie()))
                    .andExpect(status().isForbidden());
        }
    }
}
