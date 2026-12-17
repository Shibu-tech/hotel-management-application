package com.hotel.backend.controller;

import com.hotel.backend.dto.ServiceVisibilityDtos.*;
import com.hotel.backend.security.AuthenticatedUserPrincipal;
import com.hotel.backend.service.ServiceVisibilityService;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
public class ServiceVisibilityController {

    private final ServiceVisibilityService serviceVisibilityService;

    public ServiceVisibilityController(ServiceVisibilityService serviceVisibilityService) {
        this.serviceVisibilityService = serviceVisibilityService;
    }

    // -------------------------------------------------------------------------
    // SUPER ADMIN GLOBAL & HOTEL ASSIGNMENT APIS
    // -------------------------------------------------------------------------

    @GetMapping("/api/admin/services/global")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<List<PlatformServiceDto>> getGlobalServices() {
        return ResponseEntity.ok(serviceVisibilityService.getGlobalServicesForAdmin());
    }

    @PatchMapping("/api/admin/services/global/{serviceKey}")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<PlatformServiceDto> toggleGlobalService(
            @PathVariable String serviceKey,
            @Valid @RequestBody ToggleServiceRequest req,
            @AuthenticationPrincipal AuthenticatedUserPrincipal principal) {
        String actor = principal != null ? principal.getEmail() : "Super Admin";
        return ResponseEntity.ok(serviceVisibilityService.setGlobalServiceEnabled(serviceKey, req.enabled(), actor));
    }

    @GetMapping("/api/admin/services/hotels/{hotelId}")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<List<HotelServiceControlDto>> getHotelServicesForAdmin(@PathVariable Long hotelId) {
        return ResponseEntity.ok(serviceVisibilityService.getHotelServicesForAdmin(hotelId));
    }

    @PatchMapping("/api/admin/services/hotels/{hotelId}/{serviceKey}")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<HotelServiceControlDto> assignHotelService(
            @PathVariable Long hotelId,
            @PathVariable String serviceKey,
            @Valid @RequestBody AssignHotelServiceRequest req,
            @AuthenticationPrincipal AuthenticatedUserPrincipal principal) {
        String actor = principal != null ? principal.getEmail() : "Super Admin";
        return ResponseEntity.ok(
                serviceVisibilityService.setHotelSuperAdminAllowed(hotelId, serviceKey, req.allowed(), actor));
    }

    @PutMapping("/api/admin/services/hotels/{hotelId}")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<List<HotelServiceControlDto>> bulkAssignHotelServices(
            @PathVariable Long hotelId,
            @Valid @RequestBody BulkAssignHotelServicesRequest req,
            @AuthenticationPrincipal AuthenticatedUserPrincipal principal) {
        String actor = principal != null ? principal.getEmail() : "Super Admin";
        return ResponseEntity.ok(
                serviceVisibilityService.bulkAssignHotelServices(hotelId, req.allowedServiceKeys(), actor));
    }

    // -------------------------------------------------------------------------
    // GENERAL MANAGER HOTEL-SCOPED SERVICE TOGGLES
    // -------------------------------------------------------------------------

    @GetMapping("/api/hotels/{slug}/services")
    @PreAuthorize("hasAnyRole('GENERAL_MANAGER', 'ADMIN')")
    public ResponseEntity<List<HotelServiceControlDto>> getHotelServicesForGm(
            @PathVariable String slug,
            @AuthenticationPrincipal AuthenticatedUserPrincipal principal) {
        return ResponseEntity.ok(serviceVisibilityService.getHotelServicesForGm(slug, principal));
    }

    @PatchMapping("/api/hotels/{slug}/services/{serviceKey}")
    @PreAuthorize("hasAnyRole('GENERAL_MANAGER', 'ADMIN')")
    public ResponseEntity<HotelServiceControlDto> toggleHotelServiceForGm(
            @PathVariable String slug,
            @PathVariable String serviceKey,
            @Valid @RequestBody ToggleServiceRequest req,
            @AuthenticationPrincipal AuthenticatedUserPrincipal principal) {
        return ResponseEntity.ok(
                serviceVisibilityService.setHotelGmEnabled(slug, serviceKey, req.enabled(), principal));
    }

    // -------------------------------------------------------------------------
    // DYNAMIC PORTAL CASCADE RESOLUTION (STAFF & GUEST PUBLIC)
    // -------------------------------------------------------------------------

    @GetMapping("/api/hotels/{slug}/services/effective")
    @PreAuthorize("isAuthenticated()")
    public ResponseEntity<EffectiveServicesResponse> getEffectiveHotelServices(
            @PathVariable String slug,
            @AuthenticationPrincipal AuthenticatedUserPrincipal principal) {
        return ResponseEntity.ok(serviceVisibilityService.getEffectiveServicesForStaff(slug, principal));
    }

    @GetMapping("/api/hotels/{slug}/public/services")
    public ResponseEntity<EffectiveServicesResponse> getPublicHotelServices(@PathVariable String slug) {
        return ResponseEntity.ok(serviceVisibilityService.getPublicEffectiveServices(slug));
    }
}
