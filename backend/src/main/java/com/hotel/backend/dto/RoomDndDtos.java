package com.hotel.backend.dto;

import com.hotel.backend.model.RoomDndLog;
import jakarta.validation.constraints.Size;

import java.time.LocalDateTime;
import java.time.Instant;
import java.util.List;

public final class RoomDndDtos {

    private RoomDndDtos() {}

    public record DndLogDto(
            Long id,
            String room,
            String action,
            String duration,
            String instructions,
            String updatedBy,
            LocalDateTime createdAt
    ) {
        public static DndLogDto fromEntity(RoomDndLog log) {
            return new DndLogDto(
                    log.getId(),
                    log.getRoomNumber(),
                    log.isActive() ? "activated" : "deactivated",
                    log.getDuration(),
                    log.getInstructions(),
                    log.getUpdatedBy(),
                    log.getCreatedAt()
            );
        }
    }

    public record DndStateResponse(
            String roomNumber,
            boolean dnd,
            String duration,
            String instructions,
            Instant dndUntil,
            Instant checkoutAt,
            List<DndLogDto> history
    ) {}

    public record UpdateGuestDndRequest(
            boolean active,
            @Size(max = 120) String duration,
            @Size(max = 1000) String instructions,
            Instant dndUntil
    ) {
        public UpdateGuestDndRequest(boolean active, String duration, String instructions) {
            this(active, duration, instructions, null);
        }
    }
}
