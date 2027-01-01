package com.hotel.backend.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.hotel.backend.dto.CreateGuestOrderRequest;
import com.hotel.backend.dto.FrontDeskRequestDtos.*;
import com.hotel.backend.dto.GuestSessionResponse;
import com.hotel.backend.exception.ResourceNotFoundException;
import com.hotel.backend.model.Department;
import com.hotel.backend.model.FrontDeskRequest;
import com.hotel.backend.model.FrontDeskRequestCategory;
import com.hotel.backend.model.GuestOrder;
import com.hotel.backend.model.Hotel;
import com.hotel.backend.model.MaintenanceIssue;
import com.hotel.backend.model.Role;
import com.hotel.backend.model.Room;
import com.hotel.backend.model.RoomServiceRequest;
import com.hotel.backend.model.User;
import com.hotel.backend.repository.DepartmentRepository;
import com.hotel.backend.repository.FrontDeskRequestCategoryRepository;
import com.hotel.backend.repository.FrontDeskRequestRepository;
import com.hotel.backend.repository.GuestOrderRepository;
import com.hotel.backend.repository.HotelRepository;
import com.hotel.backend.repository.MaintenanceIssueRepository;
import com.hotel.backend.repository.RoomRepository;
import com.hotel.backend.repository.RoomServiceRequestRepository;
import com.hotel.backend.repository.UserRepository;
import com.hotel.backend.security.AuthenticatedUserPrincipal;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.text.NumberFormat;

import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.UUID;

@Service
public class FrontDeskRequestService {

    public static final List<String> DEFAULT_REQUEST_CATEGORIES = List.of(
            "Special Assistance",
            "Additional Arrangements",
            "Room-Related Assistance",
            "Accessibility Assistance",
            "Special Occasion Support",
            "Wake-Up Call Assistance",
            "Luggage / Bellhop Service",
            "General Information",
            "Other Custom Request"
    );

    private static final int MAX_ATTACHMENTS = 4;
    private static final DateTimeFormatter TIME_FMT = DateTimeFormatter.ofPattern("hh:mm a", Locale.ENGLISH);

    private final HotelRepository hotelRepository;
    private final RoomRepository roomRepository;
    private final FrontDeskRequestCategoryRepository categoryRepository;
    private final FrontDeskRequestRepository requestRepository;
    private final GuestAuthService guestAuthService;
    private final FrontDeskNotificationService notificationService;
    private final FrontDeskRealtimeService realtimeService;
    private final ObjectMapper objectMapper;
    private UserRepository userRepository;
    private DepartmentRepository departmentRepository;
    private RoomServiceRequestRepository roomServiceRequestRepository;
    private MaintenanceIssueRepository maintenanceIssueRepository;
    private GuestOrderRepository guestOrderRepository;
    private GridFsImageService gridFsImageService;
    private PushNotificationService pushNotificationService;

    public FrontDeskRequestService(
            HotelRepository hotelRepository,
            RoomRepository roomRepository,
            FrontDeskRequestCategoryRepository categoryRepository,
            FrontDeskRequestRepository requestRepository,
            GuestAuthService guestAuthService,
            FrontDeskNotificationService notificationService,
            FrontDeskRealtimeService realtimeService,
            ObjectMapper objectMapper) {
        this.hotelRepository = hotelRepository;
        this.roomRepository = roomRepository;
        this.categoryRepository = categoryRepository;
        this.requestRepository = requestRepository;
        this.guestAuthService = guestAuthService;
        this.notificationService = notificationService;
        this.realtimeService = realtimeService;
        this.objectMapper = objectMapper;
    }

    @Autowired(required = false)
    public void setRoutingDependencies(
            UserRepository userRepository,
            DepartmentRepository departmentRepository,
            RoomServiceRequestRepository roomServiceRequestRepository,
            MaintenanceIssueRepository maintenanceIssueRepository,
            GuestOrderRepository guestOrderRepository) {
        this.userRepository = userRepository;
        this.departmentRepository = departmentRepository;
        this.roomServiceRequestRepository = roomServiceRequestRepository;
        this.maintenanceIssueRepository = maintenanceIssueRepository;
        this.guestOrderRepository = guestOrderRepository;
    }

    @Autowired(required = false)
    public void setGridFsImageService(GridFsImageService gridFsImageService) {
        this.gridFsImageService = gridFsImageService;
    }

    @Autowired(required = false)
    public void setPushNotificationService(PushNotificationService pushNotificationService) {
        this.pushNotificationService = pushNotificationService;
    }

    public Long resolveHotelIdForStaff(String slug) {
        return findHotelOrThrow(slug).getId();
    }

    public Long resolveHotelIdForGuest(String guestToken) {
        return guestAuthService.verifyGuestSession(guestToken).getHotelId();
    }

    // ------------------------------------------------------------------
    // Request Categories (Hotel-Scoped: FD manages, Guest Portal reads)
    // ------------------------------------------------------------------

    @Transactional
    public List<CategoryDto> listCategoriesForStaff(String slug) {
        Hotel hotel = findHotelOrThrow(slug);
        ensureDefaultCategoriesOnce(hotel);
        return categoryRepository.findByHotelOrderByNameAsc(hotel).stream()
                .map(CategoryDto::fromEntity)
                .toList();
    }

    @Transactional
    public List<CategoryDto> listCategoriesForGuest(String guestToken) {
        GuestSessionResponse session = guestAuthService.verifyGuestSession(guestToken);
        Hotel hotel = hotelRepository.findById(session.getHotelId())
                .orElseThrow(() -> new ResourceNotFoundException("Hotel not found."));
        ensureDefaultCategoriesOnce(hotel);
        return categoryRepository.findByHotelOrderByNameAsc(hotel).stream()
                .map(CategoryDto::fromEntity)
                .toList();
    }

    @Transactional
    public CategoryDto addCategory(String slug, CreateCategoryInput input) {
        Hotel hotel = findHotelOrThrow(slug);
        ensureDefaultCategoriesOnce(hotel);

        String cleanName = input != null && input.name() != null ? input.name().trim() : "";
        if (cleanName.length() < 2 || cleanName.length() > 100) {
            throw new IllegalArgumentException("Category name must be between 2 and 100 characters.");
        }
        if (categoryRepository.existsByHotelAndNameIgnoreCase(hotel, cleanName)) {
            throw new IllegalStateException("Request category '" + cleanName + "' already exists.");
        }
        if (!hotel.isFdCategoriesSeeded()) {
            hotel.setFdCategoriesSeeded(true);
            hotelRepository.save(hotel);
        }
        FrontDeskRequestCategory saved = categoryRepository.save(new FrontDeskRequestCategory(hotel, cleanName));
        realtimeService.publishHotelEventAfterCommit(hotel.getId(), "CATEGORIES_UPDATED", null);
        return CategoryDto.fromEntity(saved);
    }

