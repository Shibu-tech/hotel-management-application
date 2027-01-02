package com.hotel.backend.security;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.security.web.csrf.CookieCsrfTokenRepository;
import org.springframework.security.web.csrf.CsrfTokenRequestAttributeHandler;
import org.springframework.security.web.header.writers.ReferrerPolicyHeaderWriter;
import org.springframework.security.web.util.matcher.RequestMatcher;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

@Configuration
@EnableWebSecurity
@EnableMethodSecurity
public class SecurityConfig {

    private final JwtAuthenticationFilter jwtAuthenticationFilter;
    private final boolean cookieSecure;
    private final String cookieSameSite;

    public SecurityConfig(
            JwtAuthenticationFilter jwtAuthenticationFilter,
            @Value("${app.cookie.secure:false}") boolean cookieSecure,
            @Value("${app.cookie.same-site:Lax}") String cookieSameSite) {
        this.jwtAuthenticationFilter = jwtAuthenticationFilter;
        this.cookieSecure = cookieSecure;
        this.cookieSameSite = cookieSameSite;
    }

    @Bean
    public PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder(12);
    }

    @Bean
    public SecurityFilterChain securityFilterChain(HttpSecurity http) throws Exception {
        CookieCsrfTokenRepository csrfRepo = CookieCsrfTokenRepository.withHttpOnlyFalse();
        csrfRepo.setCookiePath("/");
        csrfRepo.setCookieCustomizer(cookie -> cookie
                .secure(cookieSecure || isCurrentRequestSecure())
                .sameSite(cookieSameSite));

        CsrfTokenRequestAttributeHandler csrfHandler = new CsrfTokenRequestAttributeHandler();
        csrfHandler.setCsrfRequestAttributeName(null);

        // Enforce CSRF for cookie-authenticated mutations; exempt public login/forgot-password
        // and non-browser Bearer token requests (which are immune to browser CSRF).
        RequestMatcher csrfIgnoreMatcher = (HttpServletRequest request) -> {
            String path = request.getRequestURI();
            if ("/api/auth/login".equals(path)
                    || "/api/auth/forgot-password".equals(path)
                    || "/api/guest-auth/login".equals(path)) {
                return true;
            }
            String authHeader = request.getHeader("Authorization");
            return authHeader != null && authHeader.startsWith("Bearer ");
        };

        http
            .csrf(csrf -> csrf
                .csrfTokenRepository(csrfRepo)
                .csrfTokenRequestHandler(csrfHandler)
                .ignoringRequestMatchers(csrfIgnoreMatcher)
            )
            .cors(Customizer.withDefaults())
            .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
            .headers(headers -> headers
                .contentTypeOptions(Customizer.withDefaults())
                .frameOptions(frame -> frame.deny())
                .referrerPolicy(ref -> ref.policy(ReferrerPolicyHeaderWriter.ReferrerPolicy.STRICT_ORIGIN_WHEN_CROSS_ORIGIN))
                .contentSecurityPolicy(csp -> csp.policyDirectives("default-src 'self'; frame-ancestors 'none'"))
            )
            .exceptionHandling(exceptions -> exceptions
                .authenticationEntryPoint((request, response, authException) -> {
                    response.setContentType(MediaType.APPLICATION_JSON_VALUE);
                    response.setStatus(HttpServletResponse.SC_UNAUTHORIZED);
                    response.getWriter().write("{\"status\":401,\"error\":\"Unauthorized\",\"message\":\"Authentication required.\"}");
                })
                .accessDeniedHandler((request, response, accessDeniedException) -> {
                    response.setContentType(MediaType.APPLICATION_JSON_VALUE);
                    response.setStatus(HttpServletResponse.SC_FORBIDDEN);
                    response.getWriter().write("{\"status\":403,\"error\":\"Forbidden\",\"message\":\"Access denied. Insufficient permissions.\"}");
                })
            )
            .authorizeHttpRequests(auth -> auth
                .requestMatchers(HttpMethod.OPTIONS, "/**").permitAll()
                // Public health & auth entrypoints
                .requestMatchers(HttpMethod.GET, "/api/health").permitAll()
                .requestMatchers(HttpMethod.POST, "/api/auth/login", "/api/auth/forgot-password").permitAll()
                // Guest QR Portal passwordless auth (verifies active room stay & HttpOnly hotel_guest_token cookie)
                .requestMatchers(HttpMethod.POST, "/api/guest-auth/login", "/api/guest-auth/checkout", "/api/guest-auth/logout").permitAll()
                .requestMatchers(HttpMethod.GET, "/api/guest-auth/session", "/api/guest-auth/spa-services", "/api/guest-auth/spa-slots", "/api/guest-auth/folio-charges", "/api/guest-auth/room-service/catalog", "/api/guest-auth/room-service/folio", "/api/guest-auth/services", "/api/guest-auth/room-service", "/api/guest-auth/orders", "/api/guest-auth/maintenance-issues", "/api/guest-auth/maintenance-categories", "/api/guest-auth/front-desk-requests", "/api/guest-auth/front-desk-stream", "/api/guest-auth/request-categories", "/api/guest-auth/dnd").permitAll()
                .requestMatchers(HttpMethod.POST, "/api/guest-auth/folio-charges", "/api/guest-auth/room-service", "/api/guest-auth/room-service/*/actions", "/api/guest-auth/spa-bookings", "/api/guest-auth/orders", "/api/guest-auth/maintenance-issues", "/api/guest-auth/front-desk-requests", "/api/guest-auth/front-desk-requests/*/reply", "/api/guest-auth/front-desk-requests/*/read", "/api/guest-auth/dnd").permitAll()
                // Guest Portal reminders & lost-and-found (authenticated inside controllers via HttpOnly hotel_guest_token cookie)
                .requestMatchers("/api/guest-reminders", "/api/guest-reminders/**").permitAll()
                .requestMatchers("/api/guest-lost-found", "/api/guest-lost-found/**").permitAll()
                .requestMatchers("/api/v1/guest/help/**", "/api/guest-auth/assistant/**").permitAll()
                // Public hotel directory / basic verification endpoints (non-sensitive)
                .requestMatchers(HttpMethod.GET, "/api/hotels/public-list").permitAll()
                .requestMatchers(HttpMethod.GET, "/api/hotels/*/public", "/api/hotels/*/public/**").permitAll()
                .requestMatchers(HttpMethod.GET, "/api/hotels/*/public-staff").permitAll()
                .requestMatchers(HttpMethod.GET, "/api/hotels/*/dishes", "/api/hotels/*/dishes/gst").permitAll()
                .requestMatchers(HttpMethod.GET, "/api/hotels/*/public-spa", "/api/hotels/*/public-spa/slots").permitAll()
                // MongoDB GridFS image upload (staff or guest verified in controller) and public image retrieval
                .requestMatchers(HttpMethod.GET, "/api/images/**").permitAll()
                .requestMatchers(HttpMethod.POST, "/api/images/upload").permitAll()
                // Platform Admin endpoints strictly protected by ROLE_ADMIN
                .requestMatchers("/api/admin/**").hasRole("ADMIN")
                // All other endpoints (including /api/auth/me, /logout, /change-password,
                // /api/hotels/*/employees/**, /departments/**, /rooms/**, /floors/**, /qr**) require authentication
                // and fine-grained @PreAuthorize tenant/role authorization
                .anyRequest().authenticated()
            )
            .addFilterBefore(jwtAuthenticationFilter, UsernamePasswordAuthenticationFilter.class);

        return http.build();
    }

    private boolean isCurrentRequestSecure() {
        var attributes = RequestContextHolder.getRequestAttributes();
        return attributes instanceof ServletRequestAttributes servletAttributes
                && servletAttributes.getRequest().isSecure();
    }
}
