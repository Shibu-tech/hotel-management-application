package com.hotel.backend.service;

import com.hotel.backend.dto.SlaDtos.SlaMetricsDto;
import com.hotel.backend.dto.SlaDtos.SlaRequestItemDto;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;

/**
 * Pure, stateless SLA calculation engine implementing all five worked-example metrics in seconds:
 * 1. Response SLA (%): met / (met + missed), excluding pending.
 * 2. Fulfilment SLA (%): met / (met + missed), excluding pending.
 * 3. Average response time (s): mean(acknowledgedAt - receivedAt) across acknowledged requests (incl. late).
 * 4. Average fulfilment time (s): mean(deliveredAt - receivedAt) across delivered requests (incl. late).
 * 5. Average overrun (s): mean(elapsed - fulfilmentTarget) across missed fulfilment deadlines (late + open overdue).
 *
 * Boundary rules:
 * - Finished stage: elapsedSeconds <= targetSeconds -> MET; otherwise MISSED.
 * - Unfinished stage: elapsedSeconds >= targetSeconds -> MISSED; otherwise PENDING.
 * - Each request counts once per metric and once in a combined breaches list.
 * - Calculations remain in seconds; rounding is strictly for display.
 */
public final class SlaCalculator {

    public static final String STATUS_MET = "MET";
    public static final String STATUS_MISSED = "MISSED";
    public static final String STATUS_PENDING = "PENDING";

    public static final String OP_OVERDUE = "OVERDUE";
    public static final String OP_CRITICAL = "CRITICAL";
    public static final String OP_AT_RISK = "AT_RISK";
    public static final String OP_ON_TRACK = "ON_TRACK";
    public static final String OP_ON_HOLD = "ON_HOLD";
    public static final String OP_MET = "MET";
    public static final String OP_DELIVERED_LATE = "DELIVERED_LATE";
    public static final String OP_RESPONSE_LATE = "RESPONSE_LATE";

    private SlaCalculator() {}

    public record RawServiceRequest(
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
            boolean cancelled,
            Instant receivedAt,
            Instant acknowledgedAt,
            Instant deliveredAt,
            int responseTargetSeconds,
            int fulfilmentTargetSeconds
    ) {}

    public static SlaRequestItemDto evaluate(RawServiceRequest raw, Instant asOf) {
        Instant received = raw.receivedAt();
        Instant safeAsOf = asOf.isBefore(received) ? received : asOf;
        Instant responseDue = received.plusSeconds(raw.responseTargetSeconds());
        Instant fulfilmentDue = received.plusSeconds(raw.fulfilmentTargetSeconds());

        boolean responsePending;
        long responseElapsed;
        String responseStatus;
        if (raw.acknowledgedAt() != null) {
            responsePending = false;
            responseElapsed = Math.max(0L, Duration.between(received, raw.acknowledgedAt()).getSeconds());
            responseStatus = responseElapsed <= raw.responseTargetSeconds() ? STATUS_MET : STATUS_MISSED;
        } else {
            responsePending = true;
            responseElapsed = Math.max(0L, Duration.between(received, safeAsOf).getSeconds());
            responseStatus = responseElapsed >= raw.responseTargetSeconds() ? STATUS_MISSED : STATUS_PENDING;
        }

        boolean delivered;
        long fulfilmentElapsed;
        String fulfilmentStatus;
        if (raw.deliveredAt() != null) {
            delivered = true;
            fulfilmentElapsed = Math.max(0L, Duration.between(received, raw.deliveredAt()).getSeconds());
            fulfilmentStatus = fulfilmentElapsed <= raw.fulfilmentTargetSeconds() ? STATUS_MET : STATUS_MISSED;
        } else {
            delivered = false;
            fulfilmentElapsed = Math.max(0L, Duration.between(received, safeAsOf).getSeconds());
            fulfilmentStatus = fulfilmentElapsed >= raw.fulfilmentTargetSeconds() ? STATUS_MISSED : STATUS_PENDING;
        }

        Long overrunSeconds = STATUS_MISSED.equals(fulfilmentStatus)
                ? Math.max(0L, fulfilmentElapsed - raw.fulfilmentTargetSeconds())
                : null;

        boolean breached = STATUS_MISSED.equals(responseStatus) || STATUS_MISSED.equals(fulfilmentStatus);
        long timeBalanceSeconds = raw.fulfilmentTargetSeconds() - fulfilmentElapsed;

        String operationalStatus = resolveOperationalStatus(
                delivered,
                raw.onHold(),
                responsePending,
                responseStatus,
                responseElapsed,
                raw.responseTargetSeconds(),
                fulfilmentStatus,
                fulfilmentElapsed,
                raw.fulfilmentTargetSeconds()
        );

        return new SlaRequestItemDto(
                raw.id(),
                raw.sourceType(),
                raw.reference(),
                raw.roomNumber(),
                raw.title(),
                raw.category(),
                raw.departmentKey(),
                raw.departmentName(),
                raw.assigneeId(),
                raw.assigneeName(),
                raw.workflowStatus(),
                raw.escalated(),
                raw.onHold(),
                delivered,
                received.toString(),
                raw.acknowledgedAt() != null ? raw.acknowledgedAt().toString() : null,
                raw.deliveredAt() != null ? raw.deliveredAt().toString() : null,
                responseDue.toString(),
                fulfilmentDue.toString(),
                raw.responseTargetSeconds(),
                raw.fulfilmentTargetSeconds(),
                responseElapsed,
                responsePending,
                responseStatus,
                fulfilmentElapsed,
                fulfilmentStatus,
                overrunSeconds,
                timeBalanceSeconds,
                breached,
                operationalStatus
        );
    }

