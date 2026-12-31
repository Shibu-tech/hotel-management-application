package com.hotel.backend.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.hotel.backend.dto.TaskReassignmentDtos.ApproveReassignmentRequest;
import com.hotel.backend.dto.TaskReassignmentDtos.CreateReassignmentRequest;
import com.hotel.backend.dto.TaskReassignmentDtos.RejectReassignmentRequest;
import com.hotel.backend.dto.TaskReassignmentDtos.ReplacementRecommendationDto;
import com.hotel.backend.dto.TaskReassignmentDtos.TaskReassignmentDto;
import com.hotel.backend.exception.ResourceNotFoundException;
import com.hotel.backend.model.Hotel;
import com.hotel.backend.model.MaintenanceIssue;
import com.hotel.backend.model.Role;
import com.hotel.backend.model.RoomServiceRequest;
import com.hotel.backend.model.RoomServiceRequest.Status;
import com.hotel.backend.model.TaskReassignmentRequest;
import com.hotel.backend.model.User;
import com.hotel.backend.repository.HotelRepository;
import com.hotel.backend.repository.MaintenanceIssueRepository;
import com.hotel.backend.repository.RoomServiceRequestRepository;
import com.hotel.backend.repository.TaskReassignmentRequestRepository;
import com.hotel.backend.repository.UserRepository;
import com.hotel.backend.security.AuthenticatedUserPrincipal;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

@Service
public class TaskReassignmentService {

    private static final int DEFAULT_MAX_WORKLOAD = 5;

    private final TaskReassignmentRequestRepository reassignmentRepository;
    private final HotelRepository hotelRepository;
    private final UserRepository userRepository;
    private final MaintenanceIssueRepository maintenanceIssueRepository;
    private final RoomServiceRequestRepository roomServiceRequestRepository;
    private final FrontDeskNotificationService notificationService;
    private final FrontDeskRealtimeService realtimeService;
    private final ObjectMapper objectMapper;

    public TaskReassignmentService(
            TaskReassignmentRequestRepository reassignmentRepository,
            HotelRepository hotelRepository,
            UserRepository userRepository,
            MaintenanceIssueRepository maintenanceIssueRepository,
            RoomServiceRequestRepository roomServiceRequestRepository,
            FrontDeskNotificationService notificationService,
            FrontDeskRealtimeService realtimeService,
            ObjectMapper objectMapper) {
        this.reassignmentRepository = reassignmentRepository;
        this.hotelRepository = hotelRepository;
        this.userRepository = userRepository;
        this.maintenanceIssueRepository = maintenanceIssueRepository;
        this.roomServiceRequestRepository = roomServiceRequestRepository;
        this.notificationService = notificationService;
        this.realtimeService = realtimeService;
        this.objectMapper = objectMapper;
    }

    @Transactional(readOnly = true)
    public List<TaskReassignmentDto> listForHotel(String slug, String department, String status) {
        Hotel hotel = resolveHotel(slug);
        List<TaskReassignmentRequest> rows = (status != null && !status.isBlank() && !"all".equalsIgnoreCase(status))
                ? reassignmentRepository.findByHotelIdAndStatusOrderByCreatedAtDesc(
                        hotel.getId(), status.trim().toUpperCase(Locale.ROOT))
                : reassignmentRepository.findByHotelIdOrderByCreatedAtDesc(hotel.getId());

        if (department != null && !department.isBlank()) {
            String deptFilter = department.trim().toLowerCase(Locale.ROOT);
            rows = rows.stream()
                    .filter(r -> matchesDepartment(r.getDepartment(), deptFilter))
                    .toList();
        }
        return rows.stream().map(TaskReassignmentDto::fromEntity).toList();
    }

    @Transactional(readOnly = true)
    public List<TaskReassignmentDto> listMine(String slug, AuthenticatedUserPrincipal principal) {
        Hotel hotel = resolveHotel(slug);
        if (principal == null || principal.getUserId() == null) {
            return List.of();
        }
        return reassignmentRepository
                .findByHotelIdAndRequesterIdOrderByCreatedAtDesc(hotel.getId(), principal.getUserId())
                .stream()
                .map(TaskReassignmentDto::fromEntity)
                .toList();
    }

