package com.hotel.backend.service;

import com.hotel.backend.dto.GuestSessionResponse;
import com.hotel.backend.dto.RoomServiceDtos.Action;
import com.hotel.backend.dto.RoomServiceDtos.ActionRequest;
import com.hotel.backend.dto.RoomServiceDtos.CreateRequest;
import com.hotel.backend.dto.RoomServiceDtos.Event;
import com.hotel.backend.dto.RoomServiceDtos.RequestView;
import com.hotel.backend.exception.ResourceNotFoundException;
import com.hotel.backend.model.Department;
import com.hotel.backend.model.Room;
import com.hotel.backend.model.RoomServiceRequest;
import com.hotel.backend.model.RoomServiceRequest.Status;
import com.hotel.backend.model.Role;
import com.hotel.backend.repository.DepartmentRepository;
import com.hotel.backend.repository.RoomRepository;
import com.hotel.backend.repository.RoomServiceRequestRepository;
import com.hotel.backend.security.AuthenticatedUserPrincipal;
import jakarta.persistence.EntityManager;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.UUID;

@Service
public class RoomServiceWorkflow {
    private final RoomServiceRequestRepository requests;
    private final DepartmentRepository departments;
    private final GuestAuthService guestAuth;
    private final RoomRepository rooms;
    private final EntityManager entityManager;
    private final RoomServiceCatalog catalog;

    public RoomServiceWorkflow(RoomServiceRequestRepository requests, DepartmentRepository departments,
                               GuestAuthService guestAuth, RoomRepository rooms, EntityManager entityManager, RoomServiceCatalog catalog) {
        this.requests = requests;
        this.departments = departments;
        this.guestAuth = guestAuth;
        this.rooms = rooms;
        this.entityManager = entityManager;
        this.catalog = catalog;
    }

    @Transactional
    public RequestView submit(String token, CreateRequest input) {
        GuestSessionResponse guest = guestAuth.verifyGuestSession(token);
        Room room = rooms.findOneByHotelIdAndRoomNumber(guest.getHotelId(), guest.getRoomNumber())
                .orElseThrow(() -> new BadCredentialsException("The room stay has ended."));
        entityManager.refresh(room);
        guestAuth.verifyGuestSession(token);
        RoomServiceRequest existing = requests.findById(input.requestId()).orElse(null);
        if (existing != null) {
            requireGuestStay(existing, guest);
            return view(existing, null);
        }
        Department department = departments.findByHotelIdAndNameIgnoreCase(guest.getHotelId(), "Housekeeping")
                .filter(Department::isActive)
                .orElseThrow(() -> new IllegalStateException("Room service is unavailable. Please contact Front Desk."));
        if (room.getRoomServiceStayId() == null) room.setRoomServiceStayId(UUID.randomUUID());
        var day = RoomServiceCatalog.businessDay(Instant.now());
        var quote = catalog.quoteForSubmission(guest.getHotelId(), room.getRoomServiceStayId(), input.serviceId(), day);
        if (quote.nextPriceMinor() != input.expectedPriceMinor()) {
            throw new IllegalStateException("The price or free allowance changed. Review the updated price before ordering.");
        }
        var item = quote.item().settings();
        String description = item.description() + (item.specs().isBlank() ? "" : "\n\n" + item.specs());
        if (input.note() != null && !input.note().isBlank()) description += "\n\nGuest instructions: " + input.note().strip();
        RoomServiceRequest request = new RoomServiceRequest(input.requestId(), guest.getHotelId(), department.getId(),
                room.getRoomNumber(), room.getBookingRef(), item.name(), description, input.requestedFor().strip());
        request.recordBilling(input.serviceId(), room.getRoomServiceStayId(), day, quote.nextPriceMinor());
        return view(requests.saveAndFlush(request), null);
    }

    @Transactional(readOnly = true)
    public List<RequestView> guestRequests(String token) {
        GuestSessionResponse guest = guestAuth.verifyGuestSession(token);
        return requests.findByHotelIdAndRoomNumberAndStayRefOrderByCreatedAtDesc(
                        guest.getHotelId(), guest.getRoomNumber(), guest.getBookingRef()).stream()
                .map(request -> view(request, null))
                .toList();
    }

    @Transactional
    public RequestView guestAction(String token, UUID id, ActionRequest input) {
        GuestSessionResponse guest = guestAuth.verifyGuestSession(token);
        RoomServiceRequest request = findForUpdate(id, guest.getHotelId());
        requireGuestStay(request, guest);
        requireAction(request, null, input);
        request.transition(Status.CANCELLED, "Guest", null);
        return view(requests.saveAndFlush(request), null);
    }

    @Transactional(readOnly = true)
    public List<RequestView> staffRequests(String slug, AuthenticatedUserPrincipal staff) {
        requireStaff(slug, staff);
        List<RoomServiceRequest> visible = switch (staff.getRole()) {
            case FULFILLER, SUPERVISOR -> requests.findByHotelIdAndDepartmentIdOrderByCreatedAtDesc(
                    staff.getHotelId(), staff.getDepartmentId());
            default -> requests.findByHotelIdOrderByCreatedAtDesc(staff.getHotelId());
        };
        return visible.stream()
                .map(request -> view(request, staff))
                .toList();
    }

