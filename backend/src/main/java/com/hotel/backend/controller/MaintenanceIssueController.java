package com.hotel.backend.controller;

import com.hotel.backend.dto.CreateMaintenanceIssueRequest;
import com.hotel.backend.dto.MaintenanceIssueDto;
import com.hotel.backend.security.AuthenticatedUserPrincipal;
import com.hotel.backend.service.MaintenanceIssueService;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
public class MaintenanceIssueController {

    private final MaintenanceIssueService maintenanceIssueService;

    public MaintenanceIssueController(MaintenanceIssueService maintenanceIssueService) {
        this.maintenanceIssueService = maintenanceIssueService;
    }

    @GetMapping("/api/guest-auth/maintenance-issues")
    public ResponseEntity<List<MaintenanceIssueDto>> getMyActiveIssues(HttpServletRequest httpRequest) {
        String token = extractGuestCookie(httpRequest);
        return ResponseEntity.ok(maintenanceIssueService.getActiveIssuesForGuest(token));
    }

    @PostMapping("/api/guest-auth/maintenance-issues")
    public ResponseEntity<MaintenanceIssueDto> createMyIssue(
            HttpServletRequest httpRequest,
            @Valid @RequestBody CreateMaintenanceIssueRequest request) {
        String token = extractGuestCookie(httpRequest);
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(maintenanceIssueService.createIssueForGuest(token, request));
    }

    @GetMapping("/api/hotels/{slug}/maintenance-issues")
    @PreAuthorize("@tenantAuth.canReadRooms(authentication, #slug)")
    public ResponseEntity<List<MaintenanceIssueDto>> getHotelIssues(
            @PathVariable String slug,
            @RequestParam(name = "assignedOnly", required = false, defaultValue = "false") boolean assignedOnly,
            @AuthenticationPrincipal AuthenticatedUserPrincipal principal) {
        return ResponseEntity.ok(maintenanceIssueService.getIssuesForHotel(slug, assignedOnly, principal));
    }

