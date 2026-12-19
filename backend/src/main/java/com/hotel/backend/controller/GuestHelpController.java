package com.hotel.backend.controller;

import com.hotel.backend.dto.GuestSessionResponse;
import com.hotel.backend.model.ServiceKey;
import com.hotel.backend.service.GuestAuthService;
import com.hotel.backend.service.ServiceVisibilityService;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

/**
 * Enforces guest session authentication and hierarchical AI_ASSISTANT service visibility
 * on all Guest Portal AI Assistant / guided help endpoints.
 */
@RestController
public class GuestHelpController {

    private static final String GUEST_COOKIE_NAME = "hotel_guest_token";

    private final GuestAuthService guestAuthService;
    private final ServiceVisibilityService serviceVisibilityService;

    public GuestHelpController(
            GuestAuthService guestAuthService,
            ServiceVisibilityService serviceVisibilityService) {
        this.guestAuthService = guestAuthService;
        this.serviceVisibilityService = serviceVisibilityService;
    }

    @GetMapping("/api/v1/guest/help/flows/{nodeId}")
    public ResponseEntity<Map<String, Object>> getFlowNode(
            @PathVariable String nodeId,
            HttpServletRequest request) {
        requireAiAssistantAccess(request);
        return ResponseEntity.ok(Map.of("success", false, "nodeId", nodeId));
    }

    @PostMapping({"/api/v1/guest/help/resolve", "/api/guest-auth/assistant/resolve"})
    public ResponseEntity<Map<String, Object>> resolveHelpQuery(
            @RequestBody(required = false) Map<String, Object> body,
            HttpServletRequest request) {
        requireAiAssistantAccess(request);
        return ResponseEntity.ok(Map.of("success", false));
    }

    @PostMapping("/api/v1/guest/help/feedback")
    public ResponseEntity<Map<String, Object>> submitFeedback(
            @RequestBody(required = false) Map<String, Object> body,
            HttpServletRequest request) {
        requireAiAssistantAccess(request);
        return ResponseEntity.ok(Map.of("success", true));
    }

    private void requireAiAssistantAccess(HttpServletRequest request) {
        String token = extractGuestCookie(request);
        GuestSessionResponse session = guestAuthService.verifyGuestSession(token);
        serviceVisibilityService.assertServiceEnabled(session.getHotelId(), ServiceKey.AI_ASSISTANT);
    }

    private static String extractGuestCookie(HttpServletRequest request) {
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
}
