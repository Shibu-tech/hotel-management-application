package com.hotel.backend.dto;

import com.hotel.backend.model.RoomServiceRequest.Status;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.PositiveOrZero;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public final class RoomServiceDtos {
    private RoomServiceDtos() {}

    public enum Action {
        CLAIM, ASSIGN, START, SUBMIT_REVIEW, COMPLETE, ESCALATE, ACKNOWLEDGE, REQUEUE, RESOLVE, CANCEL
    }

    public record CreateRequest(@NotNull UUID requestId,
                                @NotNull UUID serviceId,
                                @NotNull @PositiveOrZero Integer expectedPriceMinor,
                                @Size(max = 500) String note,
                                @NotBlank @Size(max = 100) String requestedFor) {}

    public record CreateSpaBookingRequest(
            @NotNull UUID requestId,
            @NotBlank @Size(max = 120) String spaServiceId,
            @NotBlank @Size(max = 30) String sessionType,
            @Min(1) @Max(20) int peopleCount,
            @NotBlank @Size(max = 100) String requestedFor,
            @Size(max = 30) String therapistPreference,
            boolean chargeToFolio,
            @Size(max = 500) String note
    ) {}

    public record ActionRequest(@NotNull Action action, @NotNull @PositiveOrZero Long version,
                                @Size(max = 500) String note, Long assigneeId) {}

    public record Event(Status status, Instant at, String actor, String note) {}

    public record RequestView(UUID id, String reference, String roomNumber, String title, String description,
                              String requestedFor, Status status, String assignee, Instant createdAt, long version,
                              List<Event> history, List<Action> availableActions,
                              String departmentName, Long assigneeId, int chargeMinor) {}
}
