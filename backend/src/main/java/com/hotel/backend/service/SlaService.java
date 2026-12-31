package com.hotel.backend.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.hotel.backend.dto.SlaDtos.*;
import com.hotel.backend.exception.ResourceNotFoundException;
import com.hotel.backend.model.*;
import com.hotel.backend.repository.*;
import com.hotel.backend.security.AuthenticatedUserPrincipal;
import com.hotel.backend.service.SlaCalculator.RawServiceRequest;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.*;
import java.util.*;

@Service
public class SlaService {

    public static final String DEPT_HOUSEKEEPING = "housekeeping";
    public static final String DEPT_DINING = "dining";
    public static final String DEPT_MAINTENANCE = "maintenance";
    public static final String DEPT_FRONT_DESK = "front_desk";
    public static final String DEPT_SPA = "spa";

    private record DefaultTarget(String key, String displayName, int responseSeconds, int fulfilmentSeconds, int goalPercent) {}

    private static final List<DefaultTarget> DEFAULT_TARGETS = List.of(
            new DefaultTarget(DEPT_HOUSEKEEPING, "Housekeeping", 120, 600, 95),
            new DefaultTarget(DEPT_DINING, "Dining", 180, 2100, 95),
            new DefaultTarget(DEPT_MAINTENANCE, "Maintenance", 300, 1800, 95),
            new DefaultTarget(DEPT_FRONT_DESK, "Front desk", 180, 900, 95),
            new DefaultTarget(DEPT_SPA, "Spa", 180, 1200, 95)
    );

    private static final int FALLBACK_RESPONSE_SECONDS = 120;
    private static final int FALLBACK_FULFILMENT_SECONDS = 600;
    private static final int FALLBACK_GOAL_PERCENT = 95;

    private final HotelRepository hotelRepository;
    private final DepartmentRepository departmentRepository;
    private final SlaTargetRepository slaTargetRepository;
    private final RoomServiceRequestRepository roomServiceRequestRepository;
    private final GuestOrderRepository guestOrderRepository;
    private final MaintenanceIssueRepository maintenanceIssueRepository;
    private final FrontDeskRequestRepository frontDeskRequestRepository;
    private final ObjectMapper objectMapper;
    private FrontDeskRealtimeService realtimeService;

    public SlaService(
            HotelRepository hotelRepository,
            DepartmentRepository departmentRepository,
            SlaTargetRepository slaTargetRepository,
            RoomServiceRequestRepository roomServiceRequestRepository,
            GuestOrderRepository guestOrderRepository,
            MaintenanceIssueRepository maintenanceIssueRepository,
            FrontDeskRequestRepository frontDeskRequestRepository,
            ObjectMapper objectMapper) {
        this.hotelRepository = hotelRepository;
        this.departmentRepository = departmentRepository;
        this.slaTargetRepository = slaTargetRepository;
        this.roomServiceRequestRepository = roomServiceRequestRepository;
        this.guestOrderRepository = guestOrderRepository;
        this.maintenanceIssueRepository = maintenanceIssueRepository;
        this.frontDeskRequestRepository = frontDeskRequestRepository;
        this.objectMapper = objectMapper;
    }

    @Autowired(required = false)
    public void setRealtimeService(FrontDeskRealtimeService realtimeService) {
        this.realtimeService = realtimeService;
    }

    @Transactional
    public List<SlaTargetDto> getTargets(String slug) {
        Hotel hotel = findHotelOrThrow(slug);
        return ensureDefaultTargets(hotel).stream()
                .map(SlaService::toTargetDto)
                .toList();
    }