    public static List<SlaRequestItemDto> evaluateAll(List<RawServiceRequest> raws, Instant asOf) {
        return raws.stream()
                .filter(r -> !r.cancelled() && r.receivedAt() != null)
                .map(r -> evaluate(r, asOf))
                .sorted(DEFAULT_COMPARATOR)
                .toList();
    }

    public static SlaMetricsDto computeMetrics(List<SlaRequestItemDto> items, int goalPercent) {
        int responseMet = 0;
        int responseMissed = 0;
        int responsePending = 0;

        int fulfilmentMet = 0;
        int fulfilmentMissed = 0;
        int fulfilmentPending = 0;
        int completedCount = 0;
        int openOverdueCount = 0;

        long responseSumSeconds = 0L;
        int responseReplyCount = 0;

        List<Long> deliveredDurations = new ArrayList<>();
        long fulfilmentSumSeconds = 0L;

        long overrunSumSeconds = 0L;
        int missedDeadlineCount = 0;

        int breachCount = 0;

        for (SlaRequestItemDto item : items) {
            if (STATUS_MET.equals(item.responseStatus())) {
                responseMet++;
            } else if (STATUS_MISSED.equals(item.responseStatus())) {
                responseMissed++;
            } else {
                responsePending++;
            }

            if (STATUS_MET.equals(item.fulfilmentStatus())) {
                fulfilmentMet++;
            } else if (STATUS_MISSED.equals(item.fulfilmentStatus())) {
                fulfilmentMissed++;
                if (!item.delivered()) {
                    openOverdueCount++;
                }
            } else {
                fulfilmentPending++;
            }

            if (item.delivered()) {
                completedCount++;
            }

            if (item.acknowledgedAt() != null) {
                responseSumSeconds += item.responseElapsedSeconds();
                responseReplyCount++;
            }

            if (item.deliveredAt() != null) {
                fulfilmentSumSeconds += item.fulfilmentElapsedSeconds();
                deliveredDurations.add(item.fulfilmentElapsedSeconds());
            }

            if (STATUS_MISSED.equals(item.fulfilmentStatus()) && item.overrunSeconds() != null) {
                overrunSumSeconds += item.overrunSeconds();
                missedDeadlineCount++;
            }

            if (item.breached()) {
                breachCount++;
            }
        }

        int responseAssessed = responseMet + responseMissed;
        Double responseSlaPercent = responseAssessed > 0
                ? (responseMet * 100.0) / responseAssessed
                : null;

        int fulfilmentAssessed = fulfilmentMet + fulfilmentMissed;
        Double fulfilmentSlaPercent = fulfilmentAssessed > 0
                ? (fulfilmentMet * 100.0) / fulfilmentAssessed
                : null;

        Double avgResponseSeconds = responseReplyCount > 0
                ? (double) responseSumSeconds / responseReplyCount
                : null;

        Double avgFulfilmentSeconds = !deliveredDurations.isEmpty()
                ? (double) fulfilmentSumSeconds / deliveredDurations.size()
                : null;

        Long p90FulfilmentSeconds = null;
        if (!deliveredDurations.isEmpty()) {
            deliveredDurations.sort(Long::compareTo);
            int idx = Math.max(0, (int) Math.ceil(0.9 * deliveredDurations.size()) - 1);
            p90FulfilmentSeconds = deliveredDurations.get(idx);
        }

        Double avgOverrunSeconds = missedDeadlineCount > 0
                ? (double) overrunSumSeconds / missedDeadlineCount
                : null;

        return new SlaMetricsDto(
                responseSlaPercent,
                responseMet,
                responseMissed,
                responseAssessed,
                responsePending,
                fulfilmentSlaPercent,
                fulfilmentMet,
                fulfilmentMissed,
                fulfilmentAssessed,
                fulfilmentPending,
                completedCount,
                openOverdueCount,
                avgResponseSeconds,
                responseReplyCount,
                avgFulfilmentSeconds,
                deliveredDurations.size(),
                p90FulfilmentSeconds,
                avgOverrunSeconds,
                missedDeadlineCount,
                items.size(),
                breachCount,
                goalPercent
        );
    }

