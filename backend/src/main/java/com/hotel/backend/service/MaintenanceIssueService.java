package com.hotel.backend.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.hotel.backend.dto.CreateMaintenanceIssueRequest;
import com.hotel.backend.dto.GuestSessionResponse;
import com.hotel.backend.dto.MaintenanceIssueDto;
import com.hotel.backend.exception.ResourceNotFoundException;
import com.hotel.backend.model.Hotel;
import com.hotel.backend.model.MaintenanceCategory;
import com.hotel.backend.model.MaintenanceIssue;
import com.hotel.backend.model.Role;
import com.hotel.backend.model.Room;
import com.hotel.backend.model.User;
import com.hotel.backend.repository.HotelRepository;
import com.hotel.backend.repository.MaintenanceCategoryRepository;
import com.hotel.backend.repository.MaintenanceIssueRepository;
import com.hotel.backend.repository.RoomRepository;
import com.hotel.backend.repository.UserRepository;
import com.hotel.backend.security.AuthenticatedUserPrincipal;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;

@Service
public class MaintenanceIssueService {

    private final MaintenanceIssueRepository maintenanceIssueRepository;
    private final HotelRepository hotelRepository;
    private final RoomRepository roomRepository;
    private final UserRepository userRepository;
    private final GuestAuthService guestAuthService;
    private final ObjectMapper objectMapper;
    private final FrontDeskNotificationService notificationService;
    private GridFsImageService gridFsImageService;
    private FrontDeskRealtimeService realtimeService;
    private PushNotificationService pushNotificationService;
    private TaskEscalationService taskEscalationService;
    private MaintenanceCategoryRepository maintenanceCategoryRepository;

    private static final List<String> DEFAULT_MAINTENANCE_CATEGORIES = List.of(
            "AC", "Plumbing", "Electrical", "TV", "Furniture", "Others"
    );

    public MaintenanceIssueService(
            MaintenanceIssueRepository maintenanceIssueRepository,
            HotelRepository hotelRepository,
            RoomRepository roomRepository,
            UserRepository userRepository,
            GuestAuthService guestAuthService,
            ObjectMapper objectMapper,
            FrontDeskNotificationService notificationService) {
        this.maintenanceIssueRepository = maintenanceIssueRepository;
        this.hotelRepository = hotelRepository;
        this.roomRepository = roomRepository;
        this.userRepository = userRepository;
        this.guestAuthService = guestAuthService;
        this.objectMapper = objectMapper;
        this.notificationService = notificationService;
    }

    @Autowired(required = false)
    public void setGridFsImageService(GridFsImageService gridFsImageService) {
        this.gridFsImageService = gridFsImageService;
    }

    @Autowired(required = false)
    public void setRealtimeService(FrontDeskRealtimeService realtimeService) {
        this.realtimeService = realtimeService;
    }

    @Autowired(required = false)
    public void setPushNotificationService(PushNotificationService pushNotificationService) {
        this.pushNotificationService = pushNotificationService;
    }

    @Autowired(required = false)
    public void setTaskEscalationService(TaskEscalationService taskEscalationService) {
        this.taskEscalationService = taskEscalationService;
    }

    @Autowired(required = false)
    public void setMaintenanceCategoryRepository(MaintenanceCategoryRepository maintenanceCategoryRepository) {
        this.maintenanceCategoryRepository = maintenanceCategoryRepository;
    }

    // ------------------------------------------------------------------
    // Maintenance Categories (Hotel-Scoped: Supervisor manages, Guest reads)
    // ------------------------------------------------------------------

    @Transactional
    public List<Map<String, Object>> listCategoriesForHotel(String slug) {
        Hotel hotel = resolveHotel(slug);
        ensureDefaultCategories(hotel);
        return maintenanceCategoryRepository.findByHotelOrderByIdAsc(hotel).stream()
                .map(this::toCategoryMap)
                .toList();
    }

    @Transactional
    public List<Map<String, Object>> listCategoriesForGuest(String guestToken) {
        GuestSessionResponse session = guestAuthService.verifyGuestSession(guestToken);
        Hotel hotel = hotelRepository.findById(session.getHotelId())
                .orElseThrow(() -> new ResourceNotFoundException("Hotel not found."));
        ensureDefaultCategories(hotel);
        return maintenanceCategoryRepository.findByHotelOrderByIdAsc(hotel).stream()
                .map(this::toCategoryMap)
                .toList();
    }