    @Transactional
    public List<SlaTargetDto> updateTargets(String slug, UpdateSlaTargetsRequest request) {
        Hotel hotel = findHotelOrThrow(slug);
        Map<String, SlaTarget> existingByKey = new LinkedHashMap<>();
        for (SlaTarget t : ensureDefaultTargets(hotel)) {
            existingByKey.put(t.getDepartmentKey(), t);
        }

        List<SlaTarget> toSave = new ArrayList<>();
        for (UpdateSlaTargetInput input : request.targets()) {
            String key = normalizeDepartmentKey(input.departmentKey());
            if (key == null) {
                throw new IllegalArgumentException("Unsupported department key: " + input.departmentKey());
            }
            if (input.fulfilmentTargetSeconds() < input.responseTargetSeconds()) {
                throw new IllegalArgumentException(
                        "Fulfilment target must be greater than or equal to response target for " + key + ".");
            }
            SlaTarget target = existingByKey.get(key);
            if (target == null) {
                target = new SlaTarget(
                        hotel,
                        key,
                        displayNameForKey(key),
                        input.responseTargetSeconds(),
                        input.fulfilmentTargetSeconds(),
                        input.goalPercent()
                );
                existingByKey.put(key, target);
            } else {
                target.setResponseTargetSeconds(input.responseTargetSeconds());
                target.setFulfilmentTargetSeconds(input.fulfilmentTargetSeconds());
                target.setGoalPercent(input.goalPercent());
            }
            toSave.add(target);
        }
        slaTargetRepository.saveAll(toSave);
        if (realtimeService != null) {
            realtimeService.publishHotelEventAfterCommit(hotel.getId(), "SLA_TARGETS_UPDATED", null);
        }
        return slaTargetRepository.findByHotelIdOrderByDisplayNameAsc(hotel.getId()).stream()
                .sorted(Comparator.comparingInt(t -> targetSortOrder(t.getDepartmentKey())))
                .map(SlaService::toTargetDto)
                .toList();
    }

    @Transactional
    public SlaMonitorResponse getMonitor(
            String slug,
            AuthenticatedUserPrincipal principal,
            String rangeParam,
            String departmentFilterParam,
            String scopeParam,
            Instant asOfOverride) {
        Hotel hotel = findHotelOrThrow(slug);
        Instant asOf = asOfOverride != null ? asOfOverride : Instant.now();
        String range = normalizeRange(rangeParam);
        String scope = scopeParam != null && "mine".equalsIgnoreCase(scopeParam.trim()) ? "mine" : "all";

        List<SlaTarget> targets = ensureDefaultTargets(hotel);
        Map<String, SlaTarget> targetMap = new LinkedHashMap<>();
        for (SlaTarget t : targets) {
            targetMap.put(t.getDepartmentKey(), t);
        }

        boolean isDeptScopedRole = principal != null
                && (principal.getRole() == Role.FULFILLER || principal.getRole() == Role.SUPERVISOR);
        boolean canManageTargets = principal != null
                && (principal.getRole() == Role.ADMIN || principal.getRole() == Role.GENERAL_MANAGER);

        String forcedDeptKey = isDeptScopedRole ? normalizeDepartmentKey(principal.getDepartmentName()) : null;
        String effectiveDeptFilter = isDeptScopedRole
                ? (forcedDeptKey != null ? forcedDeptKey : "__none__")
                : normalizeDepartmentKeyOrAll(departmentFilterParam);

        Map<Long, String> departmentNamesById = new HashMap<>();
        for (Department d : departmentRepository.findByHotelIdOrderByNameAsc(hotel.getId())) {
            departmentNamesById.put(d.getId(), d.getName());
        }

        List<RawServiceRequest> allRaw = new ArrayList<>();
        collectRoomServiceRequests(hotel.getId(), departmentNamesById, targetMap, allRaw);
        collectGuestOrders(hotel.getId(), targetMap, allRaw);
        collectMaintenanceIssues(hotel.getId(), targetMap, allRaw);
        collectFrontDeskRequests(hotel.getId(), targetMap, allRaw);

        // Apply department scoping first (strict server-side RBAC for Fulfiller / Supervisor)
        List<RawServiceRequest> scopedRaw = allRaw.stream()
                .filter(r -> !r.cancelled() && r.receivedAt() != null)
                .filter(r -> "all".equals(effectiveDeptFilter) || effectiveDeptFilter.equals(r.departmentKey()))
                .filter(r -> {
                    if (!"mine".equals(scope) || principal == null) {
                        return true;
                    }
                    // In "mine" scope, show tasks assigned to this staff member plus unassigned items waiting in their team queue.
                    return Objects.equals(r.assigneeId(), principal.getUserId()) || r.assigneeId() == null;
                })
                .toList();

        Instant rangeCutoff = computeRangeCutoff(range, asOf);
        List<RawServiceRequest> filteredRaw = rangeCutoff == null
                ? scopedRaw
                : scopedRaw.stream()
                        .filter(r -> !r.receivedAt().isBefore(rangeCutoff) || r.deliveredAt() == null)
                        .toList();

        List<SlaRequestItemDto> evaluated = SlaCalculator.evaluateAll(filteredRaw, asOf);

        int overallGoal = resolveOverallGoalPercent(targets, effectiveDeptFilter);
        SlaMetricsDto overallMetrics = SlaCalculator.computeMetrics(evaluated, overallGoal);

        List<SlaTeamBreakdownDto> teams = buildTeamBreakdown(targets, evaluated, forcedDeptKey);

        int activeCount = (int) evaluated.stream().filter(i -> !i.delivered()).count();
        int breachCount = (int) evaluated.stream().filter(SlaRequestItemDto::breached).count();
        int completedCount = (int) evaluated.stream().filter(SlaRequestItemDto::delivered).count();

        List<SlaTarget> responseTargets = isDeptScopedRole
                ? targets.stream()
                        .filter(t -> effectiveDeptFilter.equals(t.getDepartmentKey()))
                        .toList()
                : targets;

        return new SlaMonitorResponse(
                hotel.getSlug(),
                hotel.getName(),
                scope,
                effectiveDeptFilter,
                asOf.toString(),
                range,
                canManageTargets,
                overallMetrics,
                responseTargets.stream().map(SlaService::toTargetDto).toList(),
                teams,
                evaluated,
                activeCount,
                breachCount,
                completedCount
        );
    }

