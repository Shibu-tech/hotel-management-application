package com.hotel.backend.controller;

import com.hotel.backend.dto.ManageSpaCategoryRequest;
import com.hotel.backend.dto.RoomServiceDtos.SpaSlotAvailabilityResponse;
import com.hotel.backend.dto.SpaCatalogResponse;
import com.hotel.backend.dto.SpaServiceDto;
import com.hotel.backend.dto.UpdateSpaAvailabilityRequest;
import com.hotel.backend.dto.UpsertSpaServiceRequest;
import com.hotel.backend.service.HotelSpaService;
import com.hotel.backend.service.RoomServiceWorkflow;
import jakarta.validation.Valid;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/hotels/{slug}")
public class HotelSpaController {

    private final HotelSpaService hotelSpaService;
    private RoomServiceWorkflow roomServiceWorkflow;

    public HotelSpaController(HotelSpaService hotelSpaService) {
        this.hotelSpaService = hotelSpaService;
    }

    @Autowired(required = false)
    public void setRoomServiceWorkflow(RoomServiceWorkflow roomServiceWorkflow) {
        this.roomServiceWorkflow = roomServiceWorkflow;
    }

    @GetMapping("/spa/services")
    @PreAuthorize("@tenantAuth.canAccessHotelBySlug(authentication, #slug)")
    public ResponseEntity<SpaCatalogResponse> listManagerServices(@PathVariable String slug) {
        return ResponseEntity.ok(hotelSpaService.getManagerCatalog(slug));
    }

    @PostMapping("/spa/services")
    @PreAuthorize("@tenantAuth.canManageHotelStaff(authentication, #slug)")
    public ResponseEntity<SpaServiceDto> createService(
            @PathVariable String slug,
            @Valid @RequestBody UpsertSpaServiceRequest request) {
        SpaServiceDto created = hotelSpaService.createService(slug, request);
        return ResponseEntity.status(HttpStatus.CREATED).body(created);
    }

    @PutMapping("/spa/services/{serviceId}")
    @PreAuthorize("@tenantAuth.canManageHotelStaff(authentication, #slug)")
    public ResponseEntity<SpaServiceDto> updateService(
            @PathVariable String slug,
            @PathVariable Long serviceId,
            @Valid @RequestBody UpsertSpaServiceRequest request) {
        return ResponseEntity.ok(hotelSpaService.updateService(slug, serviceId, request));
    }

    @PatchMapping("/spa/services/{serviceId}/availability")
    @PreAuthorize("@tenantAuth.canManageHotelStaff(authentication, #slug)")
    public ResponseEntity<SpaServiceDto> toggleAvailability(
            @PathVariable String slug,
            @PathVariable Long serviceId,
            @RequestBody(required = false) UpdateSpaAvailabilityRequest request) {
        Boolean available = request != null ? request.getAvailable() : null;
        return ResponseEntity.ok(hotelSpaService.toggleAvailability(slug, serviceId, available));
    }

    @DeleteMapping("/spa/services/{serviceId}")
    @PreAuthorize("@tenantAuth.canManageHotelStaff(authentication, #slug)")
    public ResponseEntity<Void> deleteService(
            @PathVariable String slug,
            @PathVariable Long serviceId) {
        hotelSpaService.deleteService(slug, serviceId);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/spa/categories")
    @PreAuthorize("@tenantAuth.canManageHotelStaff(authentication, #slug)")
    public ResponseEntity<SpaCatalogResponse> addCategory(
            @PathVariable String slug,
            @Valid @RequestBody ManageSpaCategoryRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(hotelSpaService.addCategory(slug, request.getName()));
    }

    @DeleteMapping("/spa/categories")
    @PreAuthorize("@tenantAuth.canManageHotelStaff(authentication, #slug)")
    public ResponseEntity<SpaCatalogResponse> deleteCategory(
            @PathVariable String slug,
            @RequestParam String name,
            @RequestParam(required = false) String reassignTo,
            @RequestParam(defaultValue = "false") boolean deleteServices) {
        return ResponseEntity.ok(hotelSpaService.deleteCategory(slug, name, reassignTo, deleteServices));
    }

    /**
     * Public non-sensitive spa menu endpoint for hotel previews and guest catalog resolution.
     */
    @GetMapping("/public-spa")
    public ResponseEntity<SpaCatalogResponse> getPublicSpaCatalog(
            @PathVariable String slug,
            @RequestParam(required = false) String roomNumber,
            @RequestParam(required = false) String roomType) {
        return ResponseEntity.ok(hotelSpaService.getGuestCatalog(slug, roomNumber, roomType));
    }

    @GetMapping("/public-spa/slots")
    public ResponseEntity<SpaSlotAvailabilityResponse> getPublicSpaSlots(
            @PathVariable String slug,
            @RequestParam(defaultValue = "today") String date,
            @RequestParam(defaultValue = "60") int durationMins,
            @RequestParam(defaultValue = "0") int femaleTherapists,
            @RequestParam(defaultValue = "0") int maleTherapists) {
        if (roomServiceWorkflow == null) {
            throw new IllegalStateException("Spa availability service is unavailable.");
        }
        return ResponseEntity.ok(roomServiceWorkflow.getPublicSpaSlotAvailability(
                slug, date, durationMins, femaleTherapists, maleTherapists));
    }
}