    @Transactional
    public Map<String, Object> addCategory(String slug, String rawName) {
        Hotel hotel = resolveHotel(slug);
        ensureDefaultCategories(hotel);
        String cleanName = rawName != null ? rawName.trim() : "";
        if (cleanName.length() < 2 || cleanName.length() > 100) {
            throw new IllegalArgumentException("Category name must be between 2 and 100 characters.");
        }
        if (maintenanceCategoryRepository.existsByHotelAndNameIgnoreCase(hotel, cleanName)) {
            throw new IllegalStateException("Maintenance category '" + cleanName + "' already exists.");
        }
        MaintenanceCategory saved = maintenanceCategoryRepository.save(new MaintenanceCategory(hotel, cleanName));
        if (realtimeService != null) {
            realtimeService.publishHotelEventAfterCommit(hotel.getId(), "MAINTENANCE_CATEGORIES_UPDATED", saved.getId());
        }
        return toCategoryMap(saved);
    }

    @Transactional
    public void deleteCategory(String slug, Long categoryId) {
        Hotel hotel = resolveHotel(slug);
        MaintenanceCategory existing = maintenanceCategoryRepository.findByIdAndHotelId(categoryId, hotel.getId())
                .orElseThrow(() -> new ResourceNotFoundException("Maintenance category not found for this hotel."));
        maintenanceCategoryRepository.delete(existing);
        if (realtimeService != null) {
            realtimeService.publishHotelEventAfterCommit(hotel.getId(), "MAINTENANCE_CATEGORIES_UPDATED", categoryId);
        }
    }

    private void ensureDefaultCategories(Hotel hotel) {
        if (maintenanceCategoryRepository == null) return;
        if (maintenanceCategoryRepository.countByHotel(hotel) > 0) return;
        for (String name : DEFAULT_MAINTENANCE_CATEGORIES) {
            if (!maintenanceCategoryRepository.existsByHotelAndNameIgnoreCase(hotel, name)) {
                maintenanceCategoryRepository.save(new MaintenanceCategory(hotel, name));
            }
        }
    }

    private Map<String, Object> toCategoryMap(MaintenanceCategory cat) {
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("id", cat.getId());
        map.put("name", cat.getName());
        map.put("createdAt", cat.getCreatedAt() != null ? cat.getCreatedAt().toString() : null);
        return map;
    }

    @Transactional
    public MaintenanceIssueDto createIssueForGuest(String guestToken, CreateMaintenanceIssueRequest request) {
        GuestSessionResponse session = guestAuthService.verifyGuestSession(guestToken);
        Hotel hotel = hotelRepository.findById(session.getHotelId())
                .orElseThrow(() -> new ResourceNotFoundException("Hotel not found with id: " + session.getHotelId()));
        Room room = roomRepository.findByHotelAndRoomNumber(hotel, session.getRoomNumber())
                .orElseThrow(() -> new ResourceNotFoundException("Room " + session.getRoomNumber() + " not found."));
        if (!room.isOccupied()) {
            throw new IllegalStateException("Room " + room.getRoomNumber() + " does not have an active stay.");
        }

        String priority = normalizePriority(request.priority());
        String issueRef = "MT-" + room.getRoomNumber() + "-"
                + UUID.randomUUID().toString().substring(0, 6).toUpperCase(Locale.ROOT);

        MaintenanceIssue issue = new MaintenanceIssue();
        issue.setHotel(hotel);
        issue.setRoomNumber(room.getRoomNumber());
        issue.setStayRef(room.getBookingRef());
        issue.setGuestName(room.getGuestName());
        issue.setGuestEmail(room.getGuestEmail());
        issue.setGuestPhone(room.getGuestPhone());
        issue.setIssueRef(issueRef);
        issue.setCategory(request.category().trim());
        issue.setSubcategory(request.subcategory() != null ? request.subcategory().trim() : null);
        issue.setTitle(request.title().trim());
        issue.setDescription(request.description().trim());
        issue.setPriority(priority);
        issue.setPhotoUrl(resolvePhotoUrl(request.photoUrl(), issueRef, room.getGuestEmail()));
        issue.setStatus("Unassigned");
        issue.setActiveForGuest(true);
        issue.setTimelineJson(
                appendTimelineEntry("[]", "Submitted", room.getGuestName() != null ? room.getGuestName() : "Guest",
                        "Maintenance issue raised by guest (" + priority.toUpperCase(Locale.ROOT) + ")"));

        MaintenanceIssue saved = maintenanceIssueRepository.save(issue);
        notificationService.createNotification(hotel, null,
                session.isVip() ? "VIP_GUEST_MAINTENANCE" : "GUEST_MAINTENANCE",
                "Maintenance report · Room " + room.getRoomNumber(), issue.getTitle(),
                room.getRoomNumber(), room.getGuestName(), "rooms");
        boolean roomChanged = syncRoomMaintenanceReadiness(hotel, room, null, "Unassigned");
        publishMaintenanceUpdate(hotel.getId(), roomChanged);
        return MaintenanceIssueDto.fromEntity(saved);
    }

