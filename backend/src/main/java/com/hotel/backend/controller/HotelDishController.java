package com.hotel.backend.controller;

import com.hotel.backend.dto.CreateDishRequest;
import com.hotel.backend.dto.DishDto;
import com.hotel.backend.dto.UpdateDishRequest;
import com.hotel.backend.security.AuthenticatedUserPrincipal;
import com.hotel.backend.service.HotelDishService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/hotels/{slug}/dishes")
public class HotelDishController {

    private final HotelDishService dishService;

    public HotelDishController(HotelDishService dishService) {
        this.dishService = dishService;
    }

    @GetMapping
    public ResponseEntity<List<DishDto>> listDishes(
            @PathVariable String slug,
            @RequestParam(name = "availableOnly", required = false, defaultValue = "false") boolean availableOnly) {
        return ResponseEntity.ok(dishService.listDishes(slug, availableOnly));
    }

    @GetMapping("/gst")
    public ResponseEntity<Map<String, BigDecimal>> getDiningGst(@PathVariable String slug) {
        return ResponseEntity.ok(Map.of("gstPercent", dishService.getDiningGstPercent(slug)));
    }

    @PutMapping("/gst")
    @PreAuthorize("@tenantAuth.canManageDishes(authentication, #slug)")
    public ResponseEntity<Map<String, BigDecimal>> updateDiningGst(
            @PathVariable String slug,
            @RequestBody Map<String, Object> payload) {
        Object raw = payload != null ? payload.get("gstPercent") : null;
        BigDecimal gstPercent = null;
        if (raw != null && !String.valueOf(raw).isBlank()) {
            try {
                gstPercent = new BigDecimal(String.valueOf(raw).trim());
            } catch (NumberFormatException ex) {
                throw new IllegalArgumentException("Invalid dining GST percentage value.");
            }
        }
        return ResponseEntity.ok(Map.of("gstPercent", dishService.updateDiningGstPercent(slug, gstPercent)));
    }

    @PostMapping
    @PreAuthorize("@tenantAuth.canManageDishes(authentication, #slug)")
    public ResponseEntity<DishDto> createDish(
            @PathVariable String slug,
            @Valid @RequestBody CreateDishRequest request,
            Authentication authentication) {
        String createdBy = resolveActorEmail(authentication);
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(dishService.createDish(slug, request, createdBy));
    }

    @PutMapping("/{dishId}")
    @PreAuthorize("@tenantAuth.canManageDishes(authentication, #slug)")
    public ResponseEntity<DishDto> updateDish(
            @PathVariable String slug,
            @PathVariable Long dishId,
            @Valid @RequestBody UpdateDishRequest request) {
        return ResponseEntity.ok(dishService.updateDish(slug, dishId, request));
    }

    @PatchMapping("/{dishId}/availability")
    @PreAuthorize("@tenantAuth.canManageDishes(authentication, #slug)")
    public ResponseEntity<DishDto> toggleAvailability(
            @PathVariable String slug,
            @PathVariable Long dishId) {
        return ResponseEntity.ok(dishService.toggleAvailability(slug, dishId));
    }

    @DeleteMapping("/{dishId}")
    @PreAuthorize("@tenantAuth.canManageDishes(authentication, #slug)")
    public ResponseEntity<Void> deleteDish(
            @PathVariable String slug,
            @PathVariable Long dishId) {
        dishService.deleteDish(slug, dishId);
        return ResponseEntity.noContent().build();
    }

    private String resolveActorEmail(Authentication authentication) {
        if (authentication != null && authentication.getPrincipal() instanceof AuthenticatedUserPrincipal p) {
            return p.getEmail();
        }
        return authentication != null ? authentication.getName() : null;
    }
}
