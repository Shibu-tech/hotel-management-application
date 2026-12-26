package com.hotel.backend.controller;

import com.hotel.backend.dto.CreateGuestServiceChargeRequest;
import com.hotel.backend.dto.GuestLoginRequest;
import com.hotel.backend.dto.GuestServiceChargeDto;
import com.hotel.backend.dto.GuestSessionResponse;
import com.hotel.backend.dto.RoomDndDtos.DndStateResponse;
import com.hotel.backend.dto.RoomDndDtos.UpdateGuestDndRequest;
import com.hotel.backend.dto.RoomServiceDtos.CreateSpaBookingRequest;
import com.hotel.backend.dto.RoomServiceDtos.RequestView;
import com.hotel.backend.dto.RoomServiceDtos.SpaSlotAvailabilityResponse;
import com.hotel.backend.dto.ServiceVisibilityDtos.EffectiveServicesResponse;
import com.hotel.backend.dto.SpaCatalogResponse;
import com.hotel.backend.service.GuestAuthService;
import com.hotel.backend.service.GuestServiceChargeService;
import com.hotel.backend.service.HotelSpaService;
import com.hotel.backend.service.RoomDndService;
import com.hotel.backend.service.RoomServiceWorkflow;
import com.hotel.backend.service.ServiceVisibilityService;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseCookie;
import org.springframework.http.ResponseEntity;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.web.bind.annotation.*;

import java.time.Duration;
import java.util.Map;

@RestController
@RequestMapping("/api/guest-auth")
public class GuestAuthController {

    public static final String GUEST_COOKIE_NAME = "hotel_guest_token";

    private final GuestAuthService guestAuthService;
    private final GuestServiceChargeService guestServiceChargeService;
    private final RoomDndService roomDndService;
    private final ServiceVisibilityService serviceVisibilityService;
    private final HotelSpaService hotelSpaService;
    private final RoomServiceWorkflow roomServiceWorkflow;
    private final boolean cookieSecure;
    private final String cookieSameSite;

    public GuestAuthController(
            GuestAuthService guestAuthService,
            GuestServiceChargeService guestServiceChargeService,
            RoomDndService roomDndService,
            ServiceVisibilityService serviceVisibilityService,
            HotelSpaService hotelSpaService,
            RoomServiceWorkflow roomServiceWorkflow,
            @Value("${app.cookie.secure:false}") boolean cookieSecure,
            @Value("${app.cookie.same-site:Lax}") String cookieSameSite) {
        this.guestAuthService = guestAuthService;
        this.guestServiceChargeService = guestServiceChargeService;
        this.roomDndService = roomDndService;
        this.serviceVisibilityService = serviceVisibilityService;
        this.hotelSpaService = hotelSpaService;
        this.roomServiceWorkflow = roomServiceWorkflow;
        this.cookieSecure = cookieSecure;
        this.cookieSameSite = cookieSameSite;
    }

    @PostMapping("/login")
    public ResponseEntity<GuestSessionResponse> loginGuest(
            @Valid @RequestBody GuestLoginRequest request,
            HttpServletRequest httpRequest,
            HttpServletResponse httpResponse,
            CsrfToken csrfToken) {
        if (csrfToken != null) {
            csrfToken.getToken();
        }
        String clientIp = resolveClientIp(httpRequest);
        GuestAuthService.GuestLoginResult result = guestAuthService.loginWithIdentifier(request, clientIp);
        setGuestCookie(httpResponse, httpRequest, result.token(), result.lifetimeMs());
        return ResponseEntity.ok(result.session());
    }

    @GetMapping("/session")
    public ResponseEntity<GuestSessionResponse> getSession(
            HttpServletRequest httpRequest,
            HttpServletResponse httpResponse,
            CsrfToken csrfToken) {
        if (csrfToken != null) {
            csrfToken.getToken();
        }
        String token = extractGuestCookie(httpRequest);
        try {
            GuestSessionResponse session = guestAuthService.verifyGuestSession(token);
            return ResponseEntity.ok(session);
        } catch (RuntimeException ex) {
            clearGuestCookie(httpResponse, httpRequest);
            throw ex;
        }
    }

    @GetMapping("/folio-charges")
    public ResponseEntity<java.util.List<GuestServiceChargeDto>> getFolioCharges(HttpServletRequest httpRequest) {
        String token = extractGuestCookie(httpRequest);
        return ResponseEntity.ok(guestServiceChargeService.getChargesForGuest(token));
    }

    @PostMapping("/folio-charges")
    public ResponseEntity<GuestServiceChargeDto> addFolioCharge(
            HttpServletRequest httpRequest,
            @Valid @RequestBody CreateGuestServiceChargeRequest request) {
        String token = extractGuestCookie(httpRequest);
        return ResponseEntity.status(org.springframework.http.HttpStatus.CREATED)
                .body(guestServiceChargeService.addChargeForGuest(token, request));
    }

    @GetMapping("/spa-services")
    public ResponseEntity<SpaCatalogResponse> getAuthenticatedGuestSpaServices(
            HttpServletRequest httpRequest,
            HttpServletResponse httpResponse) {
        String token = extractGuestCookie(httpRequest);
        try {
            GuestSessionResponse session = guestAuthService.verifyGuestSession(token);
            return ResponseEntity.ok(hotelSpaService.getGuestCatalog(
                    session.getHotelSlug(), session.getRoomNumber(), session.getRoomType()));
        } catch (RuntimeException ex) {
            clearGuestCookie(httpResponse, httpRequest);
            throw ex;
        }
    }