    @Transactional
    public MaintenanceIssueDto createIssueForHotelRoom(String slug, CreateMaintenanceIssueRequest request) {
        return createIssueForHotelRoom(slug, request, null);
    }

    @Transactional
    public MaintenanceIssueDto createIssueForHotelRoom(
            String slug, CreateMaintenanceIssueRequest request, AuthenticatedUserPrincipal actor) {
        Hotel hotel = resolveHotel(slug);
        String roomNumber = request.roomNumber() != null ? request.roomNumber().trim() : "";
        if (roomNumber.isEmpty()) {
            throw new IllegalArgumentException("Room number is required.");
        }
        Room room = roomRepository.findByHotelAndRoomNumber(hotel, roomNumber)
                .orElseThrow(() -> new ResourceNotFoundException("Room " + roomNumber + " not found."));

        User assignee = null;
        if (request.assigneeId() != null) {
            assignee = userRepository.findById(request.assigneeId())
                    .filter(User::isActive)
                    .filter(u -> u.getHotel() != null && Objects.equals(u.getHotel().getId(), hotel.getId()))
                    .filter(u -> u.getRole() == Role.FULFILLER || u.getRole() == Role.SUPERVISOR)
                    .orElseThrow(() -> new IllegalArgumentException("Selected staff member is not active in this hotel."));
            if (assignee.getDepartment() == null || !isMaintenanceDepartment(assignee.getDepartment().getName())) {
                throw new IllegalArgumentException("Selected staff member does not belong to Maintenance & Engineering.");
            }
        }

        String priority = normalizePriority(request.priority());
        String issueRef = "MT-" + room.getRoomNumber() + "-"
                + UUID.randomUUID().toString().substring(0, 6).toUpperCase(Locale.ROOT);
        String actorName = (actor != null && actor.getFullName() != null && !actor.getFullName().isBlank())
                ? actor.getFullName()
                : (room.getGuestName() != null ? room.getGuestName() : "Staff");

        MaintenanceIssue issue = new MaintenanceIssue();
        issue.setHotel(hotel);
        issue.setRoomNumber(room.getRoomNumber());
        issue.setStayRef(room.getBookingRef());
        issue.setGuestName(room.getGuestName());
        issue.setGuestEmail(room.getGuestEmail());
        issue.setGuestPhone(room.getGuestPhone());
        issue.setIssueRef(issueRef);
        issue.setCategory(request.category().trim());
        issue.setSubcategory(request.subcategory() != null ? request.subcategory().trim() : null);
        issue.setTitle(request.title().trim());
        issue.setDescription(request.description().trim());
        issue.setPriority(priority);
        issue.setPhotoUrl(resolvePhotoUrl(request.photoUrl(), issueRef, actorName));
        issue.setActiveForGuest(true);

        String timeline = appendTimelineEntry("[]", "Submitted", actorName,
                "Maintenance issue raised (" + priority.toUpperCase(Locale.ROOT) + ")");
        if (assignee != null) {
            issue.setAssigneeId(assignee.getId());
            issue.setAssigneeEmployeeCode(assignee.getEmployeeCode());
            issue.setAssigneeName(assignee.getFullName());
            issue.setStatus("Assigned");
            timeline = appendTimelineEntry(timeline, "Assigned", actorName,
                    "Assigned to " + assignee.getFullName());
        } else {
            issue.setStatus("Unassigned");
        }
        issue.setTimelineJson(timeline);

        MaintenanceIssue saved = maintenanceIssueRepository.save(issue);
        boolean roomChanged = syncRoomMaintenanceReadiness(hotel, room, null, saved.getStatus());
        publishMaintenanceUpdate(hotel.getId(), roomChanged);
        if (assignee != null && pushNotificationService != null) {
            pushNotificationService.notifyUser(
                    assignee.getId(),
                    "New Maintenance Task · Room " + saved.getRoomNumber(),
                    saved.getCategory() + ": " + saved.getTitle(),
                    Map.of(
                            "type", "maintenance_task",
                            "department", "maintenance",
                            "roomNumber", saved.getRoomNumber(),
                            "taskId", "db-maint-" + saved.getId()));
        }
        return MaintenanceIssueDto.fromEntity(saved);
    }

