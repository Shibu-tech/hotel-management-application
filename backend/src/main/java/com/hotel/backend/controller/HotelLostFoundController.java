package com.hotel.backend.controller;

import com.hotel.backend.dto.*;
import com.hotel.backend.service.LostFoundService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/hotels/{slug}/lost-found")
public class HotelLostFoundController {

    private final LostFoundService lostFoundService;

    public HotelLostFoundController(LostFoundService lostFoundService) {
        this.lostFoundService = lostFoundService;
    }

    @GetMapping
    @PreAuthorize("@tenantAuth.canReadRooms(authentication, #slug)")
    public ResponseEntity<LostFoundOverviewResponse> getHotelLostFound(@PathVariable String slug) {
        return ResponseEntity.ok(lostFoundService.getOverviewForHotel(slug));
    }

    @PostMapping("/items")
    @PreAuthorize("@tenantAuth.canManageRooms(authentication, #slug)")
    public ResponseEntity<LostFoundItemDto> createFoundItem(
            @PathVariable String slug,
            @Valid @RequestBody CreateLostFoundItemRequest body) {
        LostFoundItemDto created = lostFoundService.createItemForHotel(slug, body);
        return ResponseEntity.status(HttpStatus.CREATED).body(created);
    }

    @PatchMapping("/items/{id}/status")
    @PreAuthorize("@tenantAuth.canManageRooms(authentication, #slug)")
    public ResponseEntity<LostFoundItemDto> updateFoundItemStatus(
            @PathVariable String slug,
            @PathVariable Long id,
            @Valid @RequestBody UpdateLostFoundItemStatusRequest body) {
        return ResponseEntity.ok(lostFoundService.updateItemStatusForHotel(slug, id, body.getLifecycleStatus()));
    }

    @DeleteMapping("/items/{id}")
    @PreAuthorize("@tenantAuth.canManageRooms(authentication, #slug)")
    public ResponseEntity<Void> deleteFoundItem(
            @PathVariable String slug,
            @PathVariable Long id) {
        lostFoundService.deleteItemForHotel(slug, id);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/claims/{claimId}/release")
    @PreAuthorize("@tenantAuth.canManageRooms(authentication, #slug)")
    public ResponseEntity<LostFoundClaimDto> releaseClaim(
            @PathVariable String slug,
            @PathVariable Long claimId) {
        return ResponseEntity.ok(lostFoundService.releaseClaimForHotel(slug, claimId));
    }

    @PostMapping("/reports")
    @PreAuthorize("@tenantAuth.canManageRooms(authentication, #slug)")
    public ResponseEntity<GuestLostReportDto> createLostReport(
            @PathVariable String slug,
            @Valid @RequestBody CreateHotelLostReportRequest body) {
        GuestLostReportDto created = lostFoundService.createReportForHotel(slug, body);
        return ResponseEntity.status(HttpStatus.CREATED).body(created);
    }

    @PatchMapping("/reports/{reportId}")
    @PreAuthorize("@tenantAuth.canManageRooms(authentication, #slug)")
    public ResponseEntity<GuestLostReportDto> updateLostReport(
            @PathVariable String slug,
            @PathVariable Long reportId,
            @Valid @RequestBody UpdateGuestLostReportRequest body) {
        return ResponseEntity.ok(lostFoundService.updateReportForHotel(slug, reportId, body));
    }

    @DeleteMapping("/reports/{reportId}")
    @PreAuthorize("@tenantAuth.canManageRooms(authentication, #slug)")
    public ResponseEntity<Void> deleteLostReport(
            @PathVariable String slug,
            @PathVariable Long reportId) {
        lostFoundService.deleteReportForHotel(slug, reportId);
        return ResponseEntity.noContent().build();
    }
}