    private void collectRoomServiceRequests(
            Long hotelId,
            Map<Long, String> departmentNamesById,
            Map<String, SlaTarget> targetMap,
            List<RawServiceRequest> out) {
        List<RoomServiceRequest> rows = roomServiceRequestRepository.findByHotelIdOrderByCreatedAtDesc(hotelId);
        for (RoomServiceRequest req : rows) {
            boolean cancelled = req.getStatus() == RoomServiceRequest.Status.CANCELLED;
            String rawDeptName = departmentNamesById.getOrDefault(req.getDepartmentId(), "Housekeeping");
            String deptKey = normalizeDepartmentKey(rawDeptName);
            if (deptKey == null) deptKey = DEPT_HOUSEKEEPING;
            SlaTarget target = targetMap.get(deptKey);
            int respTarget = target != null ? target.getResponseTargetSeconds() : FALLBACK_RESPONSE_SECONDS;
            int fulfTarget = target != null ? target.getFulfilmentTargetSeconds() : FALLBACK_FULFILMENT_SECONDS;

            Instant acknowledgedAt = req.getAcknowledgedAt();
            Instant deliveredAt = req.getDeliveredAt();

            // Historical fallback for pre-V17 rows (never counting Guest or automatic routing as a response)
            if (acknowledgedAt == null || (deliveredAt == null && req.getStatus() == RoomServiceRequest.Status.COMPLETED)) {
                for (RoomServiceRequest.Event event : req.getEvents()) {
                    if (event == null || event.getAt() == null) continue;
                    String actorLower = event.getActor() == null ? "" : event.getActor().toLowerCase(Locale.ROOT);
                    boolean isHumanStaff = !actorLower.equals("guest")
                            && !actorLower.contains("auto-dispatch")
                            && !actorLower.contains("auto-route");
                    if (acknowledgedAt == null && isHumanStaff && (
                            event.getStatus() == RoomServiceRequest.Status.IN_PROGRESS
                                    || event.getStatus() == RoomServiceRequest.Status.UNDER_REVIEW
                                    || event.getStatus() == RoomServiceRequest.Status.COMPLETED)) {
                        acknowledgedAt = event.getAt();
                    }
                    if (deliveredAt == null && event.getStatus() == RoomServiceRequest.Status.COMPLETED) {
                        deliveredAt = event.getAt();
                    }
                }
            }
            if (deliveredAt != null && acknowledgedAt == null) {
                acknowledgedAt = deliveredAt;
            }

            boolean escalated = req.getStatus() == RoomServiceRequest.Status.ESCALATED;
            boolean onHold = req.getStatus() == RoomServiceRequest.Status.UNDER_REVIEW;

            out.add(new RawServiceRequest(
                    "rs-" + req.getId(),
                    "ROOM_SERVICE",
                    "RS-" + req.getId().toString().substring(0, 8).toUpperCase(Locale.ROOT),
                    req.getRoomNumber(),
                    req.getTitle(),
                    displayNameForKey(deptKey),
                    deptKey,
                    rawDeptName,
                    req.getAssigneeId(),
                    req.getAssigneeName(),
                    req.getStatus().name(),
                    escalated,
                    onHold,
                    cancelled,
                    req.getCreatedAt(),
                    acknowledgedAt,
                    deliveredAt,
                    respTarget,
                    fulfTarget
            ));
        }
    }

