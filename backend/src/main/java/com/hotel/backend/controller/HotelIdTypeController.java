package com.hotel.backend.controller;

import com.hotel.backend.dto.CreateGuestIdTypeRequest;
import com.hotel.backend.dto.GuestIdTypeDto;
import com.hotel.backend.service.HotelIdTypeService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/hotels/{slug}/id-types")
public class HotelIdTypeController {

    private final HotelIdTypeService hotelIdTypeService;

    public HotelIdTypeController(HotelIdTypeService hotelIdTypeService) {
        this.hotelIdTypeService = hotelIdTypeService;
    }

    @GetMapping
    @PreAuthorize("@tenantAuth.canReadRooms(authentication, #slug)")
    public ResponseEntity<List<GuestIdTypeDto>> list(@PathVariable String slug) {
        return ResponseEntity.ok(hotelIdTypeService.list(slug));
    }

    @PostMapping
    @PreAuthorize("@tenantAuth.canManageRooms(authentication, #slug)")
    public ResponseEntity<GuestIdTypeDto> add(
            @PathVariable String slug,
            @Valid @RequestBody CreateGuestIdTypeRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(hotelIdTypeService.add(slug, request));
    }

    @DeleteMapping("/{id}")
    @PreAuthorize("@tenantAuth.canManageRooms(authentication, #slug)")
    public ResponseEntity<Void> delete(
            @PathVariable String slug,
            @PathVariable Long id) {
        hotelIdTypeService.delete(slug, id);
        return ResponseEntity.noContent().build();
    }
}