    @Transactional
    public void deleteCategory(String slug, Long categoryId) {
        Hotel hotel = findHotelOrThrow(slug);
        FrontDeskRequestCategory existing = categoryRepository.findByIdAndHotelId(categoryId, hotel.getId())
                .orElseThrow(() -> new ResourceNotFoundException("Request category not found for this hotel."));
        categoryRepository.delete(existing);
        realtimeService.publishHotelEventAfterCommit(hotel.getId(), "CATEGORIES_UPDATED", null);
    }

    // ------------------------------------------------------------------
    // Guest Portal Requests (Authenticated via Guest QR cookie)
    // ------------------------------------------------------------------

    @Transactional(readOnly = true)
    public List<RequestDto> listGuestRequests(String guestToken) {
        GuestSessionResponse session = guestAuthService.verifyGuestSession(guestToken);
        String stayRef = session.getBookingRef();
        List<FrontDeskRequest> rows = (stayRef != null && !stayRef.isBlank())
                ? requestRepository.findByHotelIdAndRoomNumberAndStayRefOrderByCreatedAtDesc(
                        session.getHotelId(), session.getRoomNumber(), stayRef)
                : requestRepository.findByHotelIdAndRoomNumberOrderByCreatedAtDesc(
                        session.getHotelId(), session.getRoomNumber());

        return rows.stream().map(this::toDto).toList();
    }

    @Transactional
    public RequestDto createGuestRequest(String guestToken, CreateGuestRequestInput input) {
        GuestSessionResponse session = guestAuthService.verifyGuestSession(guestToken);
        Hotel hotel = hotelRepository.findById(session.getHotelId())
                .orElseThrow(() -> new ResourceNotFoundException("Hotel not found."));
        Room room = roomRepository.findOneByHotelIdAndRoomNumber(hotel.getId(), session.getRoomNumber())
                .orElseThrow(() -> new ResourceNotFoundException("Room " + session.getRoomNumber() + " not found."));

        if (!room.isOccupied()) {
            throw new IllegalStateException("Room " + room.getRoomNumber() + " does not have an active stay.");
        }

        String stayRef = room.getBookingRef();
        if (stayRef == null || stayRef.isBlank()) {
            stayRef = session.getBookingRef();
        }
        String guestName = (room.getGuestName() != null && !room.getGuestName().isBlank())
                ? room.getGuestName().trim()
                : (session.getGuestName() != null ? session.getGuestName() : "Guest");

        boolean isVip = room.isVip();

        FrontDeskRequest entity = new FrontDeskRequest();
        entity.setHotel(hotel);
        entity.setRequestRef(nextRequestRef(hotel.getId(), room.getRoomNumber()));
        entity.setRoomNumber(room.getRoomNumber());
        entity.setStayRef(stayRef);
        entity.setGuestName(guestName);
        entity.setGuestPhone(cleanOptional(room.getGuestPhone()));
        entity.setGuestEmail(cleanOptional(room.getGuestEmail()));
        entity.setSource("GUEST_PORTAL");
        entity.setCategory(cleanRequired(input.category(), "Request category is required.", 100));
        entity.setPreferredDateTime(cleanOptional(input.preferredDateTime(), 120));
        entity.setDescription(cleanRequired(input.description(), "Please enter a description for your request.", 4000));
        entity.setAdditionalInstructions(cleanOptional(input.additionalInstructions(), 1000));
        entity.setAttachmentsJson(serializeList(sanitizeAttachments(input.attachments())));
        entity.setStatus("Submitted");
        entity.setLastReplySender(null);
        entity.setFdUnread(true);
        entity.setGuestUnread(false);
        entity.setVip(isVip);
        entity.setPriority(isVip ? "HIGH" : "NORMAL");
        entity.setSeen(false);

        List<HistoryEntryDto> history = List.of(
                new HistoryEntryDto(nowLabel(), "Submitted", guestName, "Submitted via Guest Portal")
        );
        entity.setHistoryJson(serializeList(history));
        entity.setRepliesJson(serializeList(List.of()));

        FrontDeskRequest saved = requestRepository.save(entity);
        notificationService.createNotification(
                hotel,
                saved.getId(),
                isVip ? "VIP_GUEST_REQUEST" : "GUEST_REQUEST",
                (isVip ? "VIP Request · " : "New request · ") + saved.getCategory(),
                saved.getDescription(),
                saved.getRoomNumber(),
                saved.getGuestName(),
                "requests"
        );
        realtimeService.publishHotelEventAfterCommit(hotel.getId(), "REQUEST_CREATED", saved.getId());
        return toDto(saved);
    }

    @Transactional
    public RequestDto addGuestReply(String guestToken, Long requestId, String replyText) {
        GuestSessionResponse session = guestAuthService.verifyGuestSession(guestToken);
        String cleanText = cleanRequired(replyText, "Reply text cannot be empty.", 2000);

        FrontDeskRequest entity = requestRepository.findByIdAndHotelId(requestId, session.getHotelId())
                .orElseThrow(() -> new ResourceNotFoundException("Front Desk request not found."));

        boolean sameRoom = Objects.equals(entity.getRoomNumber(), session.getRoomNumber());
        boolean sameStay = entity.getStayRef() == null || entity.getStayRef().isBlank()
                || Objects.equals(entity.getStayRef(), session.getBookingRef());
        if (!sameRoom || !sameStay) {
            throw new ResourceNotFoundException("Front Desk request not found for this stay.");
        }

        String actor = session.getGuestName() != null && !session.getGuestName().isBlank()
                ? session.getGuestName()
                : "Guest";

        List<ReplyEntryDto> replies = new ArrayList<>(deserializeList(entity.getRepliesJson(), new TypeReference<>() {}));
        replies.add(new ReplyEntryDto(
                "rep-" + UUID.randomUUID().toString().substring(0, 8),
                "guest",
                actor,
                cleanText,
                nowLabel()
        ));
        entity.setRepliesJson(serializeList(replies));
        entity.setLastReplySender("guest");
        entity.setFdUnread(true);
        entity.setSeen(false);
        entity.setGuestUnread(false);

        List<HistoryEntryDto> history = new ArrayList<>(deserializeList(entity.getHistoryJson(), new TypeReference<>() {}));
        history.add(new HistoryEntryDto(nowLabel(), "Guest Reply", actor, cleanText));
        entity.setHistoryJson(serializeList(history));

        FrontDeskRequest saved = requestRepository.save(entity);
        notificationService.createNotification(
                entity.getHotel(),
                saved.getId(),
                "GUEST_MESSAGE",
                "Message from " + actor + " · " + saved.getCategory(),
                cleanText,
                saved.getRoomNumber(),
                saved.getGuestName(),
                "requests"
        );
        realtimeService.publishHotelEventAfterCommit(entity.getHotel().getId(), "GUEST_MESSAGE", saved.getId());
        return toDto(saved);
    }

