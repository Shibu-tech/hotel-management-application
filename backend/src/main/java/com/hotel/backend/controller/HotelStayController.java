package com.hotel.backend.controller;

import com.hotel.backend.dto.FolioPaymentDto;
import com.hotel.backend.dto.MoveStayRequest;
import com.hotel.backend.dto.RoomDto;
import com.hotel.backend.dto.RoomReservationDto;
import com.hotel.backend.dto.UpdateStayContactRequest;
import com.hotel.backend.dto.UpsertStayRequest;
import com.hotel.backend.dto.VerifyStayIdRequest;
import com.hotel.backend.service.HotelStayService;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/hotels/{slug}/stays")
@PreAuthorize("@tenantAuth.canManageRooms(authentication, #slug)")
public class HotelStayController {

    private final HotelStayService hotelStayService;

    public HotelStayController(HotelStayService hotelStayService) {
        this.hotelStayService = hotelStayService;
    }

    @PostMapping
    public ResponseEntity<RoomDto> upsertStay(
            @PathVariable String slug,
            @Valid @RequestBody UpsertStayRequest request) {
        return ResponseEntity.ok(hotelStayService.upsertStay(slug, request));
    }

    @GetMapping("/reservations")
    public ResponseEntity<List<RoomReservationDto>> listReservations(@PathVariable String slug) {
        return ResponseEntity.ok(hotelStayService.listReservations(slug));
    }

    @GetMapping("/availability")
    public ResponseEntity<RoomReservationDto.RoomAvailabilityResponse> getAvailability(
            @PathVariable String slug,
            @RequestParam("checkIn") String checkIn,
            @RequestParam("checkOut") String checkOut) {
        return ResponseEntity.ok(hotelStayService.getAvailability(slug, checkIn, checkOut));
    }

    @DeleteMapping("/reservations/{bookingRef}")
    public ResponseEntity<Void> deleteReservation(
            @PathVariable String slug,
            @PathVariable String bookingRef) {
        hotelStayService.deleteReservation(slug, bookingRef);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/{roomNumber}/check-in")
    public ResponseEntity<RoomDto> checkInStay(
            @PathVariable String slug,
            @PathVariable String roomNumber,
            @RequestParam(value = "stayRef", required = false) String stayRef) {
        return ResponseEntity.ok(hotelStayService.checkInStay(slug, roomNumber, stayRef));
    }

    @PostMapping("/{roomNumber}/check-out")
    public ResponseEntity<RoomDto> checkOutStay(
            @PathVariable String slug,
            @PathVariable String roomNumber) {
        return ResponseEntity.ok(hotelStayService.checkOutStay(slug, roomNumber));
    }

    @PostMapping("/move")
    public ResponseEntity<RoomDto> moveStay(
            @PathVariable String slug,
            @Valid @RequestBody MoveStayRequest request) {
        return ResponseEntity.ok(hotelStayService.moveStay(slug, request));
    }

    @GetMapping("/{roomNumber}/payments")
    public ResponseEntity<List<FolioPaymentDto>> listFolioPayments(
            @PathVariable String slug,
            @PathVariable String roomNumber,
            @RequestParam(value = "stayRef", required = false) String stayRef) {
        return ResponseEntity.ok(hotelStayService.listFolioPayments(slug, roomNumber, stayRef));
    }

    @PostMapping("/{roomNumber}/payments")
    public ResponseEntity<List<FolioPaymentDto>> recordFolioPayment(
            @PathVariable String slug,
            @PathVariable String roomNumber,
            @RequestBody FolioPaymentDto.RecordFolioPaymentRequest request) {
        return ResponseEntity.ok(hotelStayService.recordFolioPayment(slug, roomNumber, request));
    }

    @PatchMapping("/{roomNumber}/folio-balance")
    public ResponseEntity<RoomDto> updateFolioBalance(
            @PathVariable String slug,
            @PathVariable String roomNumber,
            @RequestBody java.util.Map<String, String> payload) {
        String folioBalance = payload != null ? payload.get("folioBalance") : null;
        return ResponseEntity.ok(hotelStayService.updateFolioBalance(slug, roomNumber, folioBalance));
    }

    @PostMapping("/{roomNumber}/verify-id")
    public ResponseEntity<RoomDto> verifyStayId(
            @PathVariable String slug,
            @PathVariable String roomNumber,
            @Valid @RequestBody VerifyStayIdRequest request) {
        return ResponseEntity.ok(hotelStayService.verifyStayId(slug, roomNumber, request));
    }

    @PatchMapping("/{roomNumber}/contact")
    public ResponseEntity<RoomDto> updateStayContact(
            @PathVariable String slug,
            @PathVariable String roomNumber,
            @RequestBody UpdateStayContactRequest request) {
        return ResponseEntity.ok(hotelStayService.updateStayContact(slug, roomNumber, request));
    }

    /** Permanently deletes all database records of one CHECKED-OUT stay (Front Desk "delete guest"). */
    @DeleteMapping("/{roomNumber}/history")
    public ResponseEntity<Void> deleteCheckedOutStay(
            @PathVariable String slug,
            @PathVariable String roomNumber,
            @RequestParam("stayRef") String stayRef) {
        hotelStayService.deleteCheckedOutStayRecords(slug, roomNumber, stayRef);
        return ResponseEntity.noContent().build();
    }
}
