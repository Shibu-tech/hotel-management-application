package com.hotel.backend.dto;

import com.hotel.backend.model.MaintenanceIssue;

import java.time.LocalDateTime;

public record MaintenanceIssueDto(
        Long id,
        Long hotelId,
        String roomNumber,
        String stayRef,
        String guestName,
        String guestEmail,
        String guestPhone,
        String issueRef,
        String category,
        String subcategory,
        String title,
        String description,
        String priority,
        String photoUrl,
        String status,
        Long assigneeId,
        String assigneeEmployeeCode,
        String assigneeName,
        String timelineJson,
        boolean activeForGuest,
        String completionMessage,
        String completionPhotoUrl,
        String blockerReason,
        String blockerDecision,
        boolean reassignRequested,
        String reassignReason,
        Long reassignedFromId,
        String reassignedFromName,
        LocalDateTime createdAt,
        LocalDateTime updatedAt
) {
    public static MaintenanceIssueDto fromEntity(MaintenanceIssue issue) {
        return new MaintenanceIssueDto(
                issue.getId(),
                issue.getHotel() != null ? issue.getHotel().getId() : null,
                issue.getRoomNumber(),
                issue.getStayRef(),
                issue.getGuestName(),
                issue.getGuestEmail(),
                issue.getGuestPhone(),
                issue.getIssueRef(),
                issue.getCategory(),
                issue.getSubcategory(),
                issue.getTitle(),
                issue.getDescription(),
                issue.getPriority(),
                issue.getPhotoUrl(),
                issue.getStatus(),
                issue.getAssigneeId(),
                issue.getAssigneeEmployeeCode(),
                issue.getAssigneeName(),
                issue.getTimelineJson(),
                issue.isActiveForGuest(),
                issue.getCompletionMessage(),
                issue.getCompletionPhotoUrl(),
                issue.getBlockerReason(),
                issue.getBlockerDecision(),
                issue.isReassignRequested(),
                issue.getReassignReason(),
                issue.getReassignedFromId(),
                issue.getReassignedFromName(),
                issue.getCreatedAt(),
                issue.getUpdatedAt()
        );
    }
}
