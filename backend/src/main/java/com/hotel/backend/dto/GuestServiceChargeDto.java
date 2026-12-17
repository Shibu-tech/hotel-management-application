package com.hotel.backend.dto;

import com.hotel.backend.model.GuestServiceCharge;

import java.math.BigDecimal;
import java.time.format.DateTimeFormatter;

public record GuestServiceChargeDto(
        Long id,
        String reference,
        String label,
        BigDecimal amount,
        String createdAt,
        String updatedRoomFolioBalance
) {
    private static final DateTimeFormatter DISPLAY_FMT = DateTimeFormatter.ofPattern("dd MMM, hh:mm a");

    public static GuestServiceChargeDto fromEntity(GuestServiceCharge charge, String updatedRoomFolioBalance) {
        String dateText = charge.getCreatedAt() != null ? charge.getCreatedAt().format(DISPLAY_FMT) : "Today";
        return new GuestServiceChargeDto(
                charge.getId(),
                charge.getReference(),
                charge.getLabel(),
                charge.getAmount(),
                dateText,
                updatedRoomFolioBalance
        );
    }
}
