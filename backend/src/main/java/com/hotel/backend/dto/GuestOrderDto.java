package com.hotel.backend.dto;

import com.hotel.backend.model.GuestOrder;

import java.math.BigDecimal;
import java.time.LocalDateTime;

public record GuestOrderDto(
        Long id,
        Long hotelId,
        String roomNumber,
        String stayRef,
        String guestName,
        String guestEmail,
        String guestPhone,
        String orderRef,
        String itemsSummary,
        String itemsJson,
        BigDecimal subtotalAmount,
        BigDecimal taxAmount,
        BigDecimal finalAmount,
        String status,
        String notes,
        String requestedServiceAt,
        boolean activeForGuest,
        boolean addedToFolio,
        String updatedRoomFolioBalance,
        LocalDateTime createdAt,
        LocalDateTime updatedAt
) {
    public static GuestOrderDto fromEntity(GuestOrder order, String updatedRoomFolioBalance) {
        return new GuestOrderDto(
                order.getId(),
                order.getHotel() != null ? order.getHotel().getId() : null,
                order.getRoomNumber(),
                order.getStayRef(),
                order.getGuestName(),
                order.getGuestEmail(),
                order.getGuestPhone(),
                order.getOrderRef(),
                order.getItemsSummary(),
                order.getItemsJson(),
                order.getSubtotalAmount(),
                order.getTaxAmount(),
                order.getFinalAmount(),
                order.getStatus(),
                order.getNotes(),
                order.getRequestedServiceAt(),
                order.isActiveForGuest(),
                order.isAddedToFolio(),
                updatedRoomFolioBalance,
                order.getCreatedAt(),
                order.getUpdatedAt()
        );
    }

    public static GuestOrderDto fromEntity(GuestOrder order) {
        return fromEntity(order, null);
    }
}