    @Transactional
    public RequestDto markGuestRead(String guestToken, Long requestId) {
        GuestSessionResponse session = guestAuthService.verifyGuestSession(guestToken);
        FrontDeskRequest entity = requestRepository.findByIdAndHotelId(requestId, session.getHotelId())
                .orElseThrow(() -> new ResourceNotFoundException("Front Desk request not found."));

        boolean sameRoom = Objects.equals(entity.getRoomNumber(), session.getRoomNumber());
        boolean sameStay = entity.getStayRef() == null || entity.getStayRef().isBlank()
                || Objects.equals(entity.getStayRef(), session.getBookingRef());
        if (!sameRoom || !sameStay) {
            throw new ResourceNotFoundException("Front Desk request not found for this stay.");
        }

        if (entity.isGuestUnread()) {
            entity.setGuestUnread(false);
            entity = requestRepository.save(entity);
        }
        return toDto(entity);
    }

    // ------------------------------------------------------------------
    // Staff Front Desk Endpoints (FD / GM / Supervisor / Admin)
    // ------------------------------------------------------------------

    @Transactional(readOnly = true)
    public List<RoutingStaffDto> listRoutingStaff(String slug, String departmentKey) {
        Hotel hotel = findHotelOrThrow(slug);
        if (userRepository == null) {
            return List.of();
        }
        String canonicalDept = normalizeRoutingDepartment(departmentKey);
        Role requiredRole = requiredRoleForRoutingDepartment(canonicalDept);

        // Count live active tasks assigned per staff member (by user ID and/or name)
        java.util.Map<Long, Integer> workloadById = new java.util.HashMap<>();
        java.util.Map<String, Integer> workloadByName = new java.util.HashMap<>();
        for (FrontDeskRequest r : requestRepository.findByHotelIdOrderByCreatedAtDesc(hotel.getId())) {
            if (isDoneStatus(r.getStatus())) continue;
            String assignee = r.getAssigneeName();
            if (assignee != null && !assignee.isBlank()) {
                workloadByName.merge(assignee.trim().toLowerCase(Locale.ROOT), 1, Integer::sum);
            }
        }
        if (roomServiceRequestRepository != null) {
            for (var rsr : roomServiceRequestRepository.findByHotelIdOrderByCreatedAtDesc(hotel.getId())) {
                String status = rsr.getStatus() == null ? "" : rsr.getStatus().name().trim().toLowerCase(Locale.ROOT);
                if (status.equals("completed") || status.equals("delivered") || status.equals("cancelled") || status.equals("rejected")) {
                    continue;
                }
                if (rsr.getAssigneeId() != null) {
                    workloadById.merge(rsr.getAssigneeId(), 1, Integer::sum);
                } else if (rsr.getAssigneeName() != null && !rsr.getAssigneeName().isBlank()) {
                    workloadByName.merge(rsr.getAssigneeName().trim().toLowerCase(Locale.ROOT), 1, Integer::sum);
                }
            }
        }
        if (maintenanceIssueRepository != null) {
            for (var mi : maintenanceIssueRepository.findByHotelIdOrderByCreatedAtDesc(hotel.getId())) {
                String status = mi.getStatus() == null ? "" : mi.getStatus().trim().toLowerCase(Locale.ROOT);
                if (status.equals("completed") || status.equals("resolved") || status.equals("closed") || status.equals("cancelled")) {
                    continue;
                }
                if (mi.getAssigneeId() != null) {
                    workloadById.merge(mi.getAssigneeId(), 1, Integer::sum);
                } else if (mi.getAssigneeName() != null && !mi.getAssigneeName().isBlank()) {
                    workloadByName.merge(mi.getAssigneeName().trim().toLowerCase(Locale.ROOT), 1, Integer::sum);
                }
            }
        }

        return userRepository.findByHotelIdWithDepartment(hotel.getId()).stream()
                .filter(User::isActive)
                .filter(u -> u.getRole() == requiredRole)
                .filter(u -> u.getDepartment() != null && matchesRoutingDepartment(u.getDepartment().getName(), canonicalDept))
                .sorted(Comparator
                        .comparing((User u) -> !u.isOnDuty())
                        .thenComparing(User::getFullName, String.CASE_INSENSITIVE_ORDER))
                .map(u -> {
                    String duty = (u.getDutyStatus() != null && !u.getDutyStatus().isBlank())
                            ? u.getDutyStatus().trim().toUpperCase(Locale.ROOT)
                            : "ON_DUTY";
                    int activeCount = workloadById.getOrDefault(u.getId(), 0)
                            + workloadByName.getOrDefault(u.getFullName().trim().toLowerCase(Locale.ROOT), 0);
                    return new RoutingStaffDto(
                            u.getId(),
                            u.getFullName(),
                            u.getEmployeeCode(),
                            u.getRole().name(),
                            u.getDepartment().getName(),
                            duty,
                            u.isOnDuty(),
                            activeCount
                    );
                })
                .toList();
    }

    private static boolean isDoneStatus(String status) {
        if (status == null) return false;
        String norm = status.trim().toLowerCase(Locale.ROOT);
        return norm.equals("completed") || norm.equals("resolved") || norm.equals("closed") || norm.equals("finished");
    }

    @Transactional
    public void deleteCompletedRequest(String slug, Long requestId) {
        Hotel hotel = findHotelOrThrow(slug);
        FrontDeskRequest entity = requestRepository.findByIdAndHotelId(requestId, hotel.getId())
                .orElseThrow(() -> new ResourceNotFoundException("Front Desk request not found."));
        if (!isDoneStatus(entity.getStatus())) {
            throw new IllegalStateException("Only completed requests can be deleted.");
        }
        requestRepository.delete(entity);
        realtimeService.publishHotelEventAfterCommit(hotel.getId(), "REQUEST_DELETED", requestId);
    }

    @Transactional(readOnly = true)
    public List<RequestDto> listHotelRequests(String slug) {
        Hotel hotel = findHotelOrThrow(slug);
        Comparator<FrontDeskRequest> vipPriorityOrder = (a, b) -> {
            boolean aHigh = a.isVip() || "HIGH".equalsIgnoreCase(a.getPriority());
            boolean bHigh = b.isVip() || "HIGH".equalsIgnoreCase(b.getPriority());
            if (aHigh != bHigh) {
                return aHigh ? -1 : 1;
            }
            if (aHigh) {
                if (a.getCreatedAt() == null && b.getCreatedAt() == null) {
                    return Long.compare(a.getId(), b.getId());
                }
                if (a.getCreatedAt() == null) return 1;
                if (b.getCreatedAt() == null) return -1;
                int cmp = a.getCreatedAt().compareTo(b.getCreatedAt());
                return cmp != 0 ? cmp : Long.compare(a.getId(), b.getId());
            }
            if (a.getCreatedAt() == null && b.getCreatedAt() == null) {
                return Long.compare(b.getId(), a.getId());
            }
            if (a.getCreatedAt() == null) return 1;
            if (b.getCreatedAt() == null) return -1;
            int cmp = b.getCreatedAt().compareTo(a.getCreatedAt());
            return cmp != 0 ? cmp : Long.compare(b.getId(), a.getId());
        };
        return requestRepository.findByHotelIdOrderByCreatedAtDesc(hotel.getId()).stream()
                .sorted(vipPriorityOrder)
                .map(this::toDto)
                .toList();
    }

