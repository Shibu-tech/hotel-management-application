package com.hotel.backend.controller;

import com.hotel.backend.dto.*;
import com.hotel.backend.service.LostFoundService;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/guest-lost-found")
public class GuestLostFoundController {

    private final LostFoundService lostFoundService;

    public GuestLostFoundController(LostFoundService lostFoundService) {
        this.lostFoundService = lostFoundService;
    }

    @GetMapping
    public ResponseEntity<LostFoundOverviewResponse> getMyLostFoundOverview(
            HttpServletRequest request,
            CsrfToken csrfToken) {
        if (csrfToken != null) {
            csrfToken.getToken();
        }
        String token = extractGuestCookie(request);
        return ResponseEntity.ok(lostFoundService.getOverviewForGuest(token));
    }

    @PostMapping("/items/{id}/claim")
    public ResponseEntity<LostFoundClaimDto> claimFoundItem(
            @PathVariable Long id,
            @Valid @RequestBody(required = false) ClaimLostFoundItemRequest body,
            HttpServletRequest request) {
        String token = extractGuestCookie(request);
        LostFoundClaimDto claim = lostFoundService.claimItemForGuest(token, id, body);
        return ResponseEntity.status(HttpStatus.CREATED).body(claim);
    }

    @PostMapping("/reports")
    public ResponseEntity<GuestLostReportDto> reportLostItem(
            @Valid @RequestBody CreateGuestLostReportRequest body,
            HttpServletRequest request) {
        String token = extractGuestCookie(request);
        GuestLostReportDto created = lostFoundService.createReportForGuest(token, body);
        return ResponseEntity.status(HttpStatus.CREATED).body(created);
    }

    private String extractGuestCookie(HttpServletRequest request) {
        Cookie[] cookies = request.getCookies();
        if (cookies != null) {
            for (Cookie c : cookies) {
                if (GuestAuthController.GUEST_COOKIE_NAME.equals(c.getName())
                        && c.getValue() != null
                        && !c.getValue().isBlank()) {
                    return c.getValue();
                }
            }
        }
        return null;
    }
}