    private static String resolveOperationalStatus(
            boolean delivered,
            boolean onHold,
            boolean responsePending,
            String responseStatus,
            long responseElapsed,
            int responseTarget,
            String fulfilmentStatus,
            long fulfilmentElapsed,
            int fulfilmentTarget) {
        if (delivered) {
            if (STATUS_MISSED.equals(fulfilmentStatus)) {
                return OP_DELIVERED_LATE;
            }
            if (STATUS_MISSED.equals(responseStatus)) {
                return OP_RESPONSE_LATE;
            }
            return OP_MET;
        }
        if (STATUS_MISSED.equals(fulfilmentStatus) || STATUS_MISSED.equals(responseStatus)) {
            return OP_OVERDUE;
        }
        if (onHold) {
            return OP_ON_HOLD;
        }
        long fulfilmentRemaining = fulfilmentTarget - fulfilmentElapsed;
        long responseRemaining = responseTarget - responseElapsed;
        long criticalFulfThreshold = Math.max(60L, (long) Math.ceil(fulfilmentTarget * 0.2));
        long criticalRespThreshold = Math.max(30L, (long) Math.ceil(responseTarget * 0.25));
        if (fulfilmentRemaining <= criticalFulfThreshold
                || (responsePending && responseRemaining <= criticalRespThreshold)) {
            return OP_CRITICAL;
        }
        long atRiskFulfThreshold = (long) Math.ceil(fulfilmentTarget * 0.4);
        long atRiskRespThreshold = (long) Math.ceil(responseTarget * 0.5);
        if (fulfilmentRemaining <= atRiskFulfThreshold
                || (responsePending && responseRemaining <= atRiskRespThreshold)) {
            return OP_AT_RISK;
        }
        return OP_ON_TRACK;
    }

    private static int statusRank(SlaRequestItemDto item) {
        if (item.delivered()) {
            return 6;
        }
        return switch (item.operationalStatus()) {
            case OP_OVERDUE -> 0;
            case OP_CRITICAL -> 1;
            case OP_AT_RISK -> 2;
            case OP_ON_HOLD -> 3;
            case OP_ON_TRACK -> 4;
            default -> 5;
        };
    }

    public static final Comparator<SlaRequestItemDto> DEFAULT_COMPARATOR = (a, b) -> {
        int rankDiff = Integer.compare(statusRank(a), statusRank(b));
        if (rankDiff != 0) {
            return rankDiff;
        }
        if (!a.delivered() && !b.delivered()) {
            // Most overdue / least remaining time first
            return Long.compare(a.timeBalanceSeconds(), b.timeBalanceSeconds());
        }
        // Completed: most recently received first
        return b.receivedAt().compareTo(a.receivedAt());
    };
}