    @Transactional
    public TaskReassignmentDto createRequest(
            String slug, CreateReassignmentRequest input, AuthenticatedUserPrincipal principal) {
        Hotel hotel = resolveHotel(slug);
        if (principal == null || principal.getUserId() == null) {
            throw new IllegalArgumentException("Authenticated employee is required.");
        }
        User requester = userRepository.findByIdAndHotelIdWithDepartment(principal.getUserId(), hotel.getId())
                .orElseThrow(() -> new ResourceNotFoundException("Employee account not found in this hotel."));

        String sourceType = normalizeSourceType(input.sourceType());
        String sourceId = input.sourceId().trim();
        String reason = input.reason().trim();

        // Update existing PENDING request for the same task rather than creating duplicates
        TaskReassignmentRequest entity = reassignmentRepository
                .findFirstByHotelIdAndSourceTypeAndSourceIdAndStatusOrderByCreatedAtDesc(
                        hotel.getId(), sourceType, sourceId, "PENDING")
                .orElseGet(TaskReassignmentRequest::new);

        entity.setHotel(hotel);
        entity.setSourceType(sourceType);
        entity.setSourceId(truncate(sourceId, 80, "task"));
        entity.setTaskRef(truncate(
                input.taskRef() != null && !input.taskRef().isBlank() ? input.taskRef().trim() : sourceId,
                80,
                sourceId));
        entity.setTaskTitle(truncate(input.taskTitle().trim(), 240, "Task"));
        entity.setCategory(input.category() != null && !input.category().isBlank()
                ? truncate(input.category().trim(), 80, null)
                : null);
        entity.setDepartment(truncate(
                input.department() != null && !input.department().isBlank()
                        ? input.department().trim()
                        : (requester.getDepartment() != null ? requester.getDepartment().getName() : "Operations"),
                120,
                "Operations"));
        entity.setRoomNumber(input.roomNumber() != null && !input.roomNumber().isBlank()
                ? truncate(input.roomNumber().trim(), 40, null)
                : null);
        entity.setFloorLabel(input.floorLabel() != null && !input.floorLabel().isBlank()
                ? truncate(input.floorLabel().trim(), 40, null)
                : extractFloorLabel(input.roomNumber()));
        entity.setPriority(normalizePriority(input.priority()));
        entity.setRequesterId(requester.getId());
        entity.setRequesterEmployeeCode(requester.getEmployeeCode());
        entity.setRequesterName(truncate(requester.getFullName(), 120, "Staff"));
        entity.setReason(truncate(reason, 1000, reason));
        entity.setStatus("PENDING");

        TaskReassignmentRequest saved = reassignmentRepository.save(entity);

        notificationService.createNotification(
                hotel,
                null,
                "TASK_REASSIGN_REQUEST",
                "Task Reassignment Request",
                requester.getFullName() + " requested reassignment for \"" + saved.getTaskTitle() + "\""
                        + (saved.getRoomNumber() != null ? " (Room " + saved.getRoomNumber() + ")" : "")
                        + ". Reason: " + saved.getReason(),
                saved.getRoomNumber(),
                requester.getFullName(),
                "workload"
        );

        realtimeService.publishHotelEventAfterCommit(hotel.getId(), "TASK_REASSIGNMENT_CREATED", saved.getId());
        return TaskReassignmentDto.fromEntity(saved);
    }