    @Transactional
    public RequestDto createStaffCase(
            String slug,
            AuthenticatedUserPrincipal staff,
            CreateStaffCaseInput input) {
        Hotel hotel = findHotelOrThrow(slug);

        String roomNumber = cleanOptional(input.roomNumber(), 40);
        Room matchedRoom = null;
        if (roomNumber != null) {
            matchedRoom = roomRepository.findOneByHotelIdAndRoomNumber(hotel.getId(), roomNumber).orElse(null);
        }

        String guestName = cleanOptional(input.guestName(), 120);
        if (guestName == null && matchedRoom != null && matchedRoom.getGuestName() != null && !matchedRoom.getGuestName().isBlank()) {
            guestName = matchedRoom.getGuestName().trim();
        }
        if (guestName == null || guestName.length() < 2) {
            throw new IllegalArgumentException("Guest name must be at least 2 characters.");
        }

        String source = normalizeChannel(input.channel());
        String actor = staff != null && staff.getFullName() != null && !staff.getFullName().isBlank()
                ? staff.getFullName()
                : "Front Desk";

        FrontDeskRequest entity = new FrontDeskRequest();
        entity.setHotel(hotel);
        entity.setRequestRef(nextRequestRef(hotel.getId(), roomNumber));
        entity.setRoomNumber(roomNumber);
        if (matchedRoom != null && (matchedRoom.isOccupied() || "EXPECTED".equalsIgnoreCase(matchedRoom.getBadgeStatus()))) {
            entity.setStayRef(cleanOptional(matchedRoom.getBookingRef(), 80));
            entity.setGuestPhone(cleanOptional(matchedRoom.getGuestPhone(), 60));
            entity.setGuestEmail(cleanOptional(matchedRoom.getGuestEmail(), 160));
        }
        entity.setGuestName(guestName);
        entity.setSource(source);
        entity.setCategory(cleanRequired(input.category(), "Request category is required.", 100));
        entity.setPreferredDateTime(cleanOptional(input.preferredDateTime(), 120));
        entity.setDescription(cleanRequired(input.description(), "Description is required.", 4000));
        entity.setAdditionalInstructions(cleanOptional(input.additionalInstructions(), 1000));
        entity.setAttachmentsJson(serializeList(sanitizeAttachments(input.attachments())));
        entity.setStatus("Submitted");
        boolean isVip = matchedRoom != null && matchedRoom.isVip();
        entity.setLastReplySender("front_desk");
        entity.setFdUnread(false);
        entity.setGuestUnread(matchedRoom != null && matchedRoom.isOccupied());
        entity.setVip(isVip);
        entity.setPriority(isVip ? "HIGH" : "NORMAL");
        entity.setSeen(true);

        List<HistoryEntryDto> history = List.of(
                new HistoryEntryDto(nowLabel(), "Submitted", actor, "Captured via " + formatSourceLabel(source))
        );
        entity.setHistoryJson(serializeList(history));
        entity.setRepliesJson(serializeList(List.of()));

        FrontDeskRequest saved = requestRepository.save(entity);
        realtimeService.publishHotelEventAfterCommit(hotel.getId(), "REQUEST_CREATED", saved.getId());
        return toDto(saved);
    }