    @Transactional
    public RequestView staffAction(String slug, AuthenticatedUserPrincipal staff, UUID id, ActionRequest input) {
        requireStaff(slug, staff);
        RoomServiceRequest request = findForUpdate(id, staff.getHotelId());
        if (!staffCanSee(request, staff)) {
            throw new ResourceNotFoundException("Room service request not found.");
        }
        requireAction(request, staff, input);
        String actor = staff.getFullName();
        String note = input.note() == null ? null : input.note().strip();
        if (List.of(Action.ESCALATE, Action.REQUEUE, Action.RESOLVE).contains(input.action())
                && (note == null || note.isEmpty())) {
            throw new IllegalArgumentException("A reason is required for this action.");
        }
        switch (input.action()) {
            case CLAIM -> request.assign(staff.getUserId(), actor);
            case START -> request.transition(Status.IN_PROGRESS, actor, null);
            case COMPLETE -> request.transition(Status.COMPLETED, actor, null);
            case ESCALATE -> request.transition(Status.ESCALATED, actor, note);
            case ACKNOWLEDGE -> request.transition(Status.UNDER_REVIEW, actor, null);
            case REQUEUE -> request.requeue(actor, note);
            case RESOLVE -> request.transition(Status.COMPLETED, actor, note);
            case CANCEL -> throw new AccessDeniedException("Only the requesting guest can cancel queued work.");
        }
        return view(requests.saveAndFlush(request), staff);
    }

    private RoomServiceRequest findForUpdate(UUID id, Long hotelId) {
        return requests.findByIdAndHotelId(id, hotelId)
                .orElseThrow(() -> new ResourceNotFoundException("Room service request not found."));
    }

    private static void requireGuestStay(RoomServiceRequest request, GuestSessionResponse guest) {
        if (!Objects.equals(request.getHotelId(), guest.getHotelId())
                || !Objects.equals(request.getRoomNumber(), guest.getRoomNumber())
                || !Objects.equals(request.getStayRef(), guest.getBookingRef())) {
            throw new ResourceNotFoundException("Room service request not found.");
        }
    }

    private static void requireStaff(String slug, AuthenticatedUserPrincipal staff) {
        if (staff == null || !staff.isActive() || staff.isMustChangePassword()
                || staff.getHotelId() == null || !slug.equalsIgnoreCase(staff.getHotelSlug())
                || !List.of(Role.FULFILLER, Role.SUPERVISOR, Role.FRONT_DESK, Role.GENERAL_MANAGER).contains(staff.getRole())) {
            throw new AccessDeniedException("Room service access is restricted to active hotel staff.");
        }
    }

    private static boolean staffCanSee(RoomServiceRequest request, AuthenticatedUserPrincipal staff) {
        return switch (staff.getRole()) {
            case GENERAL_MANAGER, FRONT_DESK -> true;
            case SUPERVISOR, FULFILLER -> Objects.equals(request.getDepartmentId(), staff.getDepartmentId());
            default -> false;
        };
    }

    private static void requireAction(RoomServiceRequest request, AuthenticatedUserPrincipal staff, ActionRequest input) {
        if (request.getVersion() != input.version()) {
            throw new IllegalStateException("This request changed. Review its latest status before trying again.");
        }
        if (!availableActions(request, staff).contains(input.action())) {
            throw new AccessDeniedException("This action is unavailable for this request and role.");
        }
    }

    private static List<Action> availableActions(RoomServiceRequest request, AuthenticatedUserPrincipal staff) {
        Status status = request.getStatus();
        if (staff == null) {
            return status == Status.QUEUED ? List.of(Action.CANCEL) : List.of();
        }
        if (staff.getRole() == Role.SUPERVISOR) {
            return switch (status) {
                case ESCALATED -> List.of(Action.ACKNOWLEDGE);
                case UNDER_REVIEW -> List.of(Action.REQUEUE, Action.RESOLVE);
                default -> List.of();
            };
        }
        if (staff.getRole() != Role.FULFILLER) {
            return List.of();
        }
        if (status == Status.QUEUED) {
            return List.of(Action.CLAIM);
        }
        if (!Objects.equals(staff.getUserId(), request.getAssigneeId())) {
            return List.of();
        }
        return switch (status) {
            case ASSIGNED -> List.of(Action.START, Action.ESCALATE);
            case IN_PROGRESS -> List.of(Action.COMPLETE, Action.ESCALATE);
            default -> List.of();
        };
    }

    private static RequestView view(RoomServiceRequest request, AuthenticatedUserPrincipal staff) {
        boolean guest = staff == null;
        String reference = "RS-" + request.getId().toString().substring(0, 12).toUpperCase(Locale.ROOT);
        return new RequestView(request.getId(), reference, request.getRoomNumber(), request.getTitle(),
                request.getDescription(), request.getRequestedFor(), request.getStatus(),
                guest ? null : request.getAssigneeName(), request.getCreatedAt(), request.getVersion(),
                request.getEvents().stream()
                        .map(event -> new Event(event.getStatus(), event.getAt(), guest ? null : event.getActor(),
                                guest ? null : event.getNote()))
                        .toList(),
                availableActions(request, staff), request.getChargeMinor());
    }
}
