package com.hotel.backend.controller;

import com.hotel.backend.dto.CreateGuestOrderRequest;
import com.hotel.backend.dto.GuestOrderDto;
import com.hotel.backend.service.GuestOrderService;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
public class GuestOrderController {

    private final GuestOrderService guestOrderService;

    public GuestOrderController(GuestOrderService guestOrderService) {
        this.guestOrderService = guestOrderService;
    }

    @GetMapping("/api/guest-auth/orders")
    public ResponseEntity<List<GuestOrderDto>> getMyActiveOrders(HttpServletRequest httpRequest) {
        String token = extractGuestCookie(httpRequest);
        return ResponseEntity.ok(guestOrderService.getActiveOrdersForGuest(token));
    }

    @PostMapping("/api/guest-auth/orders")
    public ResponseEntity<GuestOrderDto> placeMyOrder(
            HttpServletRequest httpRequest,
            @Valid @RequestBody CreateGuestOrderRequest request) {
        String token = extractGuestCookie(httpRequest);
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(guestOrderService.placeOrderForGuest(token, request));
    }

    @GetMapping("/api/hotels/{slug}/orders")
    @PreAuthorize("@tenantAuth.canReadRooms(authentication, #slug)")
    public ResponseEntity<List<GuestOrderDto>> getHotelOrders(
            @PathVariable String slug,
            @RequestParam(name = "roomNumber", required = false) String roomNumber,
            @RequestParam(name = "activeOnly", required = false, defaultValue = "false") boolean activeOnly) {
        return ResponseEntity.ok(guestOrderService.getOrdersForHotel(slug, roomNumber, activeOnly));
    }

    @PostMapping("/api/hotels/{slug}/orders")
    @PreAuthorize("@tenantAuth.canManageRooms(authentication, #slug)")
    public ResponseEntity<GuestOrderDto> placeOrderForRoom(
            @PathVariable String slug,
            @Valid @RequestBody CreateGuestOrderRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(guestOrderService.placeOrderForHotelRoom(slug, request));
    }

    @PatchMapping("/api/hotels/{slug}/orders/{orderId}/status")
    @PreAuthorize("@tenantAuth.canAccessHotelBySlug(authentication, #slug)")
    public ResponseEntity<GuestOrderDto> updateOrderStatus(
            @PathVariable String slug,
            @PathVariable Long orderId,
            @RequestBody Map<String, String> payload) {
        String status = payload != null ? payload.get("status") : null;
        return ResponseEntity.ok(guestOrderService.updateOrderStatus(slug, orderId, status));
    }

    private String extractGuestCookie(HttpServletRequest request) {
        Cookie[] cookies = request.getCookies();
        if (cookies == null) {
            return null;
        }
        for (Cookie cookie : cookies) {
            if (GuestAuthController.GUEST_COOKIE_NAME.equals(cookie.getName())) {
                return cookie.getValue();
            }
        }
        return null;
    }
}