    private void collectGuestOrders(
            Long hotelId,
            Map<String, SlaTarget> targetMap,
            List<RawServiceRequest> out) {
        SlaTarget target = targetMap.get(DEPT_DINING);
        int respTarget = target != null ? target.getResponseTargetSeconds() : 180;
        int fulfTarget = target != null ? target.getFulfilmentTargetSeconds() : 2100;
        ZoneId zone = ZoneId.systemDefault();

        for (GuestOrder order : guestOrderRepository.findByHotelIdOrderByCreatedAtDesc(hotelId)) {
            if (order.getCreatedAt() == null) continue;
            String status = order.getStatus() != null ? order.getStatus().trim() : "Order Placed";
            String lower = status.toLowerCase(Locale.ROOT);
            boolean cancelled = lower.equals("cancelled") || lower.equals("rejected");
            boolean isDeliveredStatus = lower.equals("delivered") || lower.equals("completed");
            boolean isAckStatus = isDeliveredStatus
                    || lower.equals("confirmed")
                    || lower.equals("accepted")
                    || lower.equals("preparing")
                    || lower.equals("in progress")
                    || lower.equals("ready")
                    || lower.equals("out for delivery");

            Instant receivedAt = order.getCreatedAt().atZone(zone).toInstant();
            Instant acknowledgedAt = order.getAcknowledgedAt() != null
                    ? order.getAcknowledgedAt().atZone(zone).toInstant()
                    : (isAckStatus && order.getUpdatedAt() != null ? order.getUpdatedAt().atZone(zone).toInstant() : null);
            Instant deliveredAt = order.getDeliveredAt() != null
                    ? order.getDeliveredAt().atZone(zone).toInstant()
                    : (isDeliveredStatus && order.getUpdatedAt() != null ? order.getUpdatedAt().atZone(zone).toInstant() : null);
            if (deliveredAt != null && acknowledgedAt == null) {
                acknowledgedAt = deliveredAt;
            }

            out.add(new RawServiceRequest(
                    "ord-" + order.getId(),
                    "DINING_ORDER",
                    order.getOrderRef(),
                    order.getRoomNumber(),
                    "In-room dining · " + truncate(order.getItemsSummary(), 60),
                    "Dining",
                    DEPT_DINING,
                    "Dining",
                    null,
                    null,
                    status,
                    false,
                    false,
                    cancelled,
                    receivedAt,
                    acknowledgedAt,
                    deliveredAt,
                    respTarget,
                    fulfTarget
            ));
        }
    }

