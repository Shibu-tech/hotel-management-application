package com.hotel.backend.dto;

import com.hotel.backend.model.TaskEscalation;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.time.LocalDateTime;

public final class TaskEscalationDtos {
    private TaskEscalationDtos() {}

    public record TaskEscalationDto(
            Long id,
            Long hotelId,
            String sourceType,
            String sourceId,
            String taskRef,
            String department,
            String roomNumber,
            String title,
            String priority,
            Long fulfillerId,
            String fulfillerName,
            String blockerReason,
            String supervisorNote,
            String gmNote,
            String escalatedBy,
            String resolvedBy,
            String photoUrl,
            String status,
            String reassignDecision,
            LocalDateTime createdAt,
            LocalDateTime updatedAt,
            LocalDateTime resolvedAt,
            LocalDateTime escalatedAt
    ) {
        public static TaskEscalationDto fromEntity(TaskEscalation e) {
            return new TaskEscalationDto(
                    e.getId(),
                    e.getHotel() != null ? e.getHotel().getId() : null,
                    e.getSourceType(),
                    e.getSourceId(),
                    e.getTaskRef(),
                    e.getDepartment(),
                    e.getRoomNumber(),
                    e.getTitle(),
                    e.getPriority(),
                    e.getFulfillerId(),
                    e.getFulfillerName(),
                    e.getBlockerReason(),
                    e.getSupervisorNote(),
                    e.getGmNote(),
                    e.getEscalatedBy(),
                    e.getResolvedBy(),
                    e.getPhotoUrl(),
                    e.getStatus(),
                    e.getReassignDecision(),
                    e.getCreatedAt(),
                    e.getUpdatedAt(),
                    e.getResolvedAt(),
                    e.getEscalatedAt()
            );
        }
    }

    public record CreateTaskEscalationRequest(
            @Size(max = 32) String sourceType,
            @NotBlank @Size(max = 80) String sourceId,
            @Size(max = 80) String taskRef,
            @NotBlank @Size(max = 120) String department,
            @Size(max = 40) String roomNumber,
            @NotBlank @Size(max = 240) String title,
            @Size(max = 24) String priority,
            @NotBlank @Size(max = 1000) String blockerReason,
            String photoUrl
    ) {}

    public record NoteRequest(
            @Size(max = 1000) String note
    ) {}

    public record ReassignDecisionRequest(
            @NotBlank @Size(max = 16) String decision, // ACCEPT | REJECT
            @Size(max = 1000) String note
    ) {}

    public record DirectEscalateRequest(
            @Size(max = 32) String sourceType,
            @NotBlank @Size(max = 80) String sourceId,
            @Size(max = 80) String taskRef,
            @NotBlank @Size(max = 120) String department,
            @Size(max = 40) String roomNumber,
            @NotBlank @Size(max = 240) String title,
            @Size(max = 24) String priority,
            @Size(max = 120) String fulfillerName,
            @NotBlank @Size(max = 1000) String reason,
            String photoUrl
    ) {}
}