    @Transactional(readOnly = true)
    public List<ReplacementRecommendationDto> getRecommendations(String slug, Long requestId) {
        Hotel hotel = resolveHotel(slug);
        TaskReassignmentRequest req = reassignmentRepository.findByIdAndHotelId(requestId, hotel.getId())
                .orElseThrow(() -> new ResourceNotFoundException("Task reassignment request not found."));

        List<User> allHotelUsers = userRepository.findByHotelIdWithDepartment(hotel.getId());
        List<MaintenanceIssue> allMaint = maintenanceIssueRepository.findByHotelIdOrderByCreatedAtDesc(hotel.getId());
        List<RoomServiceRequest> allRs = roomServiceRequestRepository.findByHotelIdOrderByCreatedAtDesc(hotel.getId());

        Integer targetFloor = extractFloorNumber(req.getFloorLabel(), req.getRoomNumber());
        String reqCategory = req.getCategory() != null ? req.getCategory().trim().toLowerCase(Locale.ROOT) : "";
        String reqTitleLower = req.getTaskTitle() != null ? req.getTaskTitle().trim().toLowerCase(Locale.ROOT) : "";
        String deptFilter = req.getDepartment() != null ? req.getDepartment().trim().toLowerCase(Locale.ROOT) : "";

        List<ReplacementRecommendationDto> scored = new ArrayList<>();

        for (User u : allHotelUsers) {
            if (!u.isActive() || u.getRole() != Role.FULFILLER) continue;
            if (req.getRequesterId() != null && req.getRequesterId().equals(u.getId())) continue;
            String userDept = u.getDepartment() != null ? u.getDepartment().getName() : "";
            if (!deptFilter.isBlank() && !matchesDepartment(userDept, deptFilter)) continue;

            // Count active tasks & collect floor locations + skill/category history
            int activeTasks = 0;
            Set<Integer> activeFloors = new LinkedHashSet<>();
            Set<String> skills = new LinkedHashSet<>();
            boolean hasCategoryExperience = false;

            if (!userDept.isBlank()) {
                skills.add(userDept);
            }

            for (MaintenanceIssue mi : allMaint) {
                if (!u.getId().equals(mi.getAssigneeId())) continue;
                String cat = mi.getCategory() != null ? mi.getCategory().trim() : "";
                if (!cat.isBlank()) {
                    skills.add(cat);
                    String catLower = cat.toLowerCase(Locale.ROOT);
                    if ((!reqCategory.isBlank() && (catLower.contains(reqCategory) || reqCategory.contains(catLower)))
                            || (!reqTitleLower.isBlank() && reqTitleLower.contains(catLower))) {
                        hasCategoryExperience = true;
                    }
                }
                if (isActiveMaintenanceStatus(mi.getStatus())) {
                    activeTasks++;
                    Integer fl = extractFloorNumber(null, mi.getRoomNumber());
                    if (fl != null) activeFloors.add(fl);
                }
            }

            for (RoomServiceRequest rs : allRs) {
                if (!u.getId().equals(rs.getAssigneeId())) continue;
                if (rs.getStatus() != Status.COMPLETED && rs.getStatus() != Status.CANCELLED) {
                    activeTasks++;
                    Integer fl = extractFloorNumber(null, rs.getRoomNumber());
                    if (fl != null) activeFloors.add(fl);
                }
                if ("ROOM_SERVICE".equalsIgnoreCase(req.getSourceType())) {
                    hasCategoryExperience = true;
                }
            }

            int maxWorkload = DEFAULT_MAX_WORKLOAD;
            int remaining = Math.max(0, maxWorkload - activeTasks);
            String dutyStatus = normalizeDutyStatus(u.getDutyStatus());

            int score = 0;
            List<String> matchReasons = new ArrayList<>();

            // 1. Duty status (40 pts)
            switch (dutyStatus) {
                case "ON_DUTY" -> {
                    score += 40;
                    matchReasons.add("On duty");
                }
                case "BREAK" -> {
                    score += 10;
                    matchReasons.add("On break");
                }
                default -> matchReasons.add("Off duty");
            }

            // 2. Capacity (35 pts)
            int capacityPts = (int) Math.round((remaining * 35.0) / maxWorkload);
            score += Math.min(35, capacityPts);
            if (remaining > 0) {
                matchReasons.add(remaining + "/" + maxWorkload + " slots free");
            } else {
                matchReasons.add("At capacity");
            }

            // 3. Skills & category match (15 pts)
            if (hasCategoryExperience) {
                score += 15;
                matchReasons.add(!reqCategory.isBlank() ? capitalize(reqCategory) + " skill match" : "Matching skill");
            } else {
                score += 8;
                matchReasons.add("Same department");
            }

            // 4. Location / floor proximity (10 pts)
            String locationSummary;
            if (targetFloor != null && activeFloors.contains(targetFloor)) {
                score += 10;
                locationSummary = "Active on Floor " + targetFloor;
                matchReasons.add("Same floor (F" + targetFloor + ")");
            } else if (targetFloor != null && activeFloors.stream().anyMatch(f -> Math.abs(f - targetFloor) == 1)) {
                score += 6;
                int nearest = activeFloors.stream()
                        .min(Comparator.comparingInt(f -> Math.abs(f - targetFloor)))
                        .orElse(targetFloor);
                locationSummary = "Active near Floor " + nearest;
                matchReasons.add("Near Floor " + targetFloor);
            } else if (activeFloors.isEmpty()) {
                score += 5;
                locationSummary = "Available all floors";
                matchReasons.add("Free to travel");
            } else {
                score += 2;
                locationSummary = "On Floor " + activeFloors.iterator().next();
            }

            boolean recommended = "ON_DUTY".equals(dutyStatus) && remaining > 0 && score >= 60;

            scored.add(new ReplacementRecommendationDto(
                    u.getId(),
                    u.getEmployeeCode(),
                    u.getFullName(),
                    userDept,
                    dutyStatus,
                    activeTasks,
                    maxWorkload,
                    remaining,
                    Math.min(100, score),
                    recommended,
                    locationSummary,
                    new ArrayList<>(skills),
                    matchReasons
            ));
        }

        scored.sort(Comparator
                .comparingInt(ReplacementRecommendationDto::score).reversed()
                .thenComparingInt(ReplacementRecommendationDto::activeTasks)
                .thenComparing(ReplacementRecommendationDto::fullName, String.CASE_INSENSITIVE_ORDER));

        // Ensure at least the top eligible ON_DUTY candidate with capacity is marked recommended
        if (!scored.isEmpty() && scored.stream().noneMatch(ReplacementRecommendationDto::recommended)) {
            for (int i = 0; i < scored.size(); i++) {
                ReplacementRecommendationDto c = scored.get(i);
                if ("ON_DUTY".equals(c.dutyStatus()) && c.remainingCapacity() > 0) {
                    scored.set(i, new ReplacementRecommendationDto(
                            c.userId(), c.employeeCode(), c.fullName(), c.department(),
                            c.dutyStatus(), c.activeTasks(), c.maxWorkload(), c.remainingCapacity(),
                            c.score(), true, c.locationSummary(), c.skills(), c.matchReasons()));
                    break;
                }
            }
        }

        return scored;
    }

