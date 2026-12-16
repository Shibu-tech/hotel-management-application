package com.hotel.backend.controller;

import com.hotel.backend.dto.CreateGuestReminderRequest;
import com.hotel.backend.dto.GuestReminderDto;
import com.hotel.backend.dto.UpdateReminderStatusRequest;
import com.hotel.backend.service.GuestReminderService;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/guest-reminders")
public class GuestReminderController {

    private final GuestReminderService guestReminderService;

    public GuestReminderController(GuestReminderService guestReminderService) {
        this.guestReminderService = guestReminderService;
    }

    @GetMapping
    public ResponseEntity<List<GuestReminderDto>> listMyReminders(
            HttpServletRequest request,
            CsrfToken csrfToken) {
        if (csrfToken != null) {
            csrfToken.getToken();
        }
        String token = extractGuestCookie(request);
        return ResponseEntity.ok(guestReminderService.listForGuest(token));
    }

    @PostMapping
    public ResponseEntity<GuestReminderDto> createMyReminder(
            @Valid @RequestBody CreateGuestReminderRequest body,
            HttpServletRequest request) {
        String token = extractGuestCookie(request);
        GuestReminderDto created = guestReminderService.createForGuest(token, body);
        return ResponseEntity.status(HttpStatus.CREATED).body(created);
    }

    @PatchMapping("/{id}/status")
    public ResponseEntity<GuestReminderDto> updateMyReminderStatus(
            @PathVariable Long id,
            @Valid @RequestBody UpdateReminderStatusRequest body,
            HttpServletRequest request) {
        String token = extractGuestCookie(request);
        return ResponseEntity.ok(guestReminderService.updateStatusForGuest(token, id, body.getStatus()));
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> deleteMyReminder(
            @PathVariable Long id,
            HttpServletRequest request) {
        String token = extractGuestCookie(request);
        guestReminderService.deleteForGuest(token, id);
        return ResponseEntity.noContent().build();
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