    @Transactional
    public RequestDto applyStaffAction(
            String slug,
            AuthenticatedUserPrincipal staff,
            Long requestId,
            StaffActionInput input) {
        Hotel hotel = findHotelOrThrow(slug);
        FrontDeskRequest entity = requestRepository.findByIdAndHotelId(requestId, hotel.getId())
                .orElseThrow(() -> new ResourceNotFoundException("Front Desk request not found."));

        String action = input != null && input.action() != null
                ? input.action().trim().toUpperCase(Locale.ROOT)
                : "";
        String actor = staff != null && staff.getFullName() != null && !staff.getFullName().isBlank()
                ? staff.getFullName()
                : "Front Desk Coordinator";
        String note = cleanOptional(input != null ? input.note() : null, 2000);

        List<HistoryEntryDto> history = new ArrayList<>(deserializeList(entity.getHistoryJson(), new TypeReference<>() {}));

        switch (action) {
            case "MARK_READ" -> {
                entity.setFdUnread(false);
                entity.setSeen(true);
                FrontDeskRequest saved = requestRepository.save(entity);
                notificationService.markRequestNotificationsRead(hotel.getId(), saved.getId());
                realtimeService.publishHotelEventAfterCommit(hotel.getId(), "REQUEST_MARK_READ", saved.getId());
                return toDto(saved);
            }
            case "ACKNOWLEDGE" -> {
                entity.markAcknowledged(java.time.LocalDateTime.now());
                entity.setStatus("Acknowledged");
                entity.setFdUnread(false);
                entity.setSeen(true);
                entity.setGuestUnread(true);
                history.add(new HistoryEntryDto(nowLabel(), "Acknowledged", actor,
                        note != null ? note : "Acknowledged by " + actor));
            }
            case "COMPLETE" -> {
                java.time.LocalDateTime now = java.time.LocalDateTime.now();
                entity.markAcknowledged(now);
                entity.markDelivered(now);
                entity.setStatus("Completed");
                entity.setFdUnread(false);
                entity.setSeen(true);
                entity.setGuestUnread(true);
                history.add(new HistoryEntryDto(nowLabel(), "Completed", actor,
                        note != null ? note : "Marked completed by " + actor));
            }
            case "RESOLVE" -> {
                if (note == null) {
                    throw new IllegalArgumentException("Resolution notes are required to close the case.");
                }
                java.time.LocalDateTime now = java.time.LocalDateTime.now();
                entity.markAcknowledged(now);
                entity.markDelivered(now);
                entity.setStatus("Resolved");
                entity.setFdUnread(false);
                entity.setSeen(true);
                entity.setGuestUnread(true);
                entity.setResolutionNotes(note);
                history.add(new HistoryEntryDto(nowLabel(), "Resolved", actor, "Case resolved: " + note));
            }
            case "ROUTE" -> {
                String routedTo = cleanRequired(input != null ? input.routedTo() : null, "Destination department is required.", 100);
                String canonicalDept = normalizeRoutingDepartment(routedTo);
                Role requiredRole = requiredRoleForRoutingDepartment(canonicalDept);

                User assigneeUser = null;
                if (input != null && input.assigneeId() != null && userRepository != null) {
                    assigneeUser = userRepository.findByIdAndHotelIdWithDepartment(input.assigneeId(), hotel.getId())
                            .filter(User::isActive)
                            .filter(u -> u.getRole() == requiredRole)
                            .filter(u -> u.getDepartment() != null && matchesRoutingDepartment(u.getDepartment().getName(), canonicalDept))
                            .orElseThrow(() -> new IllegalArgumentException("Selected staff member is not active in " + routedTo + "."));
                }

                String assignee = assigneeUser != null
                        ? assigneeUser.getFullName()
                        : cleanOptional(input != null ? input.assigneeName() : null, 120);
                String sla = cleanOptional(input != null ? input.slaWindow() : null, 80);
                String routingInst = cleanOptional(input != null ? input.routingInstructions() : null, 1000);

                entity.setStatus("Forwarded");
                entity.setFdUnread(false);
                entity.setSeen(true);
                entity.setGuestUnread(true);
                entity.setRoutedTo(routedTo);
                entity.setAssigneeName(assignee);
                entity.setSlaWindow(sla);
                entity.setRoutingInstructions(routingInst);

                routeToDepartmentQueue(hotel, entity, canonicalDept, assigneeUser, assignee, routingInst, actor, input);

                String routeNote = "Forwarded to " + routedTo
                        + (assignee != null ? " (" + assignee + ")" : "")
                        + (routingInst != null ? " — " + routingInst : "");
                history.add(new HistoryEntryDto(nowLabel(), "Forwarded", actor, routeNote));
            }
            case "ESCALATE" -> {
                String reason = note != null ? note : "Escalated to General Manager by " + actor;
                entity.setStatus("Escalated");
                entity.setFdUnread(false);
                entity.setSeen(true);
                entity.setGuestUnread(true);
                entity.setEscalationReason(reason);
                history.add(new HistoryEntryDto(nowLabel(), "Escalated", actor, "Escalated to General Manager: " + reason));
                notificationService.createNotification(
                        hotel,
                        entity.getId(),
                        "GM_ESCALATION",
                        "Escalated to GM · " + (entity.getRoomNumber() != null ? "Room " + entity.getRoomNumber() : entity.getCategory()),
                        reason,
                        entity.getRoomNumber(),
                        entity.getGuestName(),
                        "escalations"
                );
            }
            case "REPLY" -> {
                String replyText = cleanOptional(input != null ? input.replyText() : null, 2000);
                if (replyText == null) {
                    replyText = note;
                }
                if (replyText == null) {
                    throw new IllegalArgumentException("Reply text is required.");
                }
                List<ReplyEntryDto> replies = new ArrayList<>(deserializeList(entity.getRepliesJson(), new TypeReference<>() {}));
                replies.add(new ReplyEntryDto(
                        "rep-" + UUID.randomUUID().toString().substring(0, 8),
                        "front_desk",
                        actor,
                        replyText,
                        nowLabel()
                ));
                entity.markAcknowledged(java.time.LocalDateTime.now());
                entity.setRepliesJson(serializeList(replies));
                entity.setLastReplySender("front_desk");
                entity.setFdUnread(false);
                entity.setSeen(true);
                entity.setGuestUnread(true);
                history.add(new HistoryEntryDto(nowLabel(), "Front Desk Reply", actor, replyText));
            }
            default -> throw new IllegalArgumentException("Unsupported Front Desk request action: " + action);
        }

        entity.setHistoryJson(serializeList(history));
        FrontDeskRequest saved = requestRepository.save(entity);
        if (!"ESCALATE".equals(action)) {
            notificationService.markRequestNotificationsRead(hotel.getId(), saved.getId());
        }
        realtimeService.publishHotelEventAfterCommit(hotel.getId(), "REQUEST_" + action, saved.getId());
        return toDto(saved);
    }