    @Transactional
    public TaskReassignmentDto approveRequest(
            String slug, Long requestId, ApproveReassignmentRequest input, AuthenticatedUserPrincipal actor) {
        Hotel hotel = resolveHotel(slug);
        TaskReassignmentRequest req = reassignmentRepository.findByIdAndHotelId(requestId, hotel.getId())
                .orElseThrow(() -> new ResourceNotFoundException("Task reassignment request not found."));
        if (!"PENDING".equalsIgnoreCase(req.getStatus())) {
            throw new IllegalStateException("This reassignment request has already been processed.");
        }

        User newAssignee = userRepository.findByIdAndHotelIdWithDepartment(input.newAssigneeId(), hotel.getId())
                .orElseThrow(() -> new ResourceNotFoundException("Selected replacement employee not found."));
        if (!newAssignee.isActive() || newAssignee.getRole() != Role.FULFILLER) {
            throw new IllegalArgumentException("Replacement employee must be an active task fulfiller.");
        }
        if (req.getRequesterId() != null && req.getRequesterId().equals(newAssignee.getId())) {
            throw new IllegalArgumentException("Please select a colleague other than the requesting employee.");
        }
        String newDept = newAssignee.getDepartment() != null ? newAssignee.getDepartment().getName() : "";
        if (!matchesDepartment(newDept, req.getDepartment().toLowerCase(Locale.ROOT))) {
            throw new IllegalArgumentException("Replacement employee must belong to the same department (" + req.getDepartment() + ").");
        }

        String actorName = actor != null ? actor.getFullName() : "Supervisor";
        String note = input.note() != null && !input.note().isBlank() ? truncate(input.note().trim(), 1000, "") : null;

        // Transfer underlying task in DB
        transferUnderlyingTask(hotel, req, newAssignee, actorName, note);

        req.setStatus("REASSIGNED");
        req.setNewAssigneeId(newAssignee.getId());
        req.setNewAssigneeCode(newAssignee.getEmployeeCode());
        req.setNewAssigneeName(newAssignee.getFullName());
        req.setSupervisorNote(note);
        req.setReviewedBy(actorName);
        req.setReviewedAt(LocalDateTime.now());
        TaskReassignmentRequest saved = reassignmentRepository.save(req);

        String roomInfo = saved.getRoomNumber() != null ? " (Room " + saved.getRoomNumber() + ")" : "";
        String noteSuffix = note != null ? " Note: " + note : "";

        // Notify previous employee (requester)
        notificationService.createNotification(
                hotel,
                null,
                "TASK_REASSIGNED_OUT",
                "Task Transferred: " + saved.getTaskTitle(),
                "Your reassignment request for \"" + saved.getTaskTitle() + "\"" + roomInfo
                        + " was approved by " + actorName + ". Transferred to " + newAssignee.getFullName() + "." + noteSuffix,
                saved.getRoomNumber(),
                saved.getRequesterName(),
                "tasks"
        );

        // Notify new employee (replacement assignee)
        notificationService.createNotification(
                hotel,
                null,
                "TASK_REASSIGNED_IN",
                "New Task Assigned: " + saved.getTaskTitle(),
                "\"" + saved.getTaskTitle() + "\"" + roomInfo + " has been reassigned to you from "
                        + saved.getRequesterName() + " by " + actorName + "." + noteSuffix,
                saved.getRoomNumber(),
                newAssignee.getFullName(),
                "tasks"
        );

        realtimeService.publishHotelEventAfterCommit(hotel.getId(), "TASK_REASSIGNMENT_UPDATED", saved.getId());
        return TaskReassignmentDto.fromEntity(saved);
    }

