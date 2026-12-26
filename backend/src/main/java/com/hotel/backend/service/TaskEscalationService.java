package com.hotel.backend.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.hotel.backend.dto.TaskEscalationDtos.CreateTaskEscalationRequest;
import com.hotel.backend.dto.TaskEscalationDtos.DirectEscalateRequest;
import com.hotel.backend.dto.TaskEscalationDtos.TaskEscalationDto;
import com.hotel.backend.exception.ResourceNotFoundException;
import com.hotel.backend.model.Hotel;
import com.hotel.backend.model.MaintenanceIssue;
import com.hotel.backend.model.Role;
import com.hotel.backend.model.Room;
import com.hotel.backend.model.RoomServiceRequest;
import com.hotel.backend.model.RoomServiceRequest.Status;
import com.hotel.backend.model.TaskEscalation;
import com.hotel.backend.repository.HotelRepository;
import com.hotel.backend.repository.MaintenanceIssueRepository;
import com.hotel.backend.repository.RoomRepository;
import com.hotel.backend.repository.RoomServiceRequestRepository;
import com.hotel.backend.repository.TaskEscalationRepository;
import com.hotel.backend.security.AuthenticatedUserPrincipal;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

@Service
public class TaskEscalationService {

    private final TaskEscalationRepository escalationRepository;
    private final HotelRepository hotelRepository;
    private final MaintenanceIssueRepository maintenanceIssueRepository;
    private final RoomServiceRequestRepository roomServiceRequestRepository;
    private final RoomRepository roomRepository;
    private final FrontDeskNotificationService notificationService;
    private final FrontDeskRealtimeService realtimeService;
    private final ObjectMapper objectMapper;

    public TaskEscalationService(
            TaskEscalationRepository escalationRepository,
            HotelRepository hotelRepository,
            MaintenanceIssueRepository maintenanceIssueRepository,
            RoomServiceRequestRepository roomServiceRequestRepository,
            RoomRepository roomRepository,
            FrontDeskNotificationService notificationService,
            FrontDeskRealtimeService realtimeService,
            ObjectMapper objectMapper) {
        this.escalationRepository = escalationRepository;
        this.hotelRepository = hotelRepository;
        this.maintenanceIssueRepository = maintenanceIssueRepository;
        this.roomServiceRequestRepository = roomServiceRequestRepository;
        this.roomRepository = roomRepository;
        this.notificationService = notificationService;
        this.realtimeService = realtimeService;
        this.objectMapper = objectMapper;
    }

    @Transactional(readOnly = true)
    public List<TaskEscalationDto> listForHotel(
            String slug, String department, boolean gmOnly, AuthenticatedUserPrincipal principal) {
        Hotel hotel = resolveHotel(slug);
        List<TaskEscalation> rows = gmOnly
                ? escalationRepository.findByHotelIdAndStatusInOrderByCreatedAtDesc(
                        hotel.getId(), List.of("ESCALATED", "GM_RESOLVED"))
                : escalationRepository.findByHotelIdOrderByCreatedAtDesc(hotel.getId());

        if (department != null && !department.isBlank() && !gmOnly) {
            String filter = department.trim().toLowerCase(Locale.ROOT);
            rows = rows.stream()
                    .filter(e -> matchesDepartment(e.getDepartment(), filter))
                    .toList();
        }
        return rows.stream().map(TaskEscalationDto::fromEntity).toList();
    }

