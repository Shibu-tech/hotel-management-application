package com.hotel.backend.dto;

import com.hotel.backend.model.FrontDeskNotification;

import java.time.LocalDateTime;

public final class FrontDeskNotificationDtos {

    private FrontDeskNotificationDtos() {}

    public record NotificationDto(
            Long id,
            Long hotelId,
            Long requestId,
            String category,
            String title,
            String message,
            String roomNumber,
            String guestName,
            String actionTab,
            LocalDateTime createdAt
    ) {
        public static NotificationDto fromEntity(FrontDeskNotification n) {
            return new NotificationDto(
                    n.getId(),
                    n.getHotel() != null ? n.getHotel().getId() : null,
                    n.getRequestId(),
                    n.getCategory(),
                    n.getTitle(),
                    n.getMessage(),
                    n.getRoomNumber(),
                    n.getGuestName(),
                    n.getActionTab(),
                    n.getCreatedAt()
            );
        }
    }
}