    @Transactional(readOnly = true)
    public List<MaintenanceIssueDto> getActiveIssuesForGuest(String guestToken) {
        GuestSessionResponse session = guestAuthService.verifyGuestSession(guestToken);
        String stayRef = session.getBookingRef();
        List<MaintenanceIssue> issues = (stayRef != null && !stayRef.isBlank())
                ? maintenanceIssueRepository
                        .findByHotelIdAndRoomNumberAndStayRefAndActiveForGuestTrueOrderByCreatedAtDesc(
                                session.getHotelId(), session.getRoomNumber(), stayRef)
                : maintenanceIssueRepository.findByHotelIdAndRoomNumberAndActiveForGuestTrueOrderByCreatedAtDesc(
                        session.getHotelId(), session.getRoomNumber());

        return issues.stream().map(MaintenanceIssueDto::fromEntity).toList();
    }

    @Transactional(readOnly = true)
    public List<MaintenanceIssueDto> getIssuesForHotel(String slug, boolean assignedOnly,
            AuthenticatedUserPrincipal principal) {
        Hotel hotel = resolveHotel(slug);
        List<MaintenanceIssue> issues;
        if (assignedOnly && principal != null) {
            issues = maintenanceIssueRepository
                    .findByHotelIdAndAssigneeIdOrHotelIdAndReassignedFromIdOrderByCreatedAtDesc(
                            hotel.getId(), principal.getUserId(), hotel.getId(), principal.getUserId());
        } else {
            issues = maintenanceIssueRepository.findByHotelIdOrderByCreatedAtDesc(hotel.getId());
        }
        return issues.stream().map(MaintenanceIssueDto::fromEntity).toList();
    }

    @Transactional
    public MaintenanceIssueDto assignIssue(
            String slug, Long issueId, Long assigneeUserId, String note, AuthenticatedUserPrincipal actor) {
        Hotel hotel = resolveHotel(slug);
        MaintenanceIssue issue = maintenanceIssueRepository.findById(issueId)
                .filter(i -> i.getHotel() != null && hotel.getId().equals(i.getHotel().getId()))
                .orElseThrow(() -> new ResourceNotFoundException("Maintenance issue not found with id: " + issueId));

        if (issue.isReassignRequested()) {
            return reassignIssue(slug, issueId, assigneeUserId, note, actor);
        }

        if (assigneeUserId == null) {
            throw new IllegalArgumentException("A registered staff member must be selected.");
        }

        User assignee = resolveActiveMaintenanceStaff(hotel, assigneeUserId);

        issue.setAssigneeId(assignee.getId());
        issue.setAssigneeEmployeeCode(assignee.getEmployeeCode());
        issue.setAssigneeName(assignee.getFullName());
        issue.setBlockerReason(null);
        issue.setBlockerDecision(null);
        issue.setStatus("Assigned");

        String actorName = actor != null ? actor.getFullName() : "Maintenance Supervisor";
        String entryNote = (note != null && !note.isBlank())
                ? note.trim()
                : "Assigned to " + assignee.getFullName();
        issue.setTimelineJson(appendTimelineEntry(issue.getTimelineJson(), "Assigned", actorName, entryNote));

        MaintenanceIssue saved = maintenanceIssueRepository.save(issue);
        if (taskEscalationService != null) {
            taskEscalationService.clearPendingDecisionAfterAssign(
                    hotel.getId(), "MAINTENANCE", "db-maint-" + saved.getId());
        }
        boolean roomChanged = roomRepository.findByHotelAndRoomNumber(hotel, issue.getRoomNumber())
                .map(room -> syncRoomMaintenanceReadiness(hotel, room, null, "Assigned")).orElse(false);
        publishMaintenanceUpdate(hotel.getId(), roomChanged);
        if (pushNotificationService != null) {
            pushNotificationService.notifyUser(
                    assignee.getId(),
                    "New Maintenance Task · Room " + saved.getRoomNumber(),
                    saved.getCategory() + ": " + saved.getTitle(),
                    Map.of(
                            "type", "maintenance_task",
                            "department", "maintenance",
                            "roomNumber", saved.getRoomNumber(),
                            "taskId", "db-maint-" + saved.getId()));
        }
        return MaintenanceIssueDto.fromEntity(saved);
    }