    @Transactional
    public TaskEscalation recordBlockerInternal(
            Hotel hotel,
            String sourceType,
            String sourceId,
            String taskRef,
            String department,
            String roomNumber,
            String title,
            String priority,
            Long fulfillerId,
            String fulfillerName,
            String blockerReason,
            String photoUrl) {
        if (hotel == null || hotel.getId() == null) {
            return null;
        }
        String normSourceType = normalizeSourceType(sourceType);
        String cleanReason = truncate(blockerReason, 1000, "Operational blocker reported by fulfiller");

        // Update existing PENDING escalation for the same task if one is already open
        TaskEscalation entity = escalationRepository
                .findFirstByHotelIdAndSourceTypeAndSourceIdAndStatusOrderByCreatedAtDesc(
                        hotel.getId(), normSourceType, sourceId, "PENDING")
                .orElseGet(TaskEscalation::new);

        entity.setHotel(hotel);
        entity.setSourceType(normSourceType);
        entity.setSourceId(truncate(sourceId, 80, "task"));
        entity.setTaskRef(truncate(taskRef, 80, sourceId));
        entity.setDepartment(truncate(department, 120, "Operations"));
        entity.setRoomNumber(roomNumber != null && !roomNumber.isBlank() ? truncate(roomNumber.trim(), 40, null) : null);
        entity.setTitle(truncate(title, 240, "Task Blocker"));
        entity.setPriority(normalizePriority(priority));
        entity.setFulfillerId(fulfillerId);
        entity.setFulfillerName(truncate(fulfillerName, 120, "Task Fulfiller"));
        entity.setBlockerReason(cleanReason);
        if (photoUrl != null && !photoUrl.isBlank()) {
            entity.setPhotoUrl(photoUrl.trim());
        }
        entity.setStatus("PENDING");
        entity.setReassignDecision("PENDING");

        TaskEscalation saved = escalationRepository.save(entity);
        publishUpdate(hotel.getId());
        return saved;
    }

    @Transactional
    public TaskEscalationDto createBlocker(
            String slug, CreateTaskEscalationRequest input, AuthenticatedUserPrincipal principal) {
        Hotel hotel = resolveHotel(slug);
        Long fulfillerId = principal != null ? principal.getUserId() : null;
        String fulfillerName = principal != null ? principal.getFullName() : "Task Fulfiller";
        String sourceType = normalizeSourceType(input.sourceType());
        String sourceId = input.sourceId().trim();
        String reason = input.blockerReason().trim();

        // Sync underlying task state when triggered directly via task-escalations endpoint
        if ("MAINTENANCE".equals(sourceType)) {
            Long issueId = parseMaintenanceId(sourceId);
            if (issueId != null) {
                maintenanceIssueRepository.findById(issueId)
                        .filter(i -> i.getHotel() != null && hotel.getId().equals(i.getHotel().getId()))
                        .ifPresent(issue -> {
                            issue.setStatus("Blocked");
                            issue.setBlockerReason(truncate(reason, 1000, reason));
                            issue.setBlockerDecision("PENDING");
                            issue.setTimelineJson(appendTimeline(issue.getTimelineJson(), "Blocked", fulfillerName, reason));
                            maintenanceIssueRepository.save(issue);
                            realtimeService.publishHotelEventAfterCommit(hotel.getId(), "MAINTENANCE_UPDATED", null);
                        });
            }
        }

        TaskEscalation saved = recordBlockerInternal(
                hotel,
                sourceType,
                sourceId,
                input.taskRef() != null && !input.taskRef().isBlank() ? input.taskRef().trim() : sourceId,
                input.department().trim(),
                input.roomNumber(),
                input.title().trim(),
                input.priority(),
                fulfillerId,
                fulfillerName,
                reason,
                input.photoUrl()
        );
        return TaskEscalationDto.fromEntity(saved);
    }

    @Transactional
    public TaskEscalationDto resolveBySupervisor(
            String slug, Long escalationId, String note, AuthenticatedUserPrincipal actor) {
        Hotel hotel = resolveHotel(slug);
        TaskEscalation esc = escalationRepository.findByIdAndHotelId(escalationId, hotel.getId())
                .orElseThrow(() -> new ResourceNotFoundException("Task escalation not found."));
        String actorName = actor != null ? actor.getFullName() : "Supervisor";
        String cleanNote = (note != null && !note.isBlank())
                ? truncate(note.trim(), 1000, "")
                : "Resolved by Supervisor " + actorName;

        esc.setStatus("RESOLVED");
        esc.setSupervisorNote(cleanNote);
        esc.setResolvedBy(actorName);
        esc.setResolvedAt(LocalDateTime.now());
        if ("PENDING".equalsIgnoreCase(esc.getReassignDecision())) {
            esc.setReassignDecision("RESOLVED");
        }
        TaskEscalation saved = escalationRepository.save(esc);

        clearBlockerOnUnderlyingTask(hotel, saved, "In progress", actorName, "Blocker resolved by Supervisor: " + cleanNote, false);
        publishUpdate(hotel.getId());
        return TaskEscalationDto.fromEntity(saved);
    }