    private void collectMaintenanceIssues(
            Long hotelId,
            Map<String, SlaTarget> targetMap,
            List<RawServiceRequest> out) {
        SlaTarget target = targetMap.get(DEPT_MAINTENANCE);
        int respTarget = target != null ? target.getResponseTargetSeconds() : 300;
        int fulfTarget = target != null ? target.getFulfilmentTargetSeconds() : 1800;
        ZoneId zone = ZoneId.systemDefault();

        for (MaintenanceIssue issue : maintenanceIssueRepository.findByHotelIdOrderByCreatedAtDesc(hotelId)) {
            if (issue.getCreatedAt() == null) continue;
            String status = issue.getStatus() != null ? issue.getStatus().trim() : "Unassigned";
            String lower = status.toLowerCase(Locale.ROOT);
            boolean cancelled = lower.equals("cancelled");

            Instant receivedAt = issue.getCreatedAt().atZone(zone).toInstant();
            Instant acknowledgedAt = issue.getAcknowledgedAt() != null
                    ? issue.getAcknowledgedAt().atZone(zone).toInstant()
                    : null;
            Instant deliveredAt = issue.getDeliveredAt() != null
                    ? issue.getDeliveredAt().atZone(zone).toInstant()
                    : null;

            // Historical fallback from ISO-8601 timeline_json entries
            if (acknowledgedAt == null || deliveredAt == null) {
                List<Map<String, Object>> timeline = readJsonList(issue.getTimelineJson());
                for (Map<String, Object> entry : timeline) {
                    String st = String.valueOf(entry.getOrDefault("status", "")).trim().toLowerCase(Locale.ROOT);
                    Instant at = parseInstantOrNull(entry.get("at"));
                    if (at == null) continue;
                    if (acknowledgedAt == null && (
                            st.equals("accepted") || st.equals("acknowledged") || st.equals("on the way")
                                    || st.equals("in progress") || st.equals("working") || st.equals("repairing")
                                    || st.equals("awaiting inspection") || st.equals("completed") || st.equals("resolved"))) {
                        acknowledgedAt = at;
                    }
                    if (deliveredAt == null && (
                            st.equals("awaiting inspection") || st.equals("completed") || st.equals("resolved"))) {
                        deliveredAt = at;
                    }
                }
            }
            if (deliveredAt != null && acknowledgedAt == null) {
                acknowledgedAt = deliveredAt;
            }

            boolean escalated = lower.contains("escalat");
            boolean onHold = lower.equals("on hold");

            out.add(new RawServiceRequest(
                    "mt-" + issue.getId(),
                    "MAINTENANCE",
                    issue.getIssueRef(),
                    issue.getRoomNumber(),
                    issue.getTitle(),
                    issue.getCategory(),
                    DEPT_MAINTENANCE,
                    "Maintenance",
                    issue.getAssigneeId(),
                    issue.getAssigneeName(),
                    status,
                    escalated,
                    onHold,
                    cancelled,
                    receivedAt,
                    acknowledgedAt,
                    deliveredAt,
                    respTarget,
                    fulfTarget
            ));
        }
    }

    private void collectFrontDeskRequests(
            Long hotelId,
            Map<String, SlaTarget> targetMap,
            List<RawServiceRequest> out) {
        SlaTarget target = targetMap.get(DEPT_FRONT_DESK);
        int respTarget = target != null ? target.getResponseTargetSeconds() : 180;
        int fulfTarget = target != null ? target.getFulfilmentTargetSeconds() : 900;
        ZoneId zone = ZoneId.systemDefault();

        for (FrontDeskRequest req : frontDeskRequestRepository.findByHotelIdOrderByCreatedAtDesc(hotelId)) {
            if (req.getCreatedAt() == null) continue;
            String status = req.getStatus() != null ? req.getStatus().trim() : "Submitted";
            String lower = status.toLowerCase(Locale.ROOT);
            boolean cancelled = lower.equals("cancelled") || lower.equals("rejected");
            boolean isDeliveredStatus = lower.equals("completed") || lower.equals("resolved");
            boolean isAckStatus = isDeliveredStatus || lower.equals("acknowledged");

            Instant receivedAt = req.getCreatedAt().atZone(zone).toInstant();
            Instant acknowledgedAt = req.getAcknowledgedAt() != null
                    ? req.getAcknowledgedAt().atZone(zone).toInstant()
                    : (isAckStatus && req.getUpdatedAt() != null ? req.getUpdatedAt().atZone(zone).toInstant() : null);
            Instant deliveredAt = req.getDeliveredAt() != null
                    ? req.getDeliveredAt().atZone(zone).toInstant()
                    : (isDeliveredStatus && req.getUpdatedAt() != null ? req.getUpdatedAt().atZone(zone).toInstant() : null);
            if (deliveredAt != null && acknowledgedAt == null) {
                acknowledgedAt = deliveredAt;
            }

            boolean escalated = lower.equals("escalated");
            String room = req.getRoomNumber() != null && !req.getRoomNumber().isBlank() ? req.getRoomNumber() : "Desk";

            out.add(new RawServiceRequest(
                    "fd-" + req.getId(),
                    "FRONT_DESK",
                    req.getRequestRef(),
                    room,
                    req.getCategory(),
                    "Front desk",
                    DEPT_FRONT_DESK,
                    "Front desk",
                    null,
                    req.getAssigneeName(),
                    status,
                    escalated,
                    false,
                    cancelled,
                    receivedAt,
                    acknowledgedAt,
                    deliveredAt,
                    respTarget,
                    fulfTarget
            ));
        }
    }