    @Transactional
    public TaskReassignmentDto rejectRequest(
            String slug, Long requestId, RejectReassignmentRequest input, AuthenticatedUserPrincipal actor) {
        Hotel hotel = resolveHotel(slug);
        TaskReassignmentRequest req = reassignmentRepository.findByIdAndHotelId(requestId, hotel.getId())
                .orElseThrow(() -> new ResourceNotFoundException("Task reassignment request not found."));
        if (!"PENDING".equalsIgnoreCase(req.getStatus())) {
            throw new IllegalStateException("This reassignment request has already been processed.");
        }

        String actorName = actor != null ? actor.getFullName() : "Supervisor";
        String reason = truncate(input.reason().trim(), 1000, "Declined by Supervisor");

        req.setStatus("REJECTED");
        req.setSupervisorNote(reason);
        req.setReviewedBy(actorName);
        req.setReviewedAt(LocalDateTime.now());
        TaskReassignmentRequest saved = reassignmentRepository.save(req);

        String roomInfo = saved.getRoomNumber() != null ? " (Room " + saved.getRoomNumber() + ")" : "";
        notificationService.createNotification(
                hotel,
                null,
                "TASK_REASSIGN_REJECTED",
                "Reassignment Request Declined",
                "Your reassignment request for \"" + saved.getTaskTitle() + "\"" + roomInfo
                        + " was declined by " + actorName + ". Reason: " + reason,
                saved.getRoomNumber(),
                saved.getRequesterName(),
                "tasks"
        );

        realtimeService.publishHotelEventAfterCommit(hotel.getId(), "TASK_REASSIGNMENT_UPDATED", saved.getId());
        return TaskReassignmentDto.fromEntity(saved);
    }