    @Transactional
    public TaskEscalationDto escalateToGm(
            String slug, Long escalationId, String note, AuthenticatedUserPrincipal actor) {
        Hotel hotel = resolveHotel(slug);
        TaskEscalation esc = escalationRepository.findByIdAndHotelId(escalationId, hotel.getId())
                .orElseThrow(() -> new ResourceNotFoundException("Task escalation not found."));
        String actorName = actor != null ? actor.getFullName() : "Supervisor";
        String cleanNote = (note != null && !note.isBlank())
                ? truncate(note.trim(), 1000, "")
                : "Escalated to General Manager by " + actorName;

        esc.setStatus("ESCALATED");
        esc.setSupervisorNote(cleanNote);
        esc.setEscalatedBy(actorName);
        esc.setEscalatedAt(LocalDateTime.now());
        TaskEscalation saved = escalationRepository.save(esc);

        notificationService.createNotification(
                hotel,
                null,
                "SUPERVISOR_ESCALATION",
                "Escalation · " + saved.getDepartment() + (saved.getRoomNumber() != null ? " · Room " + saved.getRoomNumber() : ""),
                saved.getTitle() + " — " + saved.getBlockerReason(),
                saved.getRoomNumber(),
                saved.getFulfillerName(),
                "escalations"
        );
        publishUpdate(hotel.getId());
        return TaskEscalationDto.fromEntity(saved);
    }

    @Transactional
    public TaskEscalationDto directEscalateToGm(
            String slug, DirectEscalateRequest input, AuthenticatedUserPrincipal actor) {
        Hotel hotel = resolveHotel(slug);
        String actorName = actor != null ? actor.getFullName() : "Supervisor";
        String normSourceType = normalizeSourceType(input.sourceType());
        String sourceId = input.sourceId().trim();
        String reason = truncate(input.reason(), 1000, "Escalated by Supervisor " + actorName);

        TaskEscalation esc = escalationRepository
                .findFirstByHotelIdAndSourceTypeAndSourceIdAndStatusOrderByCreatedAtDesc(
                        hotel.getId(), normSourceType, sourceId, "PENDING")
                .orElseGet(TaskEscalation::new);

        esc.setHotel(hotel);
        esc.setSourceType(normSourceType);
        esc.setSourceId(truncate(sourceId, 80, "task"));
        esc.setTaskRef(truncate(input.taskRef(), 80, sourceId));
        esc.setDepartment(truncate(input.department(), 120, "Operations"));
        esc.setRoomNumber(input.roomNumber() != null && !input.roomNumber().isBlank()
                ? truncate(input.roomNumber().trim(), 40, null) : null);
        esc.setTitle(truncate(input.title(), 240, "Escalated Task"));
        esc.setPriority(normalizePriority(input.priority()));
        if (esc.getFulfillerName() == null || esc.getFulfillerName().isBlank()) {
            esc.setFulfillerName(truncate(input.fulfillerName(), 120, "Unassigned"));
        }
        if (esc.getBlockerReason() == null || esc.getBlockerReason().isBlank()) {
            esc.setBlockerReason(reason);
        }
        esc.setSupervisorNote(reason);
        if (input.photoUrl() != null && !input.photoUrl().isBlank() && (esc.getPhotoUrl() == null || esc.getPhotoUrl().isBlank())) {
            esc.setPhotoUrl(input.photoUrl().trim());
        }
        esc.setStatus("ESCALATED");
        esc.setEscalatedBy(actorName);
        esc.setEscalatedAt(LocalDateTime.now());

        TaskEscalation saved = escalationRepository.save(esc);
        notificationService.createNotification(
                hotel,
                null,
                "SUPERVISOR_ESCALATION",
                "Escalation · " + saved.getDepartment() + (saved.getRoomNumber() != null ? " · Room " + saved.getRoomNumber() : ""),
                saved.getTitle() + " — " + saved.getBlockerReason(),
                saved.getRoomNumber(),
                saved.getFulfillerName(),
                "escalations"
        );
        publishUpdate(hotel.getId());
        return TaskEscalationDto.fromEntity(saved);
    }