    @PostMapping("/api/hotels/{slug}/maintenance-issues")
    @PreAuthorize("@tenantAuth.canManageRooms(authentication, #slug)")
    public ResponseEntity<MaintenanceIssueDto> createHotelRoomIssue(
            @PathVariable String slug,
            @Valid @RequestBody CreateMaintenanceIssueRequest request,
            @AuthenticationPrincipal AuthenticatedUserPrincipal principal) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(maintenanceIssueService.createIssueForHotelRoom(slug, request, principal));
    }

    @PatchMapping("/api/hotels/{slug}/maintenance-issues/{issueId}/assign")
    @PreAuthorize("@tenantAuth.canManageRooms(authentication, #slug)")
    public ResponseEntity<MaintenanceIssueDto> assignIssue(
            @PathVariable String slug,
            @PathVariable Long issueId,
            @RequestBody Map<String, Object> payload,
            @AuthenticationPrincipal AuthenticatedUserPrincipal principal) {
        Long assigneeId = null;
        if (payload != null && payload.get("assigneeId") instanceof Number num) {
            assigneeId = num.longValue();
        }
        String note = payload != null && payload.get("note") != null ? String.valueOf(payload.get("note")) : null;
        return ResponseEntity.ok(maintenanceIssueService.assignIssue(slug, issueId, assigneeId, note, principal));
    }

    @PatchMapping("/api/hotels/{slug}/maintenance-issues/{issueId}/status")
    @PreAuthorize("@tenantAuth.canReadRooms(authentication, #slug)")
    public ResponseEntity<MaintenanceIssueDto> updateIssueStatus(
            @PathVariable String slug,
            @PathVariable Long issueId,
            @RequestBody Map<String, String> payload,
            @AuthenticationPrincipal AuthenticatedUserPrincipal principal) {
        String status = payload != null ? payload.get("status") : null;
        String note = payload != null ? payload.get("note") : null;
        String photoUrl = payload != null ? payload.get("photoUrl") : null;
        return ResponseEntity.ok(maintenanceIssueService.updateIssueStatus(slug, issueId, status, note, photoUrl, principal));
    }

    @PatchMapping("/api/hotels/{slug}/maintenance-issues/{issueId}/priority")
    @PreAuthorize("@tenantAuth.canManageRooms(authentication, #slug)")
    public ResponseEntity<MaintenanceIssueDto> updateIssuePriority(
            @PathVariable String slug,
            @PathVariable Long issueId,
            @RequestBody Map<String, String> payload,
            @AuthenticationPrincipal AuthenticatedUserPrincipal principal) {
        String priority = payload != null ? payload.get("priority") : null;
        return ResponseEntity.ok(maintenanceIssueService.updateIssuePriority(slug, issueId, priority, principal));
    }

    @PostMapping("/api/hotels/{slug}/maintenance-issues/{issueId}/reassign-request")
    @PreAuthorize("@tenantAuth.canReadRooms(authentication, #slug)")
    public ResponseEntity<MaintenanceIssueDto> requestReassignment(
            @PathVariable String slug,
            @PathVariable Long issueId,
            @RequestBody Map<String, String> payload,
            @AuthenticationPrincipal AuthenticatedUserPrincipal principal) {
        String reason = payload != null ? payload.get("reason") : null;
        return ResponseEntity.ok(maintenanceIssueService.requestReassignment(slug, issueId, reason, principal));
    }

    @PostMapping("/api/hotels/{slug}/maintenance-issues/{issueId}/reassign")
    @PreAuthorize("@tenantAuth.canManageRooms(authentication, #slug)")
    public ResponseEntity<MaintenanceIssueDto> reassignIssue(
            @PathVariable String slug,
            @PathVariable Long issueId,
            @RequestBody Map<String, Object> payload,
            @AuthenticationPrincipal AuthenticatedUserPrincipal principal) {
        Long assigneeId = null;
        if (payload != null && payload.get("assigneeId") instanceof Number num) {
            assigneeId = num.longValue();
        }
        String note = payload != null && payload.get("note") != null ? String.valueOf(payload.get("note")) : null;
        return ResponseEntity.ok(maintenanceIssueService.reassignIssue(slug, issueId, assigneeId, note, principal));
    }

    @GetMapping("/api/hotels/{slug}/public/maintenance-categories")
    public ResponseEntity<List<Map<String, Object>>> getPublicCategories(@PathVariable String slug) {
        return ResponseEntity.ok(maintenanceIssueService.listCategoriesForHotel(slug));
    }

    @GetMapping("/api/guest-auth/maintenance-categories")
    public ResponseEntity<List<Map<String, Object>>> getGuestCategories(HttpServletRequest httpRequest) {
        String token = extractGuestCookie(httpRequest);
        return ResponseEntity.ok(maintenanceIssueService.listCategoriesForGuest(token));
    }

    @GetMapping("/api/hotels/{slug}/maintenance-categories")
    @PreAuthorize("@tenantAuth.canReadRooms(authentication, #slug)")
    public ResponseEntity<List<Map<String, Object>>> getHotelCategories(@PathVariable String slug) {
        return ResponseEntity.ok(maintenanceIssueService.listCategoriesForHotel(slug));
    }

    @PostMapping("/api/hotels/{slug}/maintenance-categories")
    @PreAuthorize("@tenantAuth.canManageRooms(authentication, #slug)")
    public ResponseEntity<Map<String, Object>> addHotelCategory(
            @PathVariable String slug,
            @RequestBody Map<String, String> payload) {
        String name = payload != null ? payload.get("name") : null;
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(maintenanceIssueService.addCategory(slug, name));
    }

    @DeleteMapping("/api/hotels/{slug}/maintenance-categories/{id}")
    @PreAuthorize("@tenantAuth.canManageRooms(authentication, #slug)")
    public ResponseEntity<Void> deleteHotelCategory(
            @PathVariable String slug,
            @PathVariable Long id) {
        maintenanceIssueService.deleteCategory(slug, id);
        return ResponseEntity.noContent().build();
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