    @Transactional
    public MaintenanceIssueDto requestReassignment(
            String slug, Long issueId, String reason, AuthenticatedUserPrincipal principal) {
        Hotel hotel = resolveHotel(slug);
        MaintenanceIssue issue = maintenanceIssueRepository.findById(issueId)
                .filter(i -> i.getHotel() != null && hotel.getId().equals(i.getHotel().getId()))
                .orElseThrow(() -> new ResourceNotFoundException("Maintenance issue not found with id: " + issueId));

        String trimmedReason = reason != null ? reason.trim() : "";
        if (trimmedReason.isEmpty()) {
            throw new IllegalArgumentException("Please provide a reassignment reason.");
        }
        if (principal != null && principal.getRole() == Role.FULFILLER
                && issue.getAssigneeId() != null
                && !Objects.equals(issue.getAssigneeId(), principal.getUserId())) {
            throw new org.springframework.security.access.AccessDeniedException(
                    "Only the assigned fulfiller can request reassignment for this task.");
        }

        String clipped = trimmedReason.length() > 1000 ? trimmedReason.substring(0, 1000) : trimmedReason;
        issue.setReassignRequested(true);
        issue.setReassignReason(clipped);

        String actorName = principal != null ? principal.getFullName()
                : (issue.getAssigneeName() != null ? issue.getAssigneeName() : "Task Fulfiller");
        issue.setTimelineJson(appendTimelineEntry(
                issue.getTimelineJson(),
                "Reassignment requested",
                actorName,
                clipped));

        MaintenanceIssue saved = maintenanceIssueRepository.save(issue);
        publishMaintenanceUpdate(hotel.getId(), false);
        return MaintenanceIssueDto.fromEntity(saved);
    }

    @Transactional
    public MaintenanceIssueDto reassignIssue(
            String slug, Long issueId, Long assigneeUserId, String note, AuthenticatedUserPrincipal actor) {
        Hotel hotel = resolveHotel(slug);
        MaintenanceIssue issue = maintenanceIssueRepository.findById(issueId)
                .filter(i -> i.getHotel() != null && hotel.getId().equals(i.getHotel().getId()))
                .orElseThrow(() -> new ResourceNotFoundException("Maintenance issue not found with id: " + issueId));

        if (assigneeUserId == null) {
            throw new IllegalArgumentException("A registered staff member must be selected.");
        }
        User newAssignee = resolveActiveMaintenanceStaff(hotel, assigneeUserId);
        if (Objects.equals(issue.getAssigneeId(), newAssignee.getId())) {
            throw new IllegalArgumentException("Please select a different task fulfiller.");
        }

        Long prevAssigneeId = issue.getAssigneeId();
        String prevAssigneeName = issue.getAssigneeName();

        issue.setReassignedFromId(prevAssigneeId);
        issue.setReassignedFromName(prevAssigneeName);
        issue.setAssigneeId(newAssignee.getId());
        issue.setAssigneeEmployeeCode(newAssignee.getEmployeeCode());
        issue.setAssigneeName(newAssignee.getFullName());
        issue.setReassignRequested(false);
        issue.setBlockerReason(null);
        issue.setBlockerDecision(null);
        issue.setStatus("Assigned");

        String actorName = actor != null ? actor.getFullName() : "Maintenance Supervisor";
        String entryNote = (note != null && !note.isBlank())
                ? note.trim()
                : "Reassigned from " + (prevAssigneeName != null ? prevAssigneeName : "previous fulfiller")
                        + " to " + newAssignee.getFullName();
        issue.setTimelineJson(appendTimelineEntry(issue.getTimelineJson(), "Reassigned", actorName, entryNote));

        MaintenanceIssue saved = maintenanceIssueRepository.save(issue);
        if (taskEscalationService != null) {
            taskEscalationService.clearPendingDecisionAfterAssign(
                    hotel.getId(), "MAINTENANCE", "db-maint-" + saved.getId());
        }
        boolean roomChanged = roomRepository.findByHotelAndRoomNumber(hotel, issue.getRoomNumber())
                .map(room -> syncRoomMaintenanceReadiness(hotel, room, null, "Assigned")).orElse(false);
        publishMaintenanceUpdate(hotel.getId(), roomChanged);

        if (prevAssigneeName != null && !prevAssigneeName.isBlank()) {
            notificationService.createNotification(
                    hotel,
                    null,
                    "TASK_REASSIGNED_OUT",
                    "Task Reassigned · Room " + saved.getRoomNumber(),
                    "Your task \"" + saved.getTitle() + "\" was reassigned to " + newAssignee.getFullName() + ".",
                    saved.getRoomNumber(),
                    prevAssigneeName,
                    "tasks");
        }
        notificationService.createNotification(
                hotel,
                null,
                "TASK_REASSIGNED_IN",
                "Task Reassigned to You · Room " + saved.getRoomNumber(),
                "\"" + saved.getTitle() + "\" has been assigned to you by " + actorName + ".",
                saved.getRoomNumber(),
                newAssignee.getFullName(),
                "tasks");

        if (pushNotificationService != null) {
            pushNotificationService.notifyUser(
                    newAssignee.getId(),
                    "Maintenance Task Reassigned · Room " + saved.getRoomNumber(),
                    saved.getCategory() + ": " + saved.getTitle(),
                    Map.of(
                            "type", "maintenance_task",
                            "department", "maintenance",
                            "roomNumber", saved.getRoomNumber(),
                            "taskId", "db-maint-" + saved.getId()));
        }
        return MaintenanceIssueDto.fromEntity(saved);
    }