    @Transactional
    public TaskEscalationDto gmResolve(
            String slug, Long escalationId, String note, AuthenticatedUserPrincipal actor) {
        Hotel hotel = resolveHotel(slug);
        if (actor != null && actor.getRole() != Role.GENERAL_MANAGER && actor.getRole() != Role.ADMIN) {
            throw new AccessDeniedException("Only General Manager can close escalated tasks.");
        }
        TaskEscalation esc = escalationRepository.findByIdAndHotelId(escalationId, hotel.getId())
                .orElseThrow(() -> new ResourceNotFoundException("Task escalation not found."));
        String actorName = actor != null ? actor.getFullName() : "General Manager";
        String cleanNote = (note != null && !note.isBlank())
                ? truncate(note.trim(), 1000, "")
                : "Resolved by General Manager " + actorName;

        esc.setStatus("GM_RESOLVED");
        esc.setGmNote(cleanNote);
        esc.setResolvedBy(actorName);
        esc.setResolvedAt(LocalDateTime.now());
        TaskEscalation saved = escalationRepository.save(esc);

        clearBlockerOnUnderlyingTask(hotel, saved, "Completed", actorName, "Escalation resolved by GM: " + cleanNote, false);
        publishUpdate(hotel.getId());
        return TaskEscalationDto.fromEntity(saved);
    }

    @Transactional
    public TaskEscalationDto decideReassign(
            String slug, Long escalationId, String decision, String note, AuthenticatedUserPrincipal actor) {
        Hotel hotel = resolveHotel(slug);
        TaskEscalation esc = escalationRepository.findByIdAndHotelId(escalationId, hotel.getId())
                .orElseThrow(() -> new ResourceNotFoundException("Task escalation not found."));
        return applyReassignDecision(hotel, esc, decision, note, actor);
    }

    @Transactional
    public TaskEscalationDto decideReassignBySource(
            String slug, String sourceType, String sourceId, String decision, String note, AuthenticatedUserPrincipal actor) {
        Hotel hotel = resolveHotel(slug);
        String normSourceType = normalizeSourceType(sourceType);
        TaskEscalation esc = escalationRepository
                .findFirstByHotelIdAndSourceTypeAndSourceIdOrderByCreatedAtDesc(hotel.getId(), normSourceType, sourceId)
                .orElseThrow(() -> new ResourceNotFoundException("No blocker found for this task."));
        return applyReassignDecision(hotel, esc, decision, note, actor);
    }

    private TaskEscalationDto applyReassignDecision(
            Hotel hotel, TaskEscalation esc, String rawDecision, String note, AuthenticatedUserPrincipal actor) {
        String decision = rawDecision != null ? rawDecision.trim().toUpperCase(Locale.ROOT) : "";
        if (!decision.equals("ACCEPT") && !decision.equals("REJECT")) {
            throw new IllegalArgumentException("Decision must be ACCEPT or REJECT.");
        }
        String actorName = actor != null ? actor.getFullName() : "Supervisor";
        String cleanNote = note != null && !note.isBlank() ? truncate(note.trim(), 1000, "") : null;

        if ("ACCEPT".equals(decision)) {
            esc.setReassignDecision("ACCEPTED");
            esc.setSupervisorNote(cleanNote != null ? cleanNote : "Blocker accepted for reassignment by " + actorName);
            clearBlockerOnUnderlyingTask(
                    hotel,
                    esc,
                    "Unassigned",
                    actorName,
                    cleanNote != null ? cleanNote : "Blocker accepted by Supervisor. Ready to reassign.",
                    true);
        } else {
            esc.setReassignDecision("REJECTED");
            esc.setSupervisorNote(cleanNote != null ? cleanNote : "Blocker rejected by " + actorName + ". Please continue task.");
            clearBlockerOnUnderlyingTask(
                    hotel,
                    esc,
                    "Assigned",
                    actorName,
                    cleanNote != null ? cleanNote : "Blocker rejected by Supervisor. Proceed with task.",
                    false);
        }
        TaskEscalation saved = escalationRepository.save(esc);
        publishUpdate(hotel.getId());
        return TaskEscalationDto.fromEntity(saved);
    }

    public void clearPendingDecisionAfterAssign(Long hotelId, String sourceType, String sourceId) {
        if (hotelId == null || sourceId == null) {
            return;
        }
        escalationRepository
                .findFirstByHotelIdAndSourceTypeAndSourceIdOrderByCreatedAtDesc(
                        hotelId, normalizeSourceType(sourceType), sourceId)
                .ifPresent(esc -> {
                    if ("ACCEPTED".equalsIgnoreCase(esc.getReassignDecision())) {
                        esc.setReassignDecision("REASSIGNED");
                        if ("PENDING".equalsIgnoreCase(esc.getStatus())) {
                            esc.setStatus("RESOLVED");
                            esc.setResolvedAt(LocalDateTime.now());
                        }
                        escalationRepository.save(esc);
                        publishUpdate(hotelId);
                    }
                });
    }