    private void transferUnderlyingTask(
            Hotel hotel,
            TaskReassignmentRequest req,
            User newAssignee,
            String actorName,
            String note) {
        String noteText = "Reassigned from " + req.getRequesterName() + " to " + newAssignee.getFullName()
                + (note != null ? " (" + note + ")" : "");

        boolean transferred = false;

        if ("MAINTENANCE".equalsIgnoreCase(req.getSourceType()) || "GENERAL".equalsIgnoreCase(req.getSourceType())) {
            Long issueId = parseMaintenanceId(req.getSourceId());
            MaintenanceIssue target = null;
            if (issueId != null) {
                target = maintenanceIssueRepository.findById(issueId)
                        .filter(i -> i.getHotel() != null && hotel.getId().equals(i.getHotel().getId()))
                        .orElse(null);
            }
            if (target == null) {
                List<MaintenanceIssue> allIssues = maintenanceIssueRepository.findByHotelIdOrderByCreatedAtDesc(hotel.getId());
                String ref = req.getTaskRef() != null ? req.getTaskRef().trim() : "";
                String src = req.getSourceId() != null ? req.getSourceId().trim() : "";
                for (MaintenanceIssue mi : allIssues) {
                    if ((!ref.isBlank() && ref.equalsIgnoreCase(mi.getIssueRef()))
                            || (!src.isBlank() && src.equalsIgnoreCase(mi.getIssueRef()))) {
                        target = mi;
                        break;
                    }
                }
                if (target == null && req.getRoomNumber() != null && req.getTaskTitle() != null) {
                    for (MaintenanceIssue mi : allIssues) {
                        if (req.getRoomNumber().equalsIgnoreCase(mi.getRoomNumber())
                                && req.getTaskTitle().equalsIgnoreCase(mi.getTitle())) {
                            target = mi;
                            break;
                        }
                    }
                }
            }
            if (target != null) {
                target.setAssigneeId(newAssignee.getId());
                target.setAssigneeEmployeeCode(newAssignee.getEmployeeCode());
                target.setAssigneeName(newAssignee.getFullName());
                if ("Blocked".equalsIgnoreCase(target.getStatus())
                        || "Unassigned".equalsIgnoreCase(target.getStatus())
                        || "Reassignment requested".equalsIgnoreCase(target.getStatus())) {
                    target.setStatus("Assigned");
                }
                target.setBlockerDecision(null);
                target.setBlockerReason(null);
                target.setTimelineJson(appendTimeline(target.getTimelineJson(), "Reassigned", actorName, noteText));
                maintenanceIssueRepository.save(target);
                realtimeService.publishHotelEventAfterCommit(hotel.getId(), "MAINTENANCE_UPDATED", target.getId());
                transferred = true;
            }
        }

        if (!transferred && ("ROOM_SERVICE".equalsIgnoreCase(req.getSourceType()) || "GENERAL".equalsIgnoreCase(req.getSourceType()))) {
            try {
                UUID rsId = UUID.fromString(req.getSourceId());
                roomServiceRequestRepository.findByIdAndHotelId(rsId, hotel.getId()).ifPresent(rs -> {
                    rs.assign(newAssignee.getId(), newAssignee.getFullName(), actorName, noteText);
                    roomServiceRequestRepository.save(rs);
                    realtimeService.publishHotelEventAfterCommit(hotel.getId(), "ROOM_SERVICE_UPDATED", null);
                });
            } catch (IllegalArgumentException ignored) {
                // Non-UUID source id
            }
        }
    }

    private Hotel resolveHotel(String slug) {
        return hotelRepository.findBySlug(slug)
                .orElseThrow(() -> new ResourceNotFoundException("Hotel not found for slug: " + slug));
    }