    private User resolveActiveMaintenanceStaff(Hotel hotel, Long assigneeUserId) {
        User assignee = userRepository.findById(assigneeUserId)
                .filter(User::isActive)
                .filter(u -> u.getHotel() != null && Objects.equals(u.getHotel().getId(), hotel.getId()))
                .filter(u -> u.getRole() == Role.FULFILLER || u.getRole() == Role.SUPERVISOR)
                .orElseThrow(() -> new IllegalArgumentException("Selected staff member is not active in this hotel."));

        if (assignee.getDepartment() == null || !isMaintenanceDepartment(assignee.getDepartment().getName())) {
            throw new IllegalArgumentException("Selected staff member does not belong to Maintenance & Engineering.");
        }
        return assignee;
    }

    @Transactional
    public MaintenanceIssueDto updateIssueStatus(
            String slug, Long issueId, String status, String note, AuthenticatedUserPrincipal actor) {
        return updateIssueStatus(slug, issueId, status, note, null, actor);
    }

    @Transactional
    public MaintenanceIssueDto updateIssueStatus(
            String slug, Long issueId, String status, String note, String photoUrl, AuthenticatedUserPrincipal actor) {
        Hotel hotel = resolveHotel(slug);
        MaintenanceIssue issue = maintenanceIssueRepository.findById(issueId)
                .filter(i -> i.getHotel() != null && hotel.getId().equals(i.getHotel().getId()))
                .orElseThrow(() -> new ResourceNotFoundException("Maintenance issue not found with id: " + issueId));

        String prevStatus = issue.getStatus();
        String nextStatus = (status != null && !status.isBlank()) ? status.trim() : issue.getStatus();
        String lowerNext = nextStatus.toLowerCase(Locale.ROOT);
        if (actor != null && actor.getRole() == Role.FULFILLER && lowerNext.equals("unassigned")) {
            throw new org.springframework.security.access.AccessDeniedException(
                    "Task fulfillers cannot revoke or unassign tasks.");
        }
        java.time.LocalDateTime now = java.time.LocalDateTime.now();
        if (lowerNext.equals("accepted")
                || lowerNext.equals("acknowledged")
                || lowerNext.equals("on the way")
                || lowerNext.equals("in progress")
                || lowerNext.equals("working")
                || lowerNext.equals("repairing")) {
            issue.markAcknowledged(now);
            issue.setBlockerDecision(null);
            issue.setBlockerReason(null);
        } else if (lowerNext.equals("awaiting inspection")) {
            issue.markAcknowledged(now);
            issue.markDelivered(now);
            issue.setBlockerDecision(null);
            issue.setBlockerReason(null);
            if (note != null && !note.isBlank()) {
                issue.setCompletionMessage(note.trim().length() > 1000 ? note.trim().substring(0, 1000) : note.trim());
            }
            if (photoUrl != null && !photoUrl.isBlank()) {
                issue.setCompletionPhotoUrl(resolvePhotoUrl(photoUrl, issue.getIssueRef() + "-done",
                        actor != null ? actor.getFullName() : "Staff"));
            }
        } else if (lowerNext.equals("completed")
                || lowerNext.equals("resolved")
                || lowerNext.equals("delivered")) {
            issue.markAcknowledged(now);
            issue.markDelivered(now);
            issue.setBlockerDecision(null);
            issue.setBlockerReason(null);
            if (note != null && !note.isBlank() && (issue.getCompletionMessage() == null || issue.getCompletionMessage().isBlank())) {
                issue.setCompletionMessage(note.trim().length() > 1000 ? note.trim().substring(0, 1000) : note.trim());
            }
            if (photoUrl != null && !photoUrl.isBlank()) {
                issue.setCompletionPhotoUrl(resolvePhotoUrl(photoUrl, issue.getIssueRef() + "-done",
                        actor != null ? actor.getFullName() : "Staff"));
            }
        } else if (lowerNext.equals("blocked")) {
            String reason = (note != null && !note.isBlank())
                    ? note.trim()
                    : "Operational blocker reported by fulfiller";
            issue.setBlockerReason(reason.length() > 1000 ? reason.substring(0, 1000) : reason);
            issue.setBlockerDecision("PENDING");
        }
        if ("Unassigned".equalsIgnoreCase(nextStatus)) {
            issue.setAssigneeId(null);
            issue.setAssigneeEmployeeCode(null);
            issue.setAssigneeName(null);
        }
        issue.setStatus(nextStatus);

        String actorName = actor != null ? actor.getFullName() : "Staff";
        String entryNote = (note != null && !note.isBlank()) ? note.trim() : "Status updated to " + nextStatus;
        issue.setTimelineJson(appendTimelineEntry(issue.getTimelineJson(), nextStatus, actorName, entryNote));

        MaintenanceIssue saved = maintenanceIssueRepository.save(issue);
        if (lowerNext.equals("blocked") && taskEscalationService != null) {
            taskEscalationService.recordBlockerInternal(
                    hotel,
                    "MAINTENANCE",
                    "db-maint-" + saved.getId(),
                    saved.getIssueRef(),
                    "Maintenance & Engineering",
                    saved.getRoomNumber(),
                    saved.getTitle(),
                    saved.getPriority(),
                    actor != null ? actor.getUserId() : saved.getAssigneeId(),
                    actorName,
                    entryNote,
                    saved.getPhotoUrl());
        }
        boolean roomChanged = roomRepository.findByHotelAndRoomNumber(hotel, issue.getRoomNumber())
                .map(room -> syncRoomMaintenanceReadiness(hotel, room, prevStatus, nextStatus)).orElse(false);
        publishMaintenanceUpdate(hotel.getId(), roomChanged);
        return MaintenanceIssueDto.fromEntity(saved);
    }