    private void clearBlockerOnUnderlyingTask(
            Hotel hotel, TaskEscalation esc, String nextMaintStatus, String actorName, String note, boolean unassign) {
        String sourceType = normalizeSourceType(esc.getSourceType());
        if ("MAINTENANCE".equals(sourceType)) {
            Long issueId = parseMaintenanceId(esc.getSourceId());
            if (issueId != null) {
                maintenanceIssueRepository.findById(issueId)
                        .filter(i -> i.getHotel() != null && hotel.getId().equals(i.getHotel().getId()))
                        .ifPresent(issue -> {
                            if (unassign) {
                                issue.setAssigneeId(null);
                                issue.setAssigneeEmployeeCode(null);
                                issue.setAssigneeName(null);
                                issue.setBlockerDecision("ACCEPTED");
                                issue.setStatus("Unassigned");
                            } else if ("REJECTED".equalsIgnoreCase(esc.getReassignDecision())) {
                                issue.setBlockerDecision("REJECTED");
                                issue.setBlockerReason(null);
                                issue.setStatus(issue.getAssigneeId() != null ? "Assigned" : "Unassigned");
                            } else {
                                issue.setBlockerDecision("RESOLVED");
                                issue.setBlockerReason(null);
                                if ("Completed".equalsIgnoreCase(nextMaintStatus)) {
                                    issue.markAcknowledged(LocalDateTime.now());
                                    issue.markDelivered(LocalDateTime.now());
                                    issue.setStatus("Completed");
                                } else if ("Blocked".equalsIgnoreCase(issue.getStatus())) {
                                    issue.setStatus(issue.getAssigneeId() != null ? "In progress" : "Unassigned");
                                }
                            }
                            issue.setTimelineJson(appendTimeline(issue.getTimelineJson(), issue.getStatus(), actorName, note));
                            maintenanceIssueRepository.save(issue);
                            if ("Completed".equalsIgnoreCase(issue.getStatus())) {
                                syncMaintenanceRoomIfDone(hotel, issue);
                            }
                            realtimeService.publishHotelEventAfterCommit(hotel.getId(), "MAINTENANCE_UPDATED", null);
                        });
            }
        } else if ("ROOM_SERVICE".equals(sourceType)) {
            try {
                UUID reqId = UUID.fromString(esc.getSourceId());
                roomServiceRequestRepository.findByIdAndHotelId(reqId, hotel.getId()).ifPresent(req -> {
                    if (unassign && req.getStatus() != Status.COMPLETED && req.getStatus() != Status.CANCELLED) {
                        req.requeue(actorName, note);
                        roomServiceRequestRepository.saveAndFlush(req);
                        realtimeService.publishHotelEventAfterCommit(hotel.getId(), "ROOM_SERVICE_UPDATED", null);
                    } else if ("REJECTED".equalsIgnoreCase(esc.getReassignDecision()) && req.getStatus() == Status.ESCALATED) {
                        req.transition(req.getAssigneeId() != null ? Status.ASSIGNED : Status.QUEUED, actorName, note);
                        roomServiceRequestRepository.saveAndFlush(req);
                        realtimeService.publishHotelEventAfterCommit(hotel.getId(), "ROOM_SERVICE_UPDATED", null);
                    } else if ("Completed".equalsIgnoreCase(nextMaintStatus) && req.getStatus() != Status.COMPLETED && req.getStatus() != Status.CANCELLED) {
                        req.markAcknowledged(Instant.now());
                        req.markDelivered(Instant.now());
                        req.transition(Status.COMPLETED, actorName, note);
                        roomServiceRequestRepository.saveAndFlush(req);
                        realtimeService.publishHotelEventAfterCommit(hotel.getId(), "ROOM_SERVICE_UPDATED", null);
                    } else if (req.getStatus() == Status.ESCALATED) {
                        req.transition(req.getAssigneeId() != null ? Status.IN_PROGRESS : Status.QUEUED, actorName, note);
                        roomServiceRequestRepository.saveAndFlush(req);
                        realtimeService.publishHotelEventAfterCommit(hotel.getId(), "ROOM_SERVICE_UPDATED", null);
                    }
                });
            } catch (IllegalArgumentException ignored) {
                // Non-UUID sourceId
            }
        }
    }

