package com.hotel.backend.controller;

import com.hotel.backend.dto.FrontDeskNotificationDtos.NotificationDto;
import com.hotel.backend.service.FrontDeskNotificationService;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api")
public class FrontDeskNotificationController {

    private final FrontDeskNotificationService notificationService;

    public FrontDeskNotificationController(FrontDeskNotificationService notificationService) {
        this.notificationService = notificationService;
    }

    @GetMapping("/hotels/{slug}/notifications")
    @PreAuthorize("@tenantAuth.canReadRooms(authentication, #slug)")
    public ResponseEntity<List<NotificationDto>> listUnreadNotifications(@PathVariable String slug) {
        return ResponseEntity.ok(notificationService.listUnreadForHotel(slug));
    }

    @PostMapping("/hotels/{slug}/notifications/{id}/read")
    @PreAuthorize("@tenantAuth.canManageRooms(authentication, #slug)")
    public ResponseEntity<Void> markNotificationRead(
            @PathVariable String slug,
            @PathVariable Long id) {
        notificationService.markRead(slug, id);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/hotels/{slug}/notifications/read-all")
    @PreAuthorize("@tenantAuth.canManageRooms(authentication, #slug)")
    public ResponseEntity<Void> markAllNotificationsRead(@PathVariable String slug) {
        notificationService.markAllRead(slug);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/hotels/{slug}/notifications/read-section")
    @PreAuthorize("@tenantAuth.canManageRooms(authentication, #slug)")
    public ResponseEntity<Void> markSectionNotificationsRead(
            @PathVariable String slug,
            @RequestParam("tab") String tab) {
        notificationService.markSectionRead(slug, tab);
        return ResponseEntity.noContent().build();
    }
}