    @Transactional
    public MaintenanceIssueDto updateIssuePriority(
            String slug, Long issueId, String priority, AuthenticatedUserPrincipal actor) {
        Hotel hotel = resolveHotel(slug);
        MaintenanceIssue issue = maintenanceIssueRepository.findById(issueId)
                .filter(i -> i.getHotel() != null && hotel.getId().equals(i.getHotel().getId()))
                .orElseThrow(() -> new ResourceNotFoundException("Maintenance issue not found with id: " + issueId));

        String nextPriority = normalizePriority(priority);
        issue.setPriority(nextPriority);
        String actorName = actor != null ? actor.getFullName() : "Supervisor";
        issue.setTimelineJson(appendTimelineEntry(
                issue.getTimelineJson(),
                issue.getStatus(),
                actorName,
                "Priority changed to " + nextPriority.toUpperCase(Locale.ROOT)));

        MaintenanceIssue saved = maintenanceIssueRepository.save(issue);
        publishMaintenanceUpdate(hotel.getId(), false);
        return MaintenanceIssueDto.fromEntity(saved);
    }

    @Transactional
    public void archiveIssuesForStay(Long hotelId, String roomNumber, String stayRef) {
        if (hotelId == null || roomNumber == null || roomNumber.isBlank()) {
            return;
        }
        List<MaintenanceIssue> activeIssues = (stayRef != null && !stayRef.isBlank())
                ? maintenanceIssueRepository
                        .findByHotelIdAndRoomNumberAndStayRefAndActiveForGuestTrueOrderByCreatedAtDesc(
                                hotelId, roomNumber, stayRef)
                : maintenanceIssueRepository.findByHotelIdAndRoomNumberAndActiveForGuestTrueOrderByCreatedAtDesc(
                        hotelId, roomNumber);
        if (activeIssues.isEmpty()) {
            return;
        }
        for (MaintenanceIssue issue : activeIssues) {
            issue.setActiveForGuest(false);
        }
        maintenanceIssueRepository.saveAll(activeIssues);
        publishMaintenanceUpdate(hotelId, false);
    }

    private Hotel resolveHotel(String slug) {
        String normalizedSlug = slug != null ? slug.trim().toLowerCase(Locale.ROOT) : "";
        return hotelRepository.findBySlug(normalizedSlug)
                .orElseThrow(() -> new ResourceNotFoundException("Hotel not found for slug: " + slug));
    }

    private void publishMaintenanceUpdate(Long hotelId, boolean roomChanged) {
        if (realtimeService != null && hotelId != null) {
            realtimeService.publishHotelEventAfterCommit(hotelId, "MAINTENANCE_UPDATED", null);
            if (roomChanged) realtimeService.publishHotelEventAfterCommit(hotelId, "ROOM_UPDATED", null);
        }
    }

