package com.hotel.backend.security;

import com.hotel.backend.dto.GuestSessionResponse;
import com.hotel.backend.model.Role;
import com.hotel.backend.model.ServiceKey;
import com.hotel.backend.service.GuestAuthService;
import com.hotel.backend.service.ServiceVisibilityService;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.HttpMethod;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.HandlerInterceptor;

/**
 * Dynamic backend route guard enforcing Super Admin (global + per-hotel) and General Manager
 * service visibility toggles across staff and guest endpoints.
 */
@Component
public class ServiceAccessInterceptor implements HandlerInterceptor {

    private static final String GUEST_COOKIE_NAME = "hotel_guest_token";

    private final ServiceVisibilityService serviceVisibilityService;
    private final GuestAuthService guestAuthService;

    public ServiceAccessInterceptor(
            ServiceVisibilityService serviceVisibilityService,
            GuestAuthService guestAuthService) {
        this.serviceVisibilityService = serviceVisibilityService;
        this.guestAuthService = guestAuthService;
    }

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
        if (HttpMethod.OPTIONS.matches(request.getMethod())) {
            return true;
        }

        String path = extractNormalizedPath(request);
        if (path == null || path.isEmpty()) {
            return true;
        }

        if (path.startsWith("/api/hotels/")) {
            return handleHotelScopedPath(path, request);
        }

        ServiceKey guestService = resolveGuestPathService(path);
        if (guestService != null) {
            String token = extractGuestCookie(request);
            if (token == null) {
                return true;
            }
            GuestSessionResponse session;
            try {
                session = guestAuthService.verifyGuestSession(token);
            } catch (RuntimeException ex) {
                // Let the controller handle expired/invalid guest sessions with HTTP 401
                return true;
            }
            serviceVisibilityService.assertServiceEnabled(session.getHotelId(), guestService);
        }

        return true;
    }

    private boolean handleHotelScopedPath(String path, HttpServletRequest request) {
        String remainder = path.substring("/api/hotels/".length());
        int slashIdx = remainder.indexOf('/');
        if (slashIdx <= 0) {
            return true;
        }
        String slug = remainder.substring(0, slashIdx);
        if ("public-list".equalsIgnoreCase(slug)) {
            return true;
        }
        String subPath = remainder.substring(slashIdx);

        if (subPath.equals("/services") || subPath.startsWith("/services/")
                || subPath.equals("/public") || subPath.startsWith("/public/")) {
            return true;
        }

        ServiceKey required = resolveHotelSubpathService(subPath, request);
        if (required == null) {
            return true;
        }

        // Preserve strict tenant authorization before exposing a property's service toggle status
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth != null && auth.getPrincipal() instanceof AuthenticatedUserPrincipal principal) {
            if (principal.getRole() != Role.ADMIN
                    && principal.getHotelSlug() != null
                    && !principal.getHotelSlug().equalsIgnoreCase(slug)) {
                return true;
            }
        }

        serviceVisibilityService.assertServiceEnabledBySlug(slug, required);
        return true;
    }

    private ServiceKey resolveHotelSubpathService(String subPath, HttpServletRequest request) {
        if (matchesPrefix(subPath, "/orders")) {
            // Allow Front Desk folio billing lookups by room number even if live Dining ordering is paused
            if (HttpMethod.GET.matches(request.getMethod())) {
                String roomNumber = request.getParameter("roomNumber");
                if (roomNumber != null && !roomNumber.isBlank()) {
                    return null;
                }
            }
            return ServiceKey.DINING;
        }
        if (matchesPrefix(subPath, "/dishes")) {
            return ServiceKey.DINING;
        }
        if (matchesPrefix(subPath, "/room-service")) {
            return ServiceKey.ROOM_SERVICE;
        }
        if (matchesPrefix(subPath, "/maintenance-issues")) {
            return ServiceKey.MAINTENANCE;
        }
        if (matchesPrefix(subPath, "/front-desk-requests") || matchesPrefix(subPath, "/request-categories")) {
            return ServiceKey.FRONT_DESK_REQUEST;
        }
        if (matchesPrefix(subPath, "/reminders")) {
            return ServiceKey.REMINDER;
        }
        if (matchesPrefix(subPath, "/lost-found")) {
            return ServiceKey.LOST_AND_FOUND;
        }
        if (matchesPrefix(subPath, "/sla")) {
            return ServiceKey.SLA_MONITOR;
        }
        if (subPath.startsWith("/rooms/") && subPath.endsWith("/dnd")) {
            return ServiceKey.DND;
        }
        return null;
    }

    private ServiceKey resolveGuestPathService(String path) {
        if (matchesPrefix(path, "/api/guest-auth/orders")) {
            return ServiceKey.DINING;
        }
        if (matchesPrefix(path, "/api/guest-auth/room-service") && !path.equals("/api/guest-auth/room-service/folio")) {
            return ServiceKey.ROOM_SERVICE;
        }
        if (matchesPrefix(path, "/api/guest-auth/maintenance-issues")) {
            return ServiceKey.MAINTENANCE;
        }
        if (matchesPrefix(path, "/api/guest-auth/front-desk-requests")
                || matchesPrefix(path, "/api/guest-auth/request-categories")) {
            return ServiceKey.FRONT_DESK_REQUEST;
        }
        if (matchesPrefix(path, "/api/guest-reminders")) {
            return ServiceKey.REMINDER;
        }
        if (matchesPrefix(path, "/api/guest-lost-found")) {
            return ServiceKey.LOST_AND_FOUND;
        }
        if (matchesPrefix(path, "/api/guest-auth/dnd")) {
            return ServiceKey.DND;
        }
        if (matchesPrefix(path, "/api/v1/guest/help") || matchesPrefix(path, "/api/guest-auth/assistant")) {
            return ServiceKey.AI_ASSISTANT;
        }
        return null;
    }

    private static boolean matchesPrefix(String path, String prefix) {
        return path.equals(prefix) || path.startsWith(prefix + "/");
    }

    private static String extractNormalizedPath(HttpServletRequest request) {
        String uri = request.getRequestURI();
        if (uri == null) return null;
        String contextPath = request.getContextPath();
        if (contextPath != null && !contextPath.isEmpty() && uri.startsWith(contextPath)) {
            uri = uri.substring(contextPath.length());
        }
        return uri;
    }

    private static String extractGuestCookie(HttpServletRequest request) {
        Cookie[] cookies = request.getCookies();
        if (cookies == null) return null;
        for (Cookie cookie : cookies) {
            if (GUEST_COOKIE_NAME.equals(cookie.getName())
                    && cookie.getValue() != null
                    && !cookie.getValue().isBlank()) {
                return cookie.getValue();
            }
        }
        return null;
    }
}