    private void syncMaintenanceRoomIfDone(Hotel hotel, MaintenanceIssue issue) {
        if (issue.getRoomNumber() == null) return;
        roomRepository.findByHotelAndRoomNumber(hotel, issue.getRoomNumber()).ifPresent(room -> {
            List<MaintenanceIssue> remaining = maintenanceIssueRepository
                    .findByHotelIdAndRoomNumberOrderByCreatedAtDesc(hotel.getId(), room.getRoomNumber())
                    .stream()
                    .filter(i -> {
                        String s = i.getStatus() != null ? i.getStatus().trim().toLowerCase(Locale.ROOT) : "";
                        return !s.equals("completed") && !s.equals("cancelled");
                    })
                    .toList();
            if (remaining.isEmpty()) {
                room.setMaintenanceReadiness("ready");
                roomRepository.save(room);
                realtimeService.publishHotelEventAfterCommit(hotel.getId(), "ROOM_UPDATED", null);
            }
        });
    }

    private Hotel resolveHotel(String slug) {
        String normalized = slug != null ? slug.trim().toLowerCase(Locale.ROOT) : "";
        return hotelRepository.findBySlug(normalized)
                .orElseThrow(() -> new ResourceNotFoundException("Hotel not found for slug: " + slug));
    }

    private void publishUpdate(Long hotelId) {
        if (realtimeService != null && hotelId != null) {
            realtimeService.publishHotelEventAfterCommit(hotelId, "TASK_ESCALATION_UPDATED", null);
        }
    }

    private static boolean matchesDepartment(String dept, String filterLower) {
        String d = dept != null ? dept.toLowerCase(Locale.ROOT) : "";
        if (filterLower.contains("maint") || filterLower.contains("eng")) return d.contains("maint") || d.contains("eng");
        if (filterLower.contains("house")) return d.contains("house");
        if (filterLower.contains("well") || filterLower.contains("spa")) return d.contains("well") || d.contains("spa");
        if (filterLower.contains("food") || filterLower.contains("bev") || filterLower.contains("dining")) {
            return d.contains("food") || d.contains("bev") || d.contains("dining") || d.contains("f&b");
        }
        return d.contains(filterLower);
    }

    private static String normalizeSourceType(String raw) {
        if (raw == null) return "GENERAL";
        String upper = raw.trim().toUpperCase(Locale.ROOT);
        if (upper.contains("MAINT")) return "MAINTENANCE";
        if (upper.contains("ROOM")) return "ROOM_SERVICE";
        return "GENERAL";
    }

    private static String normalizePriority(String raw) {
        if (raw == null || raw.isBlank()) return "normal";
        String lower = raw.trim().toLowerCase(Locale.ROOT);
        if (lower.equals("low") || lower.equals("critical") || lower.equals("urgent") || lower.equals("safety") || lower.equals("vip")) {
            return lower;
        }
        return "normal";
    }

    private static Long parseMaintenanceId(String sourceId) {
        if (sourceId == null || sourceId.isBlank()) return null;
        String clean = sourceId.trim().replaceFirst("^db-maint-", "");
        try {
            return Long.parseLong(clean);
        } catch (NumberFormatException ex) {
            return null;
        }
    }

    private static String truncate(String value, int max, String fallback) {
        String clean = value != null ? value.trim() : "";
        if (clean.isEmpty()) return fallback;
        return clean.length() > max ? clean.substring(0, max) : clean;
    }

    private String appendTimeline(String existingJson, String status, String actor, String note) {
        List<Map<String, Object>> entries = new ArrayList<>();
        if (existingJson != null && !existingJson.isBlank()) {
            try {
                entries = objectMapper.readValue(existingJson, new TypeReference<>() {});
            } catch (Exception ignored) {
                entries = new ArrayList<>();
            }
        }
        Map<String, Object> entry = new LinkedHashMap<>();
        entry.put("at", Instant.now().toString());
        entry.put("status", status);
        entry.put("actor", actor);
        entry.put("note", note);
        entries.add(entry);
        try {
            return objectMapper.writeValueAsString(entries);
        } catch (Exception e) {
            return "[]";
        }
    }
}