    private boolean syncRoomMaintenanceReadiness(Hotel hotel, Room room, String prevStatus, String nextStatus) {
        if (hotel == null || hotel.getId() == null || room == null || room.getRoomNumber() == null) {
            return false;
        }
        List<MaintenanceIssue> activeIssues = maintenanceIssueRepository
                .findByHotelIdAndRoomNumberOrderByCreatedAtDesc(hotel.getId(), room.getRoomNumber())
                .stream()
                .filter(i -> {
                    String s = i.getStatus() != null ? i.getStatus().trim().toLowerCase(Locale.ROOT) : "";
                    return !s.equals("completed") && !s.equals("cancelled");
                })
                .toList();

        boolean anyAwaitingInspection = activeIssues.stream()
                .anyMatch(i -> i.getStatus() != null && i.getStatus().trim().equalsIgnoreCase("Awaiting inspection"));
        boolean anyInProgress = activeIssues.stream()
                .anyMatch(i -> {
                    if (i.getStatus() == null) return false;
                    String s = i.getStatus().trim().toLowerCase(Locale.ROOT);
                    return s.equals("in progress") || s.equals("repairing") || s.equals("working");
                });

        // Maintenance sub-status shown under Front Desk -> Rooms -> Maintenance:
        // Stage 1 (guest reports / ticket unassigned or assigned) -> need_to_repair
        // Stage 2 (staff accepted & started work) -> repairing
        // Stage 3 (staff marked the repair complete) -> leaves this bucket (-> ready
        // here)
        String nextMaintenanceReadiness;
        if (activeIssues.isEmpty() || anyAwaitingInspection) {
            nextMaintenanceReadiness = "ready";
        } else if (anyInProgress) {
            nextMaintenanceReadiness = "repairing";
        } else {
            nextMaintenanceReadiness = "need_to_repair";
        }

        boolean changed = false;
        if (!nextMaintenanceReadiness.equals(room.getMaintenanceReadiness())) {
            room.setMaintenanceReadiness(nextMaintenanceReadiness);
            changed = true;
        }

        // Stage 3: Repair completed -> enter Front Desk / Supervisor "Require
        // Inspection" while preserving occupancy, DND, and active cleaning flags.
        if (anyAwaitingInspection
                && !"inspection_pending".equalsIgnoreCase(room.getReadiness())
                && !"inspection_failed".equalsIgnoreCase(room.getReadiness())
                && !"out_of_order".equalsIgnoreCase(room.getReadiness())) {
            room.setReadiness("inspection_pending");
            if (!room.isOccupied() && !room.isDnd()) {
                room.setBadgeStatus("REQUIRED INSPECTION");
            }
            changed = true;
        } else if (!anyAwaitingInspection
                && "Awaiting inspection".equalsIgnoreCase(prevStatus)
                && "Completed".equalsIgnoreCase(nextStatus)
                && ("inspection_pending".equalsIgnoreCase(room.getReadiness())
                        || "inspection_failed".equalsIgnoreCase(room.getReadiness()))) {
            // Stage 4: Inspection Passed -> keep Cleaning if a guest cleaning request is still active,
            // otherwise mark ready (Booked stays Booked via occupied=true).
            boolean cleaningStillActive = room.isOccupied()
                    && "guest_request".equalsIgnoreCase(room.getCleaningCategory());
            room.setReadiness(cleaningStillActive ? "cleaning" : "ready");
            if (room.isOccupied()) {
                room.setBadgeStatus("OCCUPIED");
            } else if (!room.isDnd() && !"EXPECTED".equalsIgnoreCase(room.getBadgeStatus())) {
                room.setBadgeStatus(cleaningStillActive ? "CLEANING" : "READY");
            }
            changed = true;
        }

        if (changed) {
            roomRepository.save(room);
        }
        return changed;
    }

    private static boolean isMaintenanceDepartment(String name) {
        if (name == null)
            return false;
        String lower = name.toLowerCase(Locale.ROOT);
        return lower.contains("maint") || lower.contains("eng");
    }

    private static String normalizePriority(String raw) {
        if (raw == null || raw.isBlank())
            return "normal";
        String lower = raw.trim().toLowerCase(Locale.ROOT);
        if (lower.equals("urgent")) {
            return "urgent";
        }
        return "normal";
    }

    private String resolvePhotoUrl(String rawPhotoUrl, String issueRef, String uploadedBy) {
        if (rawPhotoUrl == null || rawPhotoUrl.isBlank()) {
            return null;
        }
        String trimmed = rawPhotoUrl.trim();
        if (trimmed.startsWith("data:image/") && gridFsImageService != null) {
            return gridFsImageService.storeBase64Image(trimmed, issueRef, uploadedBy).url();
        }
        return trimmed;
    }

    private String appendTimelineEntry(String existingJson, String status, String actor, String note) {
        List<Map<String, Object>> entries = new ArrayList<>();
        if (existingJson != null && !existingJson.isBlank()) {
            try {
                entries = objectMapper.readValue(existingJson, new TypeReference<>() {
                });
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
