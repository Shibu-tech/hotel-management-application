package com.hotel.backend.controller;

import com.hotel.backend.dto.CreateRoomTypeRequest;
import com.hotel.backend.dto.RoomTypeDto;
import com.hotel.backend.dto.UpdateRoomTypeRequest;
import com.hotel.backend.service.HotelRoomTypeService;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/hotels/{slug}/room-types")
public class HotelRoomTypeController {

    private final HotelRoomTypeService hotelRoomTypeService;

    public HotelRoomTypeController(HotelRoomTypeService hotelRoomTypeService) {
        this.hotelRoomTypeService = hotelRoomTypeService;
    }

    @GetMapping
    @PreAuthorize("@tenantAuth.canReadRooms(authentication, #slug)")
    public ResponseEntity<List<RoomTypeDto>> list(@PathVariable String slug) {
        return ResponseEntity.ok(hotelRoomTypeService.list(slug));
    }

    @PostMapping
    @PreAuthorize("@tenantAuth.canManageInventory(authentication, #slug)")
    public ResponseEntity<RoomTypeDto> add(
            @PathVariable String slug,
            @RequestBody CreateRoomTypeRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(hotelRoomTypeService.add(slug, request));
    }

    @PutMapping("/{tag}")
    @PreAuthorize("@tenantAuth.canManageInventory(authentication, #slug)")
    public ResponseEntity<RoomTypeDto> updatePrice(
            @PathVariable String slug,
            @PathVariable String tag,
            @RequestBody UpdateRoomTypeRequest request) {
        return ResponseEntity.ok(hotelRoomTypeService.updatePrice(slug, tag, request));
    }

    @DeleteMapping("/{tag}")
    @PreAuthorize("@tenantAuth.canManageInventory(authentication, #slug)")
    public ResponseEntity<Void> delete(
            @PathVariable String slug,
            @PathVariable String tag) {
        hotelRoomTypeService.delete(slug, tag);
        return ResponseEntity.noContent().build();
    }
}
