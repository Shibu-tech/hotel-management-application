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
        CLAIM, ASSIGN, START, SUBMIT_REVIEW, SUBMIT_INSPECTION, COMPLETE, RETURN_FOR_REWORK, ESCALATE, ACKNOWLEDGE, REQUEUE, RESOLVE, CANCEL
    }

    public record CreateRequest(@NotNull UUID requestId,
                                @NotNull UUID serviceId,
                                @NotNull @PositiveOrZero Integer expectedPriceMinor,
                                @Size(max = 500) String note,
                                @NotBlank @Size(max = 100) String requestedFor,
                                @Min(1) @Max(20) Integer quantity) {}

    public record CreateSpaBookingRequest(
            @NotNull UUID requestId,
            @NotBlank @Size(max = 120) String spaServiceId,
            @NotBlank @Size(max = 30) String sessionType,
            @Min(1) @Max(20) int peopleCount,
            @NotBlank @Size(max = 100) String requestedFor,
            @Size(max = 30) String therapistPreference,
            boolean chargeToFolio,
            @Size(max = 500) String note,
            @Min(0) @Max(20) Integer femaleTherapists,
            @Min(0) @Max(20) Integer maleTherapists,
            @Size(max = 20) String appointmentDate,
            @Min(0) @Max(1440) Integer slotStartMins,
            @Min(0) @Max(1440) Integer slotEndMins
    ) {
        public CreateSpaBookingRequest(
                UUID requestId,
                String spaServiceId,
                String sessionType,
                int peopleCount,
                String requestedFor,
                String therapistPreference,
                boolean chargeToFolio,
                String note) {
            this(requestId, spaServiceId, sessionType, peopleCount, requestedFor,
                    therapistPreference, chargeToFolio, note, null, null, null, null, null);
        }

        public CreateSpaBookingRequest(
                UUID requestId,
                String spaServiceId,
                String sessionType,
                int peopleCount,
                String requestedFor,
                String therapistPreference,
                boolean chargeToFolio,
                String note,
                Integer femaleTherapists,
                Integer maleTherapists) {
            this(requestId, spaServiceId, sessionType, peopleCount, requestedFor,
                    therapistPreference, chargeToFolio, note, femaleTherapists, maleTherapists,
                    null, null, null);
        }
    }

    public record SpaSlotStatus(
            String time,
            String startTime,
            String endTime,
            int startMins,
            int endMins,
            int availableFemale,
            int availableMale,
            boolean available,
            boolean past,
            String unavailableReason
    ) {}

    public record SpaSlotAvailabilityResponse(
            String date,
            String resolvedDate,
            int durationMins,
            int activeFemaleTherapists,
            int activeMaleTherapists,
            List<SpaSlotStatus> slots
    ) {}

    public record ActionRequest(@NotNull Action action, @NotNull @PositiveOrZero Long version,
                                @Size(max = 500) String note, Long assigneeId,
                                @Size(max = 3) List<@NotBlank @Size(max = 466700) String> inspectionPhotos) {
        public ActionRequest(Action action, Long version, String note, Long assigneeId) {
            this(action, version, note, assigneeId, null);
        }
    }

    public record Event(Status status, Instant at, String actor, String note, int inspectionPhotoCount) {}

    public record RequestView(UUID id, String reference, String roomNumber, String title, String description,
                              String requestedFor, Status status, String assignee, Instant createdAt, long version,
                              List<Event> history, List<Action> availableActions,
                              String departmentName, Long assigneeId, int chargeMinor, String guestName, int quantity) {}
}