    private List<SlaTeamBreakdownDto> buildTeamBreakdown(
            List<SlaTarget> targets,
            List<SlaRequestItemDto> evaluated,
            String forcedDeptKey) {
        Map<String, List<SlaRequestItemDto>> grouped = new LinkedHashMap<>();
        for (SlaTarget t : targets) {
            if (forcedDeptKey != null && !forcedDeptKey.equals(t.getDepartmentKey())) {
                continue;
            }
            grouped.put(t.getDepartmentKey(), new ArrayList<>());
        }
        for (SlaRequestItemDto item : evaluated) {
            if (grouped.containsKey(item.departmentKey())) {
                grouped.get(item.departmentKey()).add(item);
            }
        }
        List<SlaTeamBreakdownDto> teams = new ArrayList<>();
        for (SlaTarget t : targets) {
            List<SlaRequestItemDto> teamItems = grouped.get(t.getDepartmentKey());
            if (teamItems == null) continue;
            SlaMetricsDto m = SlaCalculator.computeMetrics(teamItems, t.getGoalPercent());
            int active = (int) teamItems.stream().filter(i -> !i.delivered()).count();
            int breaches = (int) teamItems.stream().filter(SlaRequestItemDto::breached).count();
            int completed = (int) teamItems.stream().filter(SlaRequestItemDto::delivered).count();
            teams.add(new SlaTeamBreakdownDto(
                    t.getDepartmentKey(),
                    t.getDisplayName(),
                    t.getResponseTargetSeconds(),
                    t.getFulfilmentTargetSeconds(),
                    t.getGoalPercent(),
                    active,
                    breaches,
                    completed,
                    m
            ));
        }
        return teams;
    }

    private List<SlaTarget> ensureDefaultTargets(Hotel hotel) {
        List<SlaTarget> existing = slaTargetRepository.findByHotelIdOrderByDisplayNameAsc(hotel.getId());
        Set<String> presentKeys = new HashSet<>();
        for (SlaTarget t : existing) {
            presentKeys.add(t.getDepartmentKey());
        }
        List<SlaTarget> missing = new ArrayList<>();
        for (DefaultTarget def : DEFAULT_TARGETS) {
            if (!presentKeys.contains(def.key())) {
                missing.add(new SlaTarget(hotel, def.key(), def.displayName(),
                        def.responseSeconds(), def.fulfilmentSeconds(), def.goalPercent()));
            }
        }
        if (!missing.isEmpty()) {
            existing = new ArrayList<>(existing);
            existing.addAll(slaTargetRepository.saveAll(missing));
        }
        return existing.stream()
                .sorted(Comparator.comparingInt(t -> targetSortOrder(t.getDepartmentKey())))
                .toList();
    }

    private int resolveOverallGoalPercent(List<SlaTarget> targets, String deptFilter) {
        if (!"all".equals(deptFilter)) {
            return targets.stream()
                    .filter(t -> deptFilter.equals(t.getDepartmentKey()))
                    .map(SlaTarget::getGoalPercent)
                    .findFirst()
                    .orElse(FALLBACK_GOAL_PERCENT);
        }
        if (targets.isEmpty()) {
            return FALLBACK_GOAL_PERCENT;
        }
        return (int) Math.round(targets.stream().mapToInt(SlaTarget::getGoalPercent).average().orElse(FALLBACK_GOAL_PERCENT));
    }

