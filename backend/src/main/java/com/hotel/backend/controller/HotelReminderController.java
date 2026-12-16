package com.hotel.backend.controller;

import com.hotel.backend.dto.CreateGuestReminderRequest;
import com.hotel.backend.dto.GuestReminderDto;
import com.hotel.backend.dto.UpdateGuestReminderRequest;
import com.hotel.backend.dto.UpdateReminderStatusRequest;
import com.hotel.backend.service.GuestReminderService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/hotels/{slug}/reminders")
public class HotelReminderController {

    private final GuestReminderService guestReminderService;

    public HotelReminderController(GuestReminderService guestReminderService) {
        this.guestReminderService = guestReminderService;
    }

    @GetMapping
    @PreAuthorize("@tenantAuth.canReadRooms(authentication, #slug)")
    public ResponseEntity<List<GuestReminderDto>> listHotelReminders(@PathVariable String slug) {
        return ResponseEntity.ok(guestReminderService.listForHotel(slug));
    }

    @PostMapping
    @PreAuthorize("@tenantAuth.canManageRooms(authentication, #slug)")
    public ResponseEntity<GuestReminderDto> createHotelReminder(
            @PathVariable String slug,
            @Valid @RequestBody CreateGuestReminderRequest body) {
        GuestReminderDto created = guestReminderService.createForHotel(slug, body);
        return ResponseEntity.status(HttpStatus.CREATED).body(created);
    }

    @PatchMapping("/{id}")
    @PreAuthorize("@tenantAuth.canManageRooms(authentication, #slug)")
    public ResponseEntity<GuestReminderDto> updateHotelReminder(
            @PathVariable String slug,
            @PathVariable Long id,
            @Valid @RequestBody UpdateGuestReminderRequest body) {
        return ResponseEntity.ok(guestReminderService.updateForHotel(slug, id, body));
    }

    @PatchMapping("/{id}/status")
    @PreAuthorize("@tenantAuth.canManageRooms(authentication, #slug)")
    public ResponseEntity<GuestReminderDto> updateHotelReminderStatus(
            @PathVariable String slug,
            @PathVariable Long id,
            @Valid @RequestBody UpdateReminderStatusRequest body) {
        return ResponseEntity.ok(guestReminderService.updateStatusForHotel(slug, id, body.getStatus()));
    }

    @DeleteMapping("/{id}")
    @PreAuthorize("@tenantAuth.canManageRooms(authentication, #slug)")
    public ResponseEntity<Void> deleteHotelReminder(
            @PathVariable String slug,
            @PathVariable Long id) {
        guestReminderService.deleteForHotel(slug, id);
        return ResponseEntity.noContent().build();
    }
}
