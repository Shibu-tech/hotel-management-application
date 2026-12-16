package com.hotel.backend.controller;

import com.hotel.backend.dto.*;
import com.hotel.backend.dto.RoomDndDtos.DndLogDto;
import com.hotel.backend.service.HotelRoomService;
import com.hotel.backend.service.RoomDndService;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/hotels/{slug}")
public class HotelRoomController {

    private final HotelRoomService hotelRoomService;
    private final RoomDndService roomDndService;

    public HotelRoomController(HotelRoomService hotelRoomService, RoomDndService roomDndService) {
        this.hotelRoomService = hotelRoomService;
        this.roomDndService = roomDndService;
    }

    @GetMapping("/rooms")
    @PreAuthorize("@tenantAuth.canReadRooms(authentication, #slug)")
    public ResponseEntity<HotelInventoryResponse> getInventory(@PathVariable String slug) {
        HotelInventoryResponse response = hotelRoomService.getInventory(slug);
        return ResponseEntity.ok(response);
    }

    @PostMapping("/rooms")
    @PreAuthorize("@tenantAuth.canManageInventory(authentication, #slug)")
    public ResponseEntity<RoomDto> addRoom(
            @PathVariable String slug,
            @RequestBody CreateRoomRequest request) {
        RoomDto created = hotelRoomService.addRoom(slug, request);
        return ResponseEntity.status(HttpStatus.CREATED).body(created);
    }

    @DeleteMapping("/rooms/{roomNo}")
    @PreAuthorize("@tenantAuth.canManageInventory(authentication, #slug)")
    public ResponseEntity<Void> deleteRoom(
            @PathVariable String slug,
            @PathVariable String roomNo) {
        hotelRoomService.deleteRoom(slug, roomNo);
        return ResponseEntity.noContent().build();
    }

    @PatchMapping("/rooms/{roomNo}/status")
    @PreAuthorize("@tenantAuth.canManageRooms(authentication, #slug)")
    public ResponseEntity<RoomDto> updateRoomStatus(
            @PathVariable String slug,
            @PathVariable String roomNo,
            @RequestBody UpdateRoomStatusRequest request) {
        return ResponseEntity.ok(hotelRoomService.updateRoomStatus(slug, roomNo, request));
    }

    @GetMapping("/rooms/{roomNo}/dnd")
    @PreAuthorize("@tenantAuth.canReadRooms(authentication, #slug)")
    public ResponseEntity<List<DndLogDto>> getRoomDndHistory(
            @PathVariable String slug,
            @PathVariable String roomNo) {
        return ResponseEntity.ok(roomDndService.listRoomDndLogsForStaff(slug, roomNo));
    }

    @PostMapping("/floors")
    @PreAuthorize("@tenantAuth.canManageInventory(authentication, #slug)")
    public ResponseEntity<FloorDto> addFloor(
            @PathVariable String slug,
            @RequestBody CreateFloorRequest request) {
        FloorDto created = hotelRoomService.addFloor(slug, request);
        return ResponseEntity.status(HttpStatus.CREATED).body(created);
    }

    @DeleteMapping("/floors/{floor}")
    @PreAuthorize("@tenantAuth.canManageInventory(authentication, #slug)")
    public ResponseEntity<Void> deleteFloor(
            @PathVariable String slug,
            @PathVariable Integer floor) {
        hotelRoomService.deleteFloor(slug, floor);
        return ResponseEntity.noContent().build();
    }
}
