package com.hotel.backend.dto;

import com.hotel.backend.model.TaskReassignmentRequest;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.LocalDateTime;
import java.util.List;

public class TaskReassignmentDtos {

    public record CreateReassignmentRequest(
            @NotBlank @Size(max = 32) String sourceType,
            @NotBlank @Size(max = 80) String sourceId,
            @Size(max = 80) String taskRef,
            @NotBlank @Size(max = 240) String taskTitle,
            @Size(max = 80) String category,
            @NotBlank @Size(max = 120) String department,
            @Size(max = 40) String roomNumber,
            @Size(max = 40) String floorLabel,
            @Size(max = 24) String priority,
            @NotBlank @Size(max = 1000) String reason
    ) {}

    public record ApproveReassignmentRequest(
            @NotNull Long newAssigneeId,
            @Size(max = 1000) String note
    ) {}

    public record RejectReassignmentRequest(
            @NotBlank @Size(max = 1000) String reason
    ) {}

    public record ReplacementRecommendationDto(
            Long userId,
            String employeeCode,
            String fullName,
            String department,
            String dutyStatus,
            int activeTasks,
            int maxWorkload,
            int remainingCapacity,
            int score,
            boolean recommended,
            String locationSummary,
            List<String> skills,
            List<String> matchReasons
    ) {}

    public record TaskReassignmentDto(
            Long id,
            String sourceType,
            String sourceId,
            String taskRef,
            String taskTitle,
            String category,
            String department,
            String roomNumber,
            String floorLabel,
            String priority,
            Long requesterId,
            String requesterEmployeeCode,
            String requesterName,
            String reason,
            String status,
            Long newAssigneeId,
            String newAssigneeCode,
            String newAssigneeName,
            String supervisorNote,
            String reviewedBy,
            LocalDateTime createdAt,
            LocalDateTime updatedAt,
            LocalDateTime reviewedAt
    ) {
        public static TaskReassignmentDto fromEntity(TaskReassignmentRequest e) {
            return new TaskReassignmentDto(
                    e.getId(),
                    e.getSourceType(),
                    e.getSourceId(),
                    e.getTaskRef(),
                    e.getTaskTitle(),
                    e.getCategory(),
                    e.getDepartment(),
                    e.getRoomNumber(),
                    e.getFloorLabel(),
                    e.getPriority(),
                    e.getRequesterId(),
                    e.getRequesterEmployeeCode(),
                    e.getRequesterName(),
                    e.getReason(),
                    e.getStatus(),
                    e.getNewAssigneeId(),
                    e.getNewAssigneeCode(),
                    e.getNewAssigneeName(),
                    e.getSupervisorNote(),
                    e.getReviewedBy(),
                    e.getCreatedAt(),
                    e.getUpdatedAt(),
                    e.getReviewedAt()
            );
        }
    }
}