    private void routeToDepartmentQueue(
            Hotel hotel,
            FrontDeskRequest entity,
            String canonicalDept,
            User assigneeUser,
            String assigneeName,
            String routingInstructions,
            String actor,
            StaffActionInput input) {
        String roomNo = entity.getRoomNumber() != null && !entity.getRoomNumber().isBlank()
                ? entity.getRoomNumber().trim()
                : "General";
        String stayRef = entity.getStayRef() != null && !entity.getStayRef().isBlank()
                ? entity.getStayRef().trim()
                : entity.getRequestRef();
        String combinedDesc = buildRoutedDescription(entity, routingInstructions);

        switch (canonicalDept) {
            case "housekeeping", "spa" -> {
                if (roomServiceRequestRepository == null || departmentRepository == null) return;
                Department dept = departmentRepository.findByHotelIdOrderByNameAsc(hotel.getId()).stream()
                        .filter(d -> matchesRoutingDepartment(d.getName(), canonicalDept))
                        .findFirst()
                        .orElse(null);
                if (dept == null) return;
                String title = entity.getCategory() + " · Room " + roomNo;
                if (title.length() > 240) title = title.substring(0, 240);
                RoomServiceRequest req = new RoomServiceRequest(
                        UUID.randomUUID(),
                        hotel.getId(),
                        dept.getId(),
                        roomNo.length() > 20 ? roomNo.substring(0, 20) : roomNo,
                        stayRef.length() > 60 ? stayRef.substring(0, 60) : stayRef,
                        title,
                        combinedDesc,
                        entity.getGuestName() != null && !entity.getGuestName().isBlank() ? entity.getGuestName() : "Guest"
                );
                if (assigneeUser != null) {
                    req.assign(assigneeUser.getId(), assigneeUser.getFullName(), actor, routingInstructions);
                }
                roomServiceRequestRepository.saveAndFlush(req);
                if ("housekeeping".equals(canonicalDept) && !"General".equalsIgnoreCase(roomNo)) {
                    roomRepository.findByHotelAndRoomNumber(hotel, roomNo).ifPresent(room -> {
                        // Set cleaning flag independently without overwriting Maintenance, Inspection, DND, or Booked occupancy.
                        String curReadiness = room.getReadiness() != null ? room.getReadiness().toLowerCase(Locale.ROOT) : "ready";
                        if (!"inspection_pending".equals(curReadiness)
                                && !"inspection_failed".equals(curReadiness)
                                && !"out_of_order".equals(curReadiness)) {
                            room.setReadiness("cleaning");
                        }
                        room.setCleaningCategory(room.isOccupied() ? "guest_request" : "checkout");
                        if (room.isOccupied()) {
                            room.setBadgeStatus("OCCUPIED");
                        } else if (!room.isDnd() && !"EXPECTED".equalsIgnoreCase(room.getBadgeStatus())) {
                            room.setBadgeStatus("CLEANING");
                        }
                        roomRepository.save(room);
                        realtimeService.publishHotelEventAfterCommit(hotel.getId(), "ROOM_UPDATED", null);
                    });
                }
                realtimeService.publishHotelEventAfterCommit(hotel.getId(), "ROOM_SERVICE_UPDATED", null);
            }
            case "maintenance" -> {
                if (maintenanceIssueRepository == null) return;
                String maintCategory = cleanOptional(input != null ? input.maintenanceCategory() : null, 100);
                if (maintCategory == null) {
                    maintCategory = entity.getCategory() != null && !entity.getCategory().isBlank()
                            ? entity.getCategory().trim()
                            : "Maintenance";
                }
                String maintSubcategory = cleanOptional(input != null ? input.maintenanceSubcategory() : null, 120);
                String maintDescRaw = cleanOptional(input != null ? input.maintenanceDescription() : null, 2000);
                String maintPriorityRaw = cleanOptional(input != null ? input.maintenancePriority() : null, 20);
                String maintPriority = (maintPriorityRaw != null && maintPriorityRaw.equalsIgnoreCase("urgent"))
                        ? "urgent"
                        : (maintPriorityRaw != null && maintPriorityRaw.equalsIgnoreCase("normal"))
                                ? "normal"
                                : (entity.isVip() ? "urgent" : "normal");
                String maintVisitTime = cleanOptional(input != null ? input.maintenanceVisitTime() : null, 120);
                String maintRoomAccess = cleanOptional(input != null ? input.maintenanceRoomAccess() : null, 160);
                String maintPhotoUrlRaw = input != null ? cleanOptional(input.maintenancePhotoUrl(), 3_000_000) : null;

                String issueRef = "MT-" + roomNo + "-" + UUID.randomUUID().toString().substring(0, 6).toUpperCase(Locale.ROOT);
                String resolvedPhotoUrl = null;
                if (maintPhotoUrlRaw != null) {
                    if (maintPhotoUrlRaw.startsWith("data:image/") && gridFsImageService != null) {
                        resolvedPhotoUrl = gridFsImageService.storeBase64Image(maintPhotoUrlRaw, issueRef, actor).url();
                    } else {
                        resolvedPhotoUrl = maintPhotoUrlRaw;
                    }
                }

                String issueTitle;
                if ("Others".equalsIgnoreCase(maintCategory) && maintDescRaw != null) {
                    issueTitle = "Others · " + (maintDescRaw.length() > 35 ? maintDescRaw.substring(0, 35) : maintDescRaw);
                } else if (maintSubcategory != null) {
                    issueTitle = maintCategory + " · " + maintSubcategory;
                } else {
                    issueTitle = maintCategory + " · Room " + roomNo;
                }
                if (issueTitle.length() > 240) issueTitle = issueTitle.substring(0, 240);

                StringBuilder maintDesc = new StringBuilder();
                if (maintDescRaw != null) {
                    maintDesc.append("Issue: ").append(maintDescRaw);
                } else {
                    maintDesc.append(combinedDesc);
                }
                if (maintVisitTime != null) {
                    maintDesc.append("\n\nPreferred Visit Time: ").append(maintVisitTime);
                }
                if (maintRoomAccess != null) {
                    maintDesc.append("\n\nRoom Access Permission: ").append(maintRoomAccess);
                }
                if (resolvedPhotoUrl != null) {
                    maintDesc.append("\n\nAttached Evidence: Photo attached");
                }
                if (routingInstructions != null && !routingInstructions.isBlank()) {
                    maintDesc.append("\n\nFront Desk Instructions: ").append(routingInstructions.trim());
                }
                String finalMaintDesc = maintDesc.length() > 2000 ? maintDesc.substring(0, 2000) : maintDesc.toString();

                MaintenanceIssue issue = new MaintenanceIssue();
                issue.setHotel(hotel);
                issue.setRoomNumber(roomNo);
                issue.setStayRef(entity.getStayRef());
                issue.setGuestName(entity.getGuestName());
                issue.setGuestEmail(entity.getGuestEmail());
                issue.setGuestPhone(entity.getGuestPhone());
                issue.setIssueRef(issueRef);
                issue.setCategory(maintCategory);
                issue.setSubcategory(maintSubcategory);
                issue.setTitle(issueTitle);
                issue.setDescription(finalMaintDesc);
                issue.setPriority(maintPriority);
                issue.setPhotoUrl(resolvedPhotoUrl);
                issue.setActiveForGuest(true);

                String maintAt = java.time.Instant.now().toString();
                List<HistoryEntryDto> maintTimeline = new ArrayList<>();
                String submitNote = "Routed from Front Desk (" + entity.getRequestRef() + ")"
                        + " (" + maintPriority.toUpperCase(Locale.ROOT) + ")";
                maintTimeline.add(new HistoryEntryDto(maintAt, "Submitted", actor, submitNote));
                if (assigneeUser != null) {
                    issue.setAssigneeId(assigneeUser.getId());
                    issue.setAssigneeEmployeeCode(assigneeUser.getEmployeeCode());
                    issue.setAssigneeName(assigneeUser.getFullName());
                    issue.setStatus("Assigned");
                    maintTimeline.add(new HistoryEntryDto(maintAt, "Assigned", actor,
                            "Assigned to " + assigneeUser.getFullName()
                                    + (routingInstructions != null ? ": " + routingInstructions : "")));
                } else {
                    issue.setStatus("Unassigned");
                }
                issue.setTimelineJson(serializeList(maintTimeline));
                MaintenanceIssue savedIssue = maintenanceIssueRepository.save(issue);
                if (!"General".equalsIgnoreCase(roomNo)) {
                    roomRepository.findByHotelAndRoomNumber(hotel, roomNo).ifPresent(room -> {
                        room.setMaintenanceReadiness("need_to_repair");
                        roomRepository.save(room);
                        realtimeService.publishHotelEventAfterCommit(hotel.getId(), "ROOM_UPDATED", null);
                    });
                }
                realtimeService.publishHotelEventAfterCommit(hotel.getId(), "MAINTENANCE_UPDATED", null);
                if (assigneeUser != null && pushNotificationService != null) {
                    pushNotificationService.notifyUser(
                            assigneeUser.getId(),
                            "New Maintenance Task · Room " + savedIssue.getRoomNumber(),
                            savedIssue.getCategory() + ": " + savedIssue.getTitle(),
                            java.util.Map.of(
                                    "type", "maintenance_task",
                                    "department", "maintenance",
                                    "roomNumber", savedIssue.getRoomNumber(),
                                    "taskId", "db-maint-" + savedIssue.getId()));
                }
            }
            case "fnb" -> {
                if (guestOrderRepository == null) return;
                List<CreateGuestOrderRequest.OrderItemInput> diningItems =
                        input != null && input.diningItems() != null ? input.diningItems() : List.of();
                GuestOrder order = new GuestOrder();
                order.setHotel(hotel);
                order.setRoomNumber(roomNo);
                order.setStayRef(entity.getStayRef());
                order.setGuestName(entity.getGuestName());
                order.setGuestEmail(entity.getGuestEmail());
                order.setGuestPhone(entity.getGuestPhone());
                order.setOrderRef("FB-" + roomNo + "-" + UUID.randomUUID().toString().substring(0, 6).toUpperCase(Locale.ROOT));
                order.setStatus("Order Placed");
                order.setActiveForGuest(true);

                if (!diningItems.isEmpty()) {
                    BigDecimal subtotal = BigDecimal.ZERO;
                    for (CreateGuestOrderRequest.OrderItemInput item : diningItems) {
                        BigDecimal lineTotal = item.price()
                                .multiply(BigDecimal.valueOf(item.qty()))
                                .setScale(2, RoundingMode.HALF_UP);
                        subtotal = subtotal.add(lineTotal);
                    }
                    BigDecimal tax = input.diningTaxAmount() != null
                            ? input.diningTaxAmount().setScale(2, RoundingMode.HALF_UP)
                            : BigDecimal.ZERO;
                    BigDecimal finalAmount = subtotal.add(tax).setScale(2, RoundingMode.HALF_UP);

                    String summary = diningItems.stream()
                            .map(i -> i.qty() + "x " + i.name().trim())
                            .collect(java.util.stream.Collectors.joining(", "));
                    if (summary.length() > 990) summary = summary.substring(0, 990) + "...";

                    order.setItemsSummary(summary);
                    order.setItemsJson(serializeList(diningItems));
                    order.setSubtotalAmount(subtotal);
                    order.setTaxAmount(tax);
                    order.setFinalAmount(finalAmount);

                    String diningNotes = cleanOptional(input.diningNotes(), 1000);
                    order.setNotes(diningNotes != null
                            ? diningNotes
                            : (combinedDesc.length() > 1000 ? combinedDesc.substring(0, 1000) : combinedDesc));
                    String reqAt = cleanOptional(input.diningRequestedServiceAt(), 80);
                    String fallbackReqAt = cleanOptional(entity.getPreferredDateTime(), 80);
                    order.setRequestedServiceAt(reqAt != null ? reqAt : fallbackReqAt);

                    boolean folioUpdated = false;
                    if (!"General".equalsIgnoreCase(roomNo)) {
                        Room targetRoom = roomRepository.findByHotelAndRoomNumber(hotel, roomNo).orElse(null);
                        if (targetRoom != null) {
                            BigDecimal currentBalance = parseFolioBalance(targetRoom.getFolioBalance());
                            BigDecimal nextBalance = currentBalance.add(finalAmount).setScale(2, RoundingMode.HALF_UP);
                            targetRoom.setFolioBalance(formatInr(nextBalance));
                            roomRepository.save(targetRoom);
                            order.setAddedToFolio(true);
                            folioUpdated = true;
                        }
                    }
                    GuestOrder savedOrder = guestOrderRepository.save(order);
                    realtimeService.publishHotelEventAfterCommit(hotel.getId(), "ORDER_UPDATED", savedOrder.getId());
                    if (folioUpdated) {
                        realtimeService.publishHotelEventAfterCommit(hotel.getId(), "ROOM_UPDATED", null);
                    }
                } else {
                    String summary = entity.getCategory()
                            + (entity.getDescription() != null && !entity.getDescription().isBlank()
                                    ? " — " + entity.getDescription()
                                    : "");
                    if (summary.length() > 950) summary = summary.substring(0, 950);
                    order.setItemsSummary(summary);
                    order.setItemsJson("[]");
                    order.setSubtotalAmount(BigDecimal.ZERO);
                    order.setTaxAmount(BigDecimal.ZERO);
                    order.setFinalAmount(BigDecimal.ZERO);
                    order.setAddedToFolio(false);
                    order.setNotes(combinedDesc.length() > 1000 ? combinedDesc.substring(0, 1000) : combinedDesc);
                    order.setRequestedServiceAt(entity.getPreferredDateTime());
                    GuestOrder savedOrder = guestOrderRepository.save(order);
                    realtimeService.publishHotelEventAfterCommit(hotel.getId(), "ORDER_UPDATED", savedOrder.getId());
                }
            }
            default -> {
                // Unknown routing department; FrontDeskRequest status is already updated.
            }
        }
    }

