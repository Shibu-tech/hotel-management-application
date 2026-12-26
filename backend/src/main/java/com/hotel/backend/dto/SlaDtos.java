package com.hotel.backend.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;

import java.util.List;

public final class SlaDtos {

    private SlaDtos() {}

    public record SlaTargetDto(
            String departmentKey,
            String displayName,
            int responseTargetSeconds,
            int fulfilmentTargetSeconds,
            int goalPercent,
            String updatedAt
    ) {}

    public record UpdateSlaTargetInput(
            @NotBlank(message = "Department key is required.")
            String departmentKey,

            @Min(value = 30, message = "Response target must be at least 30 seconds.")
            @Max(value = 86400, message = "Response target must not exceed 24 hours.")
            int responseTargetSeconds,

            @Min(value = 60, message = "Fulfilment target must be at least 60 seconds.")
            @Max(value = 86400, message = "Fulfilment target must not exceed 24 hours.")
            int fulfilmentTargetSeconds,

            @Min(value = 1, message = "Goal percent must be between 1 and 100.")
            @Max(value = 100, message = "Goal percent must be between 1 and 100.")
            int goalPercent
    ) {}

    public record UpdateSlaTargetsRequest(
            @NotEmpty(message = "At least one SLA target is required.")
            @Valid
            List<UpdateSlaTargetInput> targets
    ) {}

    /**
     * Exact five metrics defined in the SLA specification.
     * Durations are kept in seconds as doubles; percentages/durations are rounded only for display.
     * Null values mean zero requests qualified and should render as a dash (—).
     */
    public record SlaMetricsDto(
            Double responseSlaPercent,
            int responseMetCount,
            int responseMissedCount,
            int responseAssessedCount,
            int responsePendingCount,

            Double fulfilmentSlaPercent,
            int fulfilmentMetCount,
            int fulfilmentMissedCount,
            int fulfilmentAssessedCount,
            int fulfilmentPendingCount,
            int completedCount,
            int openOverdueCount,

            Double avgResponseSeconds,
            int avgResponseCount,

            Double avgFulfilmentSeconds,
            int avgFulfilmentCount,
            Long p90FulfilmentSeconds,

            Double avgOverrunSeconds,
            int missedDeadlineCount,

            int totalCount,
            int breachCount,
            int goalPercent
    ) {}

    public record SlaTeamBreakdownDto(
            String departmentKey,
            String displayName,
            int responseTargetSeconds,
            int fulfilmentTargetSeconds,
            int goalPercent,
            int activeCount,
            int breachCount,
            int completedCount,
            SlaMetricsDto metrics
    ) {}

    public record SlaRequestItemDto(
            String id,
            String sourceType,
            String reference,
            String roomNumber,
            String title,
            String category,
            String departmentKey,
            String departmentName,
            Long assigneeId,
            String assigneeName,
            String workflowStatus,
            boolean escalated,
            boolean onHold,
            boolean delivered,
            String receivedAt,
            String acknowledgedAt,
            String deliveredAt,
            String responseDueAt,
            String fulfilmentDueAt,
            int responseTargetSeconds,
            int fulfilmentTargetSeconds,
            long responseElapsedSeconds,
            boolean responsePending,
            String responseStatus,
            long fulfilmentElapsedSeconds,
            String fulfilmentStatus,
            Long overrunSeconds,
            long timeBalanceSeconds,
            boolean breached,
            String operationalStatus
    ) {}

    public record SlaMonitorResponse(
            String hotelSlug,
            String hotelName,
            String scope,
            String departmentKey,
            String asOf,
            String range,
            boolean canManageTargets,
            SlaMetricsDto overallMetrics,
            List<SlaTargetDto> targets,
            List<SlaTeamBreakdownDto> teams,
            List<SlaRequestItemDto> requests,
            int activeCount,
            int breachCount,
            int completedCount
    ) {}
}