    @GetMapping("/spa-slots")
    public ResponseEntity<SpaSlotAvailabilityResponse> getAuthenticatedGuestSpaSlots(
            HttpServletRequest httpRequest,
            HttpServletResponse httpResponse,
            @RequestParam(defaultValue = "today") String date,
            @RequestParam(defaultValue = "60") int durationMins,
            @RequestParam(defaultValue = "0") int femaleTherapists,
            @RequestParam(defaultValue = "0") int maleTherapists) {
        String token = extractGuestCookie(httpRequest);
        try {
            return ResponseEntity.ok(roomServiceWorkflow.getGuestSpaSlotAvailability(
                    token, date, durationMins, femaleTherapists, maleTherapists));
        } catch (RuntimeException ex) {
            if (token == null || token.isBlank()) {
                clearGuestCookie(httpResponse, httpRequest);
            }
            throw ex;
        }
    }

    @PostMapping("/spa-bookings")
    public ResponseEntity<RequestView> bookGuestSpaService(
            HttpServletRequest httpRequest,
            @Valid @RequestBody CreateSpaBookingRequest request) {
        String token = extractGuestCookie(httpRequest);
        return ResponseEntity.status(org.springframework.http.HttpStatus.CREATED)
                .body(roomServiceWorkflow.submitSpaBooking(token, request));
    }

    @PostMapping("/checkout")
    public ResponseEntity<Map<String, String>> checkoutGuest(
            HttpServletRequest httpRequest,
            HttpServletResponse httpResponse) {
        String token = extractGuestCookie(httpRequest);
        try {
            guestAuthService.checkoutCurrentGuestSession(token);
        } finally {
            clearGuestCookie(httpResponse, httpRequest);
        }
        return ResponseEntity.ok(Map.of("message", "Checked out successfully. Room portal access ended."));
    }

    @PostMapping("/logout")
    public ResponseEntity<Map<String, String>> logoutGuest(
            HttpServletRequest httpRequest,
            HttpServletResponse httpResponse) {
        guestAuthService.revokeGuestSession(extractGuestCookie(httpRequest));
        clearGuestCookie(httpResponse, httpRequest);
        return ResponseEntity.ok(Map.of("message", "Guest logged out."));
    }

    @GetMapping("/dnd")
    public ResponseEntity<DndStateResponse> getMyRoomDnd(
            HttpServletRequest httpRequest,
            CsrfToken csrfToken) {
        if (csrfToken != null) {
            csrfToken.getToken();
        }
        String token = extractGuestCookie(httpRequest);
        return ResponseEntity.ok(roomDndService.getGuestDndState(token));
    }

    @PostMapping("/dnd")
    public ResponseEntity<DndStateResponse> updateMyRoomDnd(
            HttpServletRequest httpRequest,
            @Valid @RequestBody UpdateGuestDndRequest request) {
        String token = extractGuestCookie(httpRequest);
        return ResponseEntity.ok(roomDndService.updateGuestDndState(token, request));
    }

    @GetMapping("/services")
    public ResponseEntity<EffectiveServicesResponse> getMyHotelServices(HttpServletRequest httpRequest) {
        String token = extractGuestCookie(httpRequest);
        return ResponseEntity.ok(serviceVisibilityService.getEffectiveServicesForGuest(token));
    }

    private String extractGuestCookie(HttpServletRequest request) {
        Cookie[] cookies = request.getCookies();
        if (cookies != null) {
            for (Cookie c : cookies) {
                if (GUEST_COOKIE_NAME.equals(c.getName()) && c.getValue() != null && !c.getValue().isBlank()) {
                    return c.getValue();
                }
            }
        }
        return null;
    }

    private void setGuestCookie(
            HttpServletResponse response, HttpServletRequest request, String token, long maxAgeMs) {
        long effectiveMaxAgeMs = maxAgeMs > 0 ? maxAgeMs : guestAuthService.getSessionLifetimeMs();
        ResponseCookie cookie = ResponseCookie.from(GUEST_COOKIE_NAME, token)
                .httpOnly(true)
                .secure(cookieSecure || request.isSecure())
                .path("/")
                .sameSite(cookieSameSite)
                .maxAge(Duration.ofMillis(effectiveMaxAgeMs))
                .build();
        response.addHeader(HttpHeaders.SET_COOKIE, cookie.toString());
    }

    private void clearGuestCookie(HttpServletResponse response, HttpServletRequest request) {
        ResponseCookie cookie = ResponseCookie.from(GUEST_COOKIE_NAME, "")
                .httpOnly(true)
                .secure(cookieSecure || request.isSecure())
                .path("/")
                .sameSite(cookieSameSite)
                .maxAge(Duration.ZERO)
                .build();
        response.addHeader(HttpHeaders.SET_COOKIE, cookie.toString());
    }

    private String resolveClientIp(HttpServletRequest request) {
        String forwarded = request.getHeader("X-Forwarded-For");
        if (forwarded != null && !forwarded.isBlank()) {
            return forwarded.split(",")[0].trim();
        }
        return request.getRemoteAddr();
    }
}