    private static String buildRoutedDescription(FrontDeskRequest entity, String routingInstructions) {
        StringBuilder sb = new StringBuilder();
        if (entity.getDescription() != null && !entity.getDescription().isBlank()) {
            sb.append(entity.getDescription().trim());
        }
        String guestLine = "";
        if (entity.getGuestName() != null && !entity.getGuestName().isBlank()) {
            guestLine += entity.getGuestName().trim();
        }
        if (entity.getGuestPhone() != null && !entity.getGuestPhone().isBlank()) {
            guestLine += (guestLine.isEmpty() ? "" : " · ") + entity.getGuestPhone().trim();
        } else if (entity.getGuestEmail() != null && !entity.getGuestEmail().isBlank()) {
            guestLine += (guestLine.isEmpty() ? "" : " · ") + entity.getGuestEmail().trim();
        }
        if (!guestLine.isEmpty()) {
            if (!sb.isEmpty()) sb.append("\n");
            sb.append("Guest: ").append(guestLine);
        }
        if (entity.getPreferredDateTime() != null && !entity.getPreferredDateTime().isBlank()) {
            if (!sb.isEmpty()) sb.append("\n");
            sb.append("Preferred Time: ").append(entity.getPreferredDateTime().trim());
        }
        if (routingInstructions != null && !routingInstructions.isBlank()) {
            if (!sb.isEmpty()) sb.append("\n");
            sb.append("Front Desk Instructions: ").append(routingInstructions.trim());
        }
        String out = sb.toString();
        return out.length() > 3900 ? out.substring(0, 3900) : out;
    }

    private static String normalizeRoutingDepartment(String raw) {
        String lower = raw != null ? raw.trim().toLowerCase(Locale.ROOT) : "";
        if (lower.contains("maint") || lower.contains("eng")) return "maintenance";
        if (lower.contains("food") || lower.contains("beverage") || lower.contains("dining") || lower.contains("f&b") || lower.equals("fnb") || lower.contains("room_service")) return "fnb";
        if (lower.contains("spa") || lower.contains("wellness")) return "spa";
        return "housekeeping";
    }

    private static Role requiredRoleForRoutingDepartment(String canonicalDept) {
        return switch (canonicalDept) {
            case "fnb" -> Role.SUPERVISOR;
            default -> Role.FULFILLER;
        };
    }

    private static boolean matchesRoutingDepartment(String deptName, String canonicalDept) {
        if (deptName == null) return false;
        String lower = deptName.trim().toLowerCase(Locale.ROOT);
        return switch (canonicalDept) {
            case "housekeeping" -> lower.contains("housekeep");
            case "maintenance" -> lower.contains("maint") || lower.contains("eng");
            case "fnb" -> lower.contains("dining") || lower.contains("food") || lower.contains("beverage") || lower.contains("f&b");
            case "spa" -> lower.contains("spa") || lower.contains("wellness");
            default -> false;
        };
    }

    // ------------------------------------------------------------------
    // Helpers
    // ------------------------------------------------------------------

    public void seedDefaultsForNewHotel(Hotel hotel) {
        ensureDefaultCategoriesOnce(hotel);
    }

