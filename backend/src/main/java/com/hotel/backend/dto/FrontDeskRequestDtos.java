package com.hotel.backend.dto;

import com.hotel.backend.model.FrontDeskRequestCategory;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.time.LocalDateTime;
import java.util.List;

public final class FrontDeskRequestDtos {

    private FrontDeskRequestDtos() {}

    public record CategoryDto(Long id, String name) {
        public static CategoryDto fromEntity(FrontDeskRequestCategory category) {
            return new CategoryDto(category.getId(), category.getName());
        }
    }

    public record CreateCategoryInput(
            @NotBlank(message = "Category name is required.")
            @Size(min = 2, max = 100, message = "Category name must be between 2 and 100 characters.")
            String name
    ) {}

    public record AttachmentDto(
            String id,
            @Size(max = 200) String name,
            @Size(max = 40) String size,
            Integer sizeKb,
            @Size(max = 120) String type,
            String url,
            @Size(max = 300) String caption
    ) {}

    public record HistoryEntryDto(
            String at,
            String status,
            String actor,
            String note
    ) {}

    public record ReplyEntryDto(
            String id,
            String sender,
            String senderName,
            String text,
            String at
    ) {}

    public record RequestDto(
            Long id,
            String ref,
            Long hotelId,
            String roomNumber,
            String stayRef,
            String guestName,
            String guestPhone,
            String guestEmail,
            String source,
            String category,
            String preferredDateTime,
            String description,
            String additionalInstructions,
            List<AttachmentDto> attachments,
            String status,
            String routedTo,
            String assigneeName,
            String slaWindow,
            String routingInstructions,
            String resolutionNotes,
            String escalationReason,
            List<HistoryEntryDto> history,
            List<ReplyEntryDto> replies,
            String lastReplySender,
            boolean fdUnread,
            boolean guestUnread,
            boolean vip,
            String priority,
            boolean seen,
            LocalDateTime createdAt,
            LocalDateTime updatedAt
    ) {}

    public record CreateGuestRequestInput(
            @NotBlank(message = "Request category is required.")
            @Size(max = 100)
            String category,

            @Size(max = 120)
            String preferredDateTime,

            @NotBlank(message = "Please enter a description for your request.")
            @Size(max = 4000)
            String description,

            @Size(max = 1000)
            String additionalInstructions,

            @Valid
            List<AttachmentDto> attachments
    ) {}

    public record CreateStaffCaseInput(
            @Size(max = 40)
            String roomNumber,

            @Size(max = 120)
            String guestName,

            @Size(max = 32)
            String channel,

            @NotBlank(message = "Request category is required.")
            @Size(max = 100)
            String category,

            @Size(max = 120)
            String preferredDateTime,

            @NotBlank(message = "Description is required.")
            @Size(max = 4000)
            String description,

            @Size(max = 1000)
            String additionalInstructions,

            @Valid
            List<AttachmentDto> attachments
    ) {}

    public record ReplyInput(
            @NotBlank(message = "Reply text is required.")
            @Size(max = 2000)
            String text
    ) {}

    public record RoutingStaffDto(
            Long id,
            String fullName,
            String employeeCode,
            String role,
            String departmentName,
            String dutyStatus,
            boolean onDuty,
            int activeTasks
    ) {
        public RoutingStaffDto(
                Long id,
                String fullName,
                String employeeCode,
                String role,
                String departmentName) {
            this(id, fullName, employeeCode, role, departmentName, "ON_DUTY", true, 0);
        }
    }

    public record StaffActionInput(
            @NotBlank(message = "Action is required.")
            String action,

            @Size(max = 2000)
            String note,

            @Size(max = 100)
            String routedTo,

            Long assigneeId,

            @Size(max = 120)
            String assigneeName,

            @Size(max = 80)
            String slaWindow,

            @Size(max = 1000)
            String routingInstructions,

            @Size(max = 2000)
            String replyText,

            @Size(max = 100)
            String maintenanceCategory,

            @Size(max = 120)
            String maintenanceSubcategory,

            @Size(max = 2000)
            String maintenanceDescription,

            @Size(max = 20)
            String maintenancePriority,

            String maintenancePhotoUrl,

            @Size(max = 120)
            String maintenanceVisitTime,

            @Size(max = 160)
            String maintenanceRoomAccess,

            @Valid
            List<CreateGuestOrderRequest.OrderItemInput> diningItems,

            @jakarta.validation.constraints.DecimalMin(value = "0.0", inclusive = true)
            java.math.BigDecimal diningTaxAmount,

            @Size(max = 2000)
            String diningNotes,

            @Size(max = 80)
            String diningRequestedServiceAt
    ) {
        public StaffActionInput(
                String action,
                String note,
                String routedTo,
                Long assigneeId,
                String assigneeName,
                String slaWindow,
                String routingInstructions,
                String replyText,
                String maintenanceCategory,
                String maintenanceSubcategory,
                String maintenanceDescription,
                String maintenancePriority,
                String maintenancePhotoUrl,
                String maintenanceVisitTime,
                String maintenanceRoomAccess) {
            this(action, note, routedTo, assigneeId, assigneeName, slaWindow, routingInstructions, replyText,
                    maintenanceCategory, maintenanceSubcategory, maintenanceDescription, maintenancePriority,
                    maintenancePhotoUrl, maintenanceVisitTime, maintenanceRoomAccess,
                    null, null, null, null);
        }

        public StaffActionInput(
                String action,
                String note,
                String routedTo,
                Long assigneeId,
                String assigneeName,
                String slaWindow,
                String routingInstructions,
                String replyText) {
            this(action, note, routedTo, assigneeId, assigneeName, slaWindow, routingInstructions, replyText,
                    null, null, null, null, null, null, null,
                    null, null, null, null);
        }

        public StaffActionInput(
                String action,
                String note,
                String routedTo,
                String assigneeName,
                String slaWindow,
                String routingInstructions,
                String replyText) {
            this(action, note, routedTo, null, assigneeName, slaWindow, routingInstructions, replyText,
                    null, null, null, null, null, null, null,
                    null, null, null, null);
        }
    }
}
