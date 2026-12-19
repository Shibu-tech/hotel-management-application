package com.hotel.backend.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.time.LocalDateTime;
import java.util.List;

public final class RolePolicyDtos {

    private RolePolicyDtos() {}

    public record RolePolicyDto(
            Long id,
            Long hotelId,
            String hotelName,
            String hotelSlug,
            String targetRole,
            String departmentName,
            String title,
            String contentHtml,
            int sortOrder,
            boolean published,
            String createdByName,
            String createdByRole,
            LocalDateTime createdAt,
            LocalDateTime updatedAt
    ) {}

    public record UpsertPolicyRequest(
            Long hotelId,

            @Size(max = 32)
            String targetRole,

            @Size(max = 100)
            String departmentName,

            @NotBlank(message = "Policy title is required.")
            @Size(max = 200, message = "Policy title must be at most 200 characters.")
            String title,

            @NotBlank(message = "Policy content is required.")
            @Size(max = 50000, message = "Policy content is too large.")
            String contentHtml,

            Boolean published
    ) {}

    public record ReorderPoliciesRequest(
            List<Long> orderedIds
    ) {}
}
