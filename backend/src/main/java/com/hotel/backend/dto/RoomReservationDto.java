package com.hotel.backend.dto;

import com.hotel.backend.model.RoomReservation;

import java.util.List;

public record RoomReservationDto(
        Long id,
        String roomNumber,
        String bookingRef,
        String guestName,
        String guestEmail,
        String guestPhone,
        String typeTag,
        String typeFull,
        String checkInDate,
        String checkOutDate,
        int nights,
        String duration,
        String folioBalance,
        String idDocType,
        String idDocNumber,
        boolean idVerified,
        boolean vip,
        String vipTier,
        String status
) {
    public static RoomReservationDto fromEntity(RoomReservation r) {
        return new RoomReservationDto(
                r.getId(),
                r.getRoomNumber(),
                r.getBookingRef(),
                r.getGuestName(),
                r.getGuestEmail(),
                r.getGuestPhone(),
                r.getTypeTag(),
                r.getTypeFull(),
                r.getCheckInDate(),
                r.getCheckOutDate(),
                r.getNights(),
                r.getDuration(),
                r.getFolioBalance(),
                r.getIdDocType(),
                r.getIdDocNumber(),
                r.isIdVerified(),
                r.isVip(),
                r.getVipTier(),
                r.getStatus()
        );
    }

    public record RoomAvailabilityResponse(
            String checkIn,
            String checkOut,
            List<String> availableRoomNumbers,
            List<String> availableTypeTags
    ) {}
}