    private String normalizeSourceType(String raw) {
        if (raw == null || raw.isBlank()) return "GENERAL";
        String up = raw.trim().toUpperCase(Locale.ROOT);
        if (up.contains("MAINT")) return "MAINTENANCE";
        if (up.contains("ROOM") || up.equals("RS")) return "ROOM_SERVICE";
        return "GENERAL";
    }

    private String normalizePriority(String raw) {
        if (raw == null || raw.isBlank()) return "normal";
        return truncate(raw.trim().toLowerCase(Locale.ROOT), 24, "normal");
    }

    private String normalizeDutyStatus(String raw) {
        if (raw == null || raw.isBlank()) return "ON_DUTY";
        String up = raw.trim().toUpperCase(Locale.ROOT);
        if (up.contains("BREAK")) return "BREAK";
        if (up.contains("OFF")) return "OFF_DUTY";
        return "ON_DUTY";
    }

    private boolean isActiveMaintenanceStatus(String status) {
        if (status == null) return false;
        String low = status.trim().toLowerCase(Locale.ROOT);
        return !low.equals("completed")
                && !low.equals("delivered")
                && !low.equals("resolved")
                && !low.equals("cancelled")
                && !low.equals("closed");
    }

    private boolean matchesDepartment(String dept, String filterLower) {
        if (dept == null || dept.isBlank()) return false;
        String d = dept.trim().toLowerCase(Locale.ROOT);
        if (d.equals(filterLower) || d.contains(filterLower) || filterLower.contains(d)) return true;
        if ((filterLower.contains("maint") || filterLower.contains("eng"))
                && (d.contains("maint") || d.contains("eng"))) return true;
        if ((filterLower.contains("food") || filterLower.contains("bev") || filterLower.contains("dining"))
                && (d.contains("food") || d.contains("bev") || d.contains("dining") || d.contains("f&b"))) return true;
        if ((filterLower.contains("spa") || filterLower.contains("well"))
                && (d.contains("spa") || d.contains("well"))) return true;
        if (filterLower.contains("house") && d.contains("house")) return true;
        return false;
    }

    private Long parseMaintenanceId(String sourceId) {
        if (sourceId == null) return null;
        String cleaned = sourceId.trim().replace("db-maint-", "");
        try {
            return Long.parseLong(cleaned);
        } catch (NumberFormatException e) {
            return null;
        }
    }

    private String extractFloorLabel(String roomNumber) {
        Integer fl = extractFloorNumber(null, roomNumber);
        return fl != null ? "Floor " + fl : null;
    }

    private Integer extractFloorNumber(String floorLabel, String roomNumber) {
        String candidate = (floorLabel != null && !floorLabel.isBlank()) ? floorLabel : roomNumber;
        if (candidate == null || candidate.isBlank()) return null;
        String trimmed = candidate.trim();
        for (int i = 0; i < trimmed.length(); i++) {
            char c = trimmed.charAt(i);
            if (Character.isDigit(c)) {
                return c - '0';
            }
        }
        return null;
    }

    private String capitalize(String s) {
        if (s == null || s.isBlank()) return s;
        return Character.toUpperCase(s.charAt(0)) + s.substring(1);
    }

    private String appendTimeline(String existingJson, String status, String actor, String note) {
        try {
            List<Map<String, Object>> list = (existingJson != null && !existingJson.isBlank())
                    ? objectMapper.readValue(existingJson, new TypeReference<>() {})
                    : new ArrayList<>();
            Map<String, Object> entry = new LinkedHashMap<>();
            entry.put("status", status);
            entry.put("by", actor);
            entry.put("note", note);
            entry.put("at", Instant.now().toString());
            list.add(entry);
            return objectMapper.writeValueAsString(list);
        } catch (Exception e) {
            return existingJson;
        }
    }

    private String truncate(String val, int max, String fallback) {
        if (val == null || val.isBlank()) return fallback;
        String s = val.trim();
        return s.length() <= max ? s : s.substring(0, max);
    }
}