    private static Instant computeRangeCutoff(String range, Instant asOf) {
        ZoneId zone = ZoneId.systemDefault();
        LocalDate today = asOf.atZone(zone).toLocalDate();
        return switch (range) {
            case "today" -> today.atStartOfDay(zone).toInstant();
            case "7d" -> today.minusDays(6).atStartOfDay(zone).toInstant();
            case "30d" -> today.minusDays(29).atStartOfDay(zone).toInstant();
            default -> null;
        };
    }

    private static String normalizeRange(String raw) {
        if (raw == null || raw.isBlank()) return "today";
        return switch (raw.trim().toLowerCase(Locale.ROOT)) {
            case "today" -> "today";
            case "7d", "week" -> "7d";
            case "30d", "month" -> "30d";
            case "all" -> "all";
            default -> "today";
        };
    }

    private static String normalizeDepartmentKeyOrAll(String raw) {
        if (raw == null || raw.isBlank() || "all".equalsIgnoreCase(raw.trim())) {
            return "all";
        }
        String key = normalizeDepartmentKey(raw);
        return key != null ? key : "all";
    }

    public static String normalizeDepartmentKey(String raw) {
        if (raw == null || raw.isBlank()) return null;
        String lower = raw.trim().toLowerCase(Locale.ROOT);
        if (lower.equals(DEPT_HOUSEKEEPING) || lower.contains("house") || lower.contains("clean")) return DEPT_HOUSEKEEPING;
        if (lower.equals(DEPT_DINING) || lower.contains("din") || lower.contains("food") || lower.contains("fnb") || lower.contains("bev") || lower.contains("kitchen")) return DEPT_DINING;
        if (lower.equals(DEPT_MAINTENANCE) || lower.contains("maint") || lower.contains("eng") || lower.contains("plumb")) return DEPT_MAINTENANCE;
        if (lower.equals(DEPT_FRONT_DESK) || lower.contains("front") || lower.contains("desk") || lower.contains("concierge")) return DEPT_FRONT_DESK;
        if (lower.equals(DEPT_SPA) || lower.contains("spa") || lower.contains("well")) return DEPT_SPA;
        return null;
    }

    private static String displayNameForKey(String key) {
        for (DefaultTarget d : DEFAULT_TARGETS) {
            if (d.key().equals(key)) return d.displayName();
        }
        return key;
    }

    private static int targetSortOrder(String key) {
        for (int i = 0; i < DEFAULT_TARGETS.size(); i++) {
            if (DEFAULT_TARGETS.get(i).key().equals(key)) return i;
        }
        return 99;
    }

    private static SlaTargetDto toTargetDto(SlaTarget t) {
        return new SlaTargetDto(
                t.getDepartmentKey(),
                t.getDisplayName(),
                t.getResponseTargetSeconds(),
                t.getFulfilmentTargetSeconds(),
                t.getGoalPercent(),
                t.getUpdatedAt() != null ? t.getUpdatedAt().toString() : null
        );
    }

    private Hotel findHotelOrThrow(String slug) {
        String normalized = slug != null ? slug.trim().toLowerCase(Locale.ROOT) : "";
        return hotelRepository.findBySlug(normalized)
                .orElseThrow(() -> new ResourceNotFoundException("Hotel not found for slug: " + slug));
    }

    private List<Map<String, Object>> readJsonList(String json) {
        if (json == null || json.isBlank()) return List.of();
        try {
            return objectMapper.readValue(json, new TypeReference<>() {});
        } catch (Exception ignored) {
            return List.of();
        }
    }

    private static Instant parseInstantOrNull(Object raw) {
        if (raw == null) return null;
        try {
            return Instant.parse(String.valueOf(raw).trim());
        } catch (Exception ignored) {
            return null;
        }
    }

    private static String truncate(String s, int max) {
        if (s == null || s.isBlank()) return "Order";
        String trimmed = s.trim();
        return trimmed.length() <= max ? trimmed : trimmed.substring(0, max - 1) + "…";
    }
}
