package com.hotel.backend.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record CreateMaintenanceIssueRequest(
        String roomNumber,

        @NotBlank(message = "Category is required")
        @Size(max = 100)
        String category,

        @Size(max = 120)
        String subcategory,

        @NotBlank(message = "Title is required")
        @Size(max = 240)
        String title,

        @NotBlank(message = "Description is required")
        @Size(max = 2000)
        String description,

        @Size(max = 20)
        String priority,

        String photoUrl,

        Long assigneeId
) {
    public CreateMaintenanceIssueRequest(
            String roomNumber,
            String category,
            String subcategory,
            String title,
            String description,
            String priority,
            String photoUrl) {
        this(roomNumber, category, subcategory, title, description, priority, photoUrl, null);
    }
}