    private void ensureDefaultCategoriesOnce(Hotel hotel) {
        if (hotel.isFdCategoriesSeeded()) {
            return;
        }
        synchronized (("fd-req-cat-seed-" + hotel.getId()).intern()) {
            if (categoryRepository.countByHotel(hotel) == 0) {
                for (String defaultName : DEFAULT_REQUEST_CATEGORIES) {
                    if (!categoryRepository.existsByHotelAndNameIgnoreCase(hotel, defaultName)) {
                        categoryRepository.save(new FrontDeskRequestCategory(hotel, defaultName));
                    }
                }
            }
            hotel.setFdCategoriesSeeded(true);
            hotelRepository.save(hotel);
        }
    }

    private Hotel findHotelOrThrow(String slug) {
        if (slug == null || slug.isBlank()) {
            throw new ResourceNotFoundException("Hotel slug is required.");
        }
        return hotelRepository.findBySlug(slug.trim().toLowerCase(Locale.ROOT))
                .orElseThrow(() -> new ResourceNotFoundException("Hotel not found with slug: " + slug));
    }

    private String nextRequestRef(Long hotelId, String roomNumber) {
        long seq = 1001 + requestRepository.countByHotelId(hotelId);
        String roomPart = (roomNumber != null && !roomNumber.isBlank())
                ? roomNumber.replaceAll("[^A-Za-z0-9]", "")
                : "GEN";
        if (roomPart.length() > 6) {
            roomPart = roomPart.substring(0, 6);
        }
        return "FDR-" + roomPart.toUpperCase(Locale.ROOT) + "-" + seq;
    }

    private List<AttachmentDto> sanitizeAttachments(List<AttachmentDto> raw) {
        if (raw == null || raw.isEmpty()) {
            return List.of();
        }
        List<AttachmentDto> clean = new ArrayList<>();
        for (AttachmentDto item : raw) {
            if (item == null || item.name() == null || item.name().isBlank()) {
                continue;
            }
            if (clean.size() >= MAX_ATTACHMENTS) {
                break;
            }
            String url = item.url() != null ? item.url() : "";
            if (url.length() > 3_000_000) {
                throw new IllegalArgumentException("Attachment '" + item.name() + "' exceeds maximum upload size.");
            }
            String id = (item.id() != null && !item.id().isBlank())
                    ? item.id()
                    : "att-" + UUID.randomUUID().toString().substring(0, 8);
            clean.add(new AttachmentDto(
                    id,
                    cleanOptional(item.name(), 200),
                    cleanOptional(item.size(), 40),
                    item.sizeKb(),
                    cleanOptional(item.type(), 120),
                    url,
                    cleanOptional(item.caption(), 300)
            ));
        }
        return clean;
    }

    private RequestDto toDto(FrontDeskRequest entity) {
        List<AttachmentDto> attachments = deserializeList(entity.getAttachmentsJson(), new TypeReference<>() {});
        List<HistoryEntryDto> history = deserializeList(entity.getHistoryJson(), new TypeReference<>() {});
        List<ReplyEntryDto> replies = deserializeList(entity.getRepliesJson(), new TypeReference<>() {});
        return new RequestDto(
                entity.getId(),
                entity.getRequestRef(),
                entity.getHotel() != null ? entity.getHotel().getId() : null,
                entity.getRoomNumber(),
                entity.getStayRef(),
                entity.getGuestName(),
                entity.getGuestPhone(),
                entity.getGuestEmail(),
                entity.getSource(),
                entity.getCategory(),
                entity.getPreferredDateTime(),
                entity.getDescription(),
                entity.getAdditionalInstructions(),
                attachments,
                entity.getStatus(),
                entity.getRoutedTo(),
                entity.getAssigneeName(),
                entity.getSlaWindow(),
                entity.getRoutingInstructions(),
                entity.getResolutionNotes(),
                entity.getEscalationReason(),
                history,
                replies,
                entity.getLastReplySender(),
                entity.isFdUnread(),
                entity.isGuestUnread(),
                entity.isVip(),
                entity.getPriority(),
                entity.isSeen(),
                entity.getCreatedAt(),
                entity.getUpdatedAt()
        );
    }

    private String serializeList(Object list) {
        try {
            return objectMapper.writeValueAsString(list);
        } catch (JsonProcessingException ex) {
            throw new IllegalStateException("Unable to serialize Front Desk request data.", ex);
        }
    }

    private <T> List<T> deserializeList(String json, TypeReference<List<T>> typeRef) {
        if (json == null || json.isBlank()) {
            return List.of();
        }
        try {
            return objectMapper.readValue(json, typeRef);
        } catch (JsonProcessingException ex) {
            return List.of();
        }
    }

    private static String normalizeChannel(String channel) {
        if (channel == null || channel.isBlank()) {
            return "WALK_IN";
        }
        String norm = channel.trim().toUpperCase(Locale.ROOT).replace('-', '_').replace(' ', '_');
        return switch (norm) {
            case "PHONE" -> "PHONE";
            case "EMAIL" -> "EMAIL";
            case "GUEST_PORTAL" -> "GUEST_PORTAL";
            default -> "WALK_IN";
        };
    }

    private static String formatSourceLabel(String source) {
        return switch (source) {
            case "PHONE" -> "Phone";
            case "EMAIL" -> "Email";
            case "GUEST_PORTAL" -> "Guest Portal";
            default -> "Walk-in";
        };
    }

    private static String nowLabel() {
        return LocalTime.now().format(TIME_FMT);
    }

    private static String cleanRequired(String val, String message, int maxLen) {
        String cleaned = val != null ? val.trim() : "";
        if (cleaned.isEmpty()) {
            throw new IllegalArgumentException(message);
        }
        return cleaned.length() > maxLen ? cleaned.substring(0, maxLen) : cleaned;
    }

    private static String cleanOptional(String val) {
        return cleanOptional(val, 255);
    }

    private static BigDecimal parseFolioBalance(String raw) {
        if (raw == null || raw.isBlank()) {
            return BigDecimal.ZERO;
        }
        String cleaned = raw.replaceAll("[^0-9.]", "");
        if (cleaned.isBlank()) {
            return BigDecimal.ZERO;
        }
        try {
            return new BigDecimal(cleaned).setScale(2, RoundingMode.HALF_UP);
        } catch (NumberFormatException ex) {
            return BigDecimal.ZERO;
        }
    }

    private static String formatInr(BigDecimal amount) {
        NumberFormat fmt = NumberFormat.getNumberInstance(new Locale("en", "IN"));
        fmt.setMinimumFractionDigits(2);
        fmt.setMaximumFractionDigits(2);
        return "₹" + fmt.format(amount);
    }

    private static String cleanOptional(String val, int maxLen) {
        if (val == null) {
            return null;
        }
        String cleaned = val.trim();
        if (cleaned.isEmpty()) {
            return null;
        }
        return cleaned.length() > maxLen ? cleaned.substring(0, maxLen) : cleaned;
    }
}
