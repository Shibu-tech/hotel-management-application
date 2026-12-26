package com.hotel.backend.service;

import com.hotel.backend.dto.GuestSessionResponse;
import com.hotel.backend.dto.RoomServiceDtos.Action;
import com.hotel.backend.dto.RoomServiceDtos.ActionRequest;
import com.hotel.backend.dto.RoomServiceDtos.CreateRequest;
import com.hotel.backend.dto.RoomServiceDtos.CreateSpaBookingRequest;
import com.hotel.backend.dto.RoomServiceDtos.Event;
import com.hotel.backend.dto.RoomServiceDtos.RequestView;
import com.hotel.backend.dto.RoomServiceDtos.SpaSlotAvailabilityResponse;
import com.hotel.backend.dto.RoomServiceDtos.SpaSlotStatus;
import com.hotel.backend.exception.ResourceNotFoundException;
import com.hotel.backend.model.Department;
import com.hotel.backend.model.Hotel;
import com.hotel.backend.model.Room;
import com.hotel.backend.model.RoomServiceRequest;
import com.hotel.backend.model.RoomServiceRequest.Status;
import com.hotel.backend.model.Role;
import com.hotel.backend.model.User;
import com.hotel.backend.repository.DepartmentRepository;
import com.hotel.backend.repository.HotelRepository;
import com.hotel.backend.repository.RoomRepository;
import com.hotel.backend.repository.RoomServiceRequestRepository;
import com.hotel.backend.repository.UserRepository;
import com.hotel.backend.repository.VipGuestRepository;
import com.hotel.backend.security.AuthenticatedUserPrincipal;
import jakarta.persistence.EntityManager;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

@Service
public class RoomServiceWorkflow {
    private static final int SPA_OPEN_MINS = 8 * 60 + 30;
    private static final int SPA_CLOSE_MINS = 21 * 60;
    private static final int SPA_BUFFER_MINS = 20;
    private static final Pattern CLOCK_12H_PATTERN =
            Pattern.compile("(\\d{1,2}):(\\d{2})\\s*(AM|PM)", Pattern.CASE_INSENSITIVE);
    private static final Pattern CLOCK_24H_PATTERN =
            Pattern.compile("\\b(\\d{1,2}):(\\d{2})\\b");
    private final RoomServiceRequestRepository requests;
    private final DepartmentRepository departments;
    private final GuestAuthService guestAuth;
    private final HotelRepository hotels;
    private final RoomRepository rooms;
    private final UserRepository users;
    private final FrontDeskNotificationService notificationService;
    private final FrontDeskRealtimeService realtimeService;
    private final EntityManager entityManager;
    private final GuestReminderService reminders;
    private final RoomServiceCatalog catalog;
    private final HotelSpaService hotelSpaService;
    private final VipGuestRepository vipGuestRepository;
    private PushNotificationService pushNotificationService;
    private TaskEscalationService taskEscalationService;

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    public void setPushNotificationService(PushNotificationService pushNotificationService) {
        this.pushNotificationService = pushNotificationService;
    }

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    public void setTaskEscalationService(TaskEscalationService taskEscalationService) {
        this.taskEscalationService = taskEscalationService;
    }

    public RoomServiceWorkflow(RoomServiceRequestRepository requests, DepartmentRepository departments,
                               GuestAuthService guestAuth, HotelRepository hotels, RoomRepository rooms,
                               UserRepository users, FrontDeskNotificationService notificationService,
                               FrontDeskRealtimeService realtimeService, EntityManager entityManager,
                               RoomServiceCatalog catalog, HotelSpaService hotelSpaService,
                               VipGuestRepository vipGuestRepository, GuestReminderService reminders) {
        this.reminders = reminders;
        this.requests = requests;
        this.departments = departments;
        this.guestAuth = guestAuth;
        this.hotels = hotels;
        this.rooms = rooms;
        this.users = users;
        this.notificationService = notificationService;
        this.realtimeService = realtimeService;
        this.entityManager = entityManager;
        this.catalog = catalog;
        this.hotelSpaService = hotelSpaService;
        this.vipGuestRepository = vipGuestRepository;
    }

    private Room lockRoom(GuestSessionResponse guest, String token) {
        Room room = rooms.findOneByHotelIdAndRoomNumber(guest.getHotelId(), guest.getRoomNumber())
                .orElseThrow(() -> new BadCredentialsException("The room stay has ended."));
        entityManager.refresh(room);
        guestAuth.verifyGuestSession(token);
        return room;
    }

    @Transactional
    public RequestView submit(String token, CreateRequest input) {
        GuestSessionResponse guest = guestAuth.verifyGuestSession(token);
        Room room = lockRoom(guest, token);
        RoomServiceRequest existing = requests.findById(input.requestId()).orElse(null);
        if (existing != null) {
            requireGuestStay(existing, guest);
            return view(existing, null);
        }
        String requestedFor = input.requestedFor().strip();
        Instant checkout = reminders.parseCheckoutAt(room);
        Instant now = Instant.now();
        if (checkout == null || !checkout.isAfter(now)) {
            throw new IllegalArgumentException("Please confirm your active checkout time with Front Desk.");
        }
        if (!requestedFor.equals("As soon as possible")) {
            Instant scheduled;
            try {
                scheduled = java.time.OffsetDateTime.parse(requestedFor).toInstant();
            } catch (java.time.format.DateTimeParseException e) {
                throw new IllegalArgumentException("Choose a valid date and time with a time zone.");
            }
            if (scheduled.isBefore(now)) throw new IllegalArgumentException("Choose a time in the future.");
            if (scheduled.isAfter(checkout)) throw new IllegalArgumentException("Choose a time no later than checkout.");
            requestedFor = scheduled.atZone(java.time.ZoneId.of("Asia/Kolkata"))
                    .format(java.time.format.DateTimeFormatter.ofPattern("uuuu-MM-dd HH:mm:ss 'IST'"));
        }
        if (room.getRoomServiceStayId() == null) room.setRoomServiceStayId(UUID.randomUUID());
        var day = RoomServiceCatalog.businessDay(Instant.now());
        var quote = catalog.quoteForSubmission(guest.getHotelId(), room.getRoomServiceStayId(), input.serviceId(), day);
        if (quote.nextPriceMinor() != input.expectedPriceMinor()) {
            throw new IllegalStateException("The price or free allowance changed. Review the updated price before ordering.");
        }
        var item = quote.item().settings();
        int quantity = input.quantity() == null ? 1 : input.quantity();
        if (quantity != 1 && !Boolean.TRUE.equals(item.quantifiable())) {
            throw new IllegalArgumentException("This service can only be requested one at a time.");
        }
        boolean cleaning = quote.category().kind() == RoomServiceCatalog.Kind.CLEANING;
        Department department = departments.findByHotelIdAndActiveTrueOrderByNameAsc(guest.getHotelId()).stream()
                .filter(d -> !cleaning && "Room Service".equalsIgnoreCase(d.getName()))
                .findFirst().orElseGet(() -> resolveDepartment(guest.getHotelId(), "Housekeeping"));
        String description = (cleaning ? "Cleaning Services:\n" : "") + item.description();
        if (input.note() != null && !input.note().isBlank()) description += "\n\nGuest instructions: " + input.note().strip();
        RoomServiceRequest request = new RoomServiceRequest(input.requestId(), guest.getHotelId(), department.getId(),
                room.getRoomNumber(), room.getBookingRef(), item.name(), description, requestedFor);
        request.setServiceGuestName(room.getGuestName());
        request.setQuantity(quantity);
        request.recordBilling(input.serviceId(), room.getRoomServiceStayId(), day, quote.nextPriceMinor());
        RoomServiceCatalog.adjustBalance(room, request.getChargeMinor());
        RoomServiceRequest saved = requests.saveAndFlush(request);

        if (isGuestCleaningRequest(saved) && room.isOccupied()) {
            // Set guest_request cleaning flag independently without overwriting Maintenance, DND, or Booked occupancy.
            room.setCleaningCategory("guest_request");
            String curReadiness = room.getReadiness() != null ? room.getReadiness().toLowerCase(Locale.ROOT) : "ready";
            if (!"inspection_pending".equals(curReadiness)
                    && !"inspection_failed".equals(curReadiness)
                    && !"out_of_order".equals(curReadiness)) {
                room.setReadiness("cleaning");
            }
            // Preserve Booked/Occupied base badge status.
            room.setBadgeStatus("OCCUPIED");
            rooms.save(room);

            Hotel hotel = hotels.findById(guest.getHotelId()).orElse(null);
            if (hotel != null) {
                notificationService.createNotification(
                        hotel,
                        null,
                        "GUEST_CLEANING",
                        "Cleaning Requested · Room " + room.getRoomNumber(),
                        saved.getTitle(),
                        room.getRoomNumber(),
                        room.getGuestName(),
                        "rooms"
                );
            }
            realtimeService.publishHotelEventAfterCommit(guest.getHotelId(), "CLEANING_REQUESTED", null);
        }
        if (saved.getChargeMinor() != 0 || (isGuestCleaningRequest(saved) && room.isOccupied())) {
            realtimeService.publishHotelEventAfterCommit(guest.getHotelId(), "ROOM_UPDATED", null);
        }
        realtimeService.publishHotelEventAfterCommit(guest.getHotelId(), "ROOM_SERVICE_UPDATED", null);
        return view(saved, null);
    }

    @Transactional
    public RequestView submitSpaBooking(String token, CreateSpaBookingRequest input) {
        GuestSessionResponse guest = guestAuth.verifyGuestSession(token);
        Room room = lockRoom(guest, token);
        RoomServiceRequest existing = requests.findById(input.requestId()).orElse(null);
        if (existing != null) {
            requireGuestStay(existing, guest);
            return view(existing, null);
        }

        Hotel hotel = hotels.findById(guest.getHotelId())
                .orElseThrow(() -> new ResourceNotFoundException("Hotel not found."));
        Department spaDepartment = resolveOrCreateSpaDepartment(hotel);
        departments.findByIdForUpdate(spaDepartment.getId());

        String roomType = room.getTypeFull() != null && !room.getTypeFull().isBlank()
                ? room.getTypeFull()
                : room.getTypeTag();
        HotelSpaService.SpaBookingQuote quote = hotelSpaService.resolveGuestSpaQuote(
                guest.getHotelId(),
                roomType,
                input.spaServiceId(),
                input.sessionType(),
                input.peopleCount());

        if (room.getRoomServiceStayId() == null) {
            room.setRoomServiceStayId(UUID.randomUUID());
            rooms.save(room);
        }
        var day = RoomServiceCatalog.businessDay(Instant.now());
        int chargeMinor = quote.totalAmountInr().multiply(BigDecimal.valueOf(100))
                .setScale(0, RoundingMode.HALF_UP).intValueExact();

        String sessionLabel = quote.peopleCount() == 1
                ? "1 Person"
                : quote.peopleCount() + " People";
        String title = "Spa · " + quote.serviceName() + " (" + sessionLabel + ")";
        if (title.length() > 240) {
            title = title.substring(0, 240);
        }

        int femaleCount = input.femaleTherapists() != null ? Math.max(0, input.femaleTherapists()) : 0;
        int maleCount = input.maleTherapists() != null ? Math.max(0, input.maleTherapists()) : 0;
        String rawPref = input.therapistPreference() == null
                ? "none"
                : input.therapistPreference().trim().toLowerCase(Locale.ROOT);

        String normTherapistPref;
        String therapistLabel;
        int neededFemale;
        int neededMale;
        if (femaleCount + maleCount > 0) {
            neededFemale = femaleCount;
            neededMale = maleCount;
            if (femaleCount > 0 && maleCount > 0) {
                normTherapistPref = "mixed";
                therapistLabel = femaleCount + " Female, " + maleCount + " Male "
                        + (femaleCount + maleCount == 1 ? "Therapist" : "Therapists");
            } else if (femaleCount > 0) {
                normTherapistPref = "female";
                therapistLabel = femaleCount == 1 ? "Female Therapist" : femaleCount + " Female Therapists";
            } else {
                normTherapistPref = "male";
                therapistLabel = maleCount == 1 ? "Male Therapist" : maleCount + " Male Therapists";
            }
        } else {
            normTherapistPref = rawPref;
            if ("female".equals(rawPref)) {
                neededFemale = quote.peopleCount();
                neededMale = 0;
                therapistLabel = "Female Therapist";
            } else if ("male".equals(rawPref)) {
                neededFemale = 0;
                neededMale = quote.peopleCount();
                therapistLabel = "Male Therapist";
            } else if ("mixed".equals(rawPref)) {
                neededFemale = 0;
                neededMale = 0;
                therapistLabel = "Mixed Therapists";
            } else {
                neededFemale = 0;
                neededMale = 0;
                therapistLabel = "No Preference";
            }
        }

        ZoneId zone = ZoneId.systemDefault();
        LocalDate today = LocalDate.now(zone);
        LocalTime nowTime = LocalTime.now(zone);
        int nowMins = nowTime.getHour() * 60 + nowTime.getMinute();

        String rawDateInput = input.appointmentDate() != null && !input.appointmentDate().isBlank()
                ? input.appointmentDate()
                : extractDateHintFromRequestedFor(input.requestedFor());
        LocalDate resolvedAppointmentDate = resolveAppointmentDate(rawDateInput, today).date();

        Integer slotStart = input.slotStartMins();
        Integer slotEnd = input.slotEndMins();
        Set<Long> busyAssigneeIds = Set.of();

        if (slotStart != null && slotEnd != null) {
            if (slotStart < 0 || slotEnd <= slotStart || slotEnd > 1440) {
                throw new IllegalArgumentException("Invalid spa booking time slot window.");
            }
            if (resolvedAppointmentDate.isBefore(today)
                    || (resolvedAppointmentDate.equals(today) && slotStart <= nowMins)) {
                throw new IllegalStateException(
                        "This time slot has already passed. Please choose an upcoming time slot.");
            }

            SlotCapacitySnapshot snapshot = computeSlotCapacity(
                    guest.getHotelId(),
                    spaDepartment.getId(),
                    resolvedAppointmentDate,
                    slotStart,
                    slotEnd,
                    today);
            busyAssigneeIds = snapshot.busyAssigneeIds();

            boolean hasEnoughFemale = snapshot.availableFemale() >= neededFemale;
            boolean hasEnoughMale = snapshot.availableMale() >= neededMale;
            boolean hasEnoughGeneric = neededFemale + neededMale > 0
                    || snapshot.availableTotal() >= Math.max(1, quote.peopleCount());

            if (!hasEnoughFemale || !hasEnoughMale || !hasEnoughGeneric) {
                throw new IllegalStateException(
                        "Selected time slot is unavailable because requested therapists are off-duty or already booked during this slot. Please select another slot.");
            }
        }

        String billingSummary = "Billed to Room " + room.getRoomNumber()
                + " folio upon completion (₹" + quote.totalAmountInr().stripTrailingZeros().toPlainString() + ")";

        StringBuilder desc = new StringBuilder();
        desc.append("Treatment: ").append(quote.serviceName()).append(" (").append(sessionLabel).append(")\n");
        desc.append("Guests: ").append(quote.peopleCount()).append(quote.peopleCount() == 1 ? " person\n" : " people\n");
        desc.append("Duration: ").append(quote.duration()).append("\n");
        desc.append("Appointment Time: ").append(input.requestedFor().strip()).append("\n");
        desc.append("Therapist Preference: ").append(therapistLabel).append("\n");
        desc.append("Billing: ").append(billingSummary);
        if (input.note() != null && !input.note().isBlank()) {
            desc.append("\n\nGuest Notes: ").append(input.note().strip());
        }

        RoomServiceRequest request = new RoomServiceRequest(
                input.requestId(),
                guest.getHotelId(),
                spaDepartment.getId(),
                room.getRoomNumber(),
                room.getBookingRef(),
                title,
                desc.toString(),
                input.requestedFor().strip());
        request.recordDeferredBilling(room.getRoomServiceStayId(), day, chargeMinor);
        if (slotStart != null && slotEnd != null) {
            request.recordSpaSchedule(resolvedAppointmentDate, slotStart, slotEnd, neededFemale, neededMale);
        } else if (neededFemale + neededMale > 0) {
            int[] parsedWindow = parseTimeWindow(input.requestedFor(), 60);
            request.recordSpaSchedule(
                    resolvedAppointmentDate,
                    parsedWindow != null ? parsedWindow[0] : null,
                    parsedWindow != null ? parsedWindow[1] : null,
                    neededFemale,
                    neededMale);
        }

        User assignedTherapist = resolveEligibleSpaFulfiller(
                guest.getHotelId(),
                spaDepartment.getId(),
                normTherapistPref,
                busyAssigneeIds);
        if (assignedTherapist != null) {
            String routingNote = switch (normTherapistPref) {
                case "male" -> "Directed to active On-Duty Male Spa Task Fulfiller: " + assignedTherapist.getFullName();
                case "female" -> "Directed to active On-Duty Female Spa Task Fulfiller: " + assignedTherapist.getFullName();
                case "mixed" -> "Directed to active On-Duty Spa Task Fulfiller (" + therapistLabel + "): " + assignedTherapist.getFullName();
                default -> "Directed to active On-Duty Spa Task Fulfiller: " + assignedTherapist.getFullName();
            };
            request.assign(
                    assignedTherapist.getId(),
                    assignedTherapist.getFullName(),
                    "Spa Auto-Dispatch",
                    routingNote);
        }

        RoomServiceRequest saved = requests.saveAndFlush(request);
        if (assignedTherapist != null && pushNotificationService != null) {
            pushNotificationService.notifyUser(
                    assignedTherapist.getId(),
                    "New Spa Booking · Room " + saved.getRoomNumber(),
                    saved.getTitle(),
                    Map.of(
                            "type", "room_service_task",
                            "roomNumber", saved.getRoomNumber(),
                            "taskId", String.valueOf(saved.getId())));
        }

        realtimeService.publishHotelEvent(guest.getHotelId(), "ROOM_SERVICE_UPDATED", null);
        return view(saved, null);
    }

    @Transactional(readOnly = true)
    public SpaSlotAvailabilityResponse getGuestSpaSlotAvailability(
            String token,
            String rawDate,
            int durationMins,
            int femaleRequested,
            int maleRequested) {
        GuestSessionResponse guest = guestAuth.verifyGuestSession(token);
        return buildSpaSlotAvailability(
                guest.getHotelId(), rawDate, durationMins, femaleRequested, maleRequested);
    }

    @Transactional(readOnly = true)
    public SpaSlotAvailabilityResponse getPublicSpaSlotAvailability(
            String slug,
            String rawDate,
            int durationMins,
            int femaleRequested,
            int maleRequested) {
        String cleanSlug = slug == null ? "" : slug.trim();
        Hotel hotel = hotels.findBySlug(cleanSlug.toLowerCase(Locale.ROOT))
                .or(() -> hotels.findBySlug(cleanSlug))
                .orElseThrow(() -> new ResourceNotFoundException("Hotel not found with slug: " + slug));
        return buildSpaSlotAvailability(
                hotel.getId(), rawDate, durationMins, femaleRequested, maleRequested);
    }

    private SpaSlotAvailabilityResponse buildSpaSlotAvailability(
            Long hotelId,
            String rawDate,
            int rawDurationMins,
            int rawFemaleRequested,
            int rawMaleRequested) {
        ZoneId zone = ZoneId.systemDefault();
        LocalDate today = LocalDate.now(zone);
        LocalTime nowTime = LocalTime.now(zone);
        int nowMins = nowTime.getHour() * 60 + nowTime.getMinute();

        ResolvedDateTarget dateTarget = resolveAppointmentDate(rawDate, today);
        int safeDuration = Math.max(15, Math.min(360, rawDurationMins > 0 ? rawDurationMins : 60));
        int reqFemale = Math.max(0, Math.min(20, rawFemaleRequested));
        int reqMale = Math.max(0, Math.min(20, rawMaleRequested));

        Department spaDept = findSpaDepartmentReadOnly(hotelId);
        List<User> spaStaff = spaDept != null
                ? users.findByHotelIdWithDepartment(hotelId).stream()
                        .filter(u -> u.getRole() == Role.FULFILLER)
                        .filter(User::isActive)
                        .filter(User::isOnDuty)
                        .filter(u -> u.getDepartment() != null && Objects.equals(u.getDepartment().getId(), spaDept.getId()))
                        .toList()
                : List.of();

        int activeFemaleCount = (int) spaStaff.stream()
                .filter(u -> u.getGender() != null && "FEMALE".equalsIgnoreCase(u.getGender().trim()))
                .count();
        int activeMaleCount = (int) spaStaff.stream()
                .filter(u -> u.getGender() != null && "MALE".equalsIgnoreCase(u.getGender().trim()))
                .count();
        int activeOtherCount = Math.max(0, spaStaff.size() - activeFemaleCount - activeMaleCount);

        Map<Long, String> userGenderById = new HashMap<>();
        for (User u : users.findByHotelIdWithDepartment(hotelId)) {
            if (u.getGender() != null) {
                userGenderById.put(u.getId(), u.getGender().trim().toUpperCase(Locale.ROOT));
            }
        }

        List<BookedSpaWindow> activeWindows = collectActiveSpaWindowsForDate(
                hotelId,
                spaDept != null ? spaDept.getId() : null,
                dateTarget.date(),
                today,
                userGenderById);

        int step = safeDuration + SPA_BUFFER_MINS;
        List<SpaSlotStatus> slots = new ArrayList<>();
        for (int start = SPA_OPEN_MINS; start + safeDuration <= SPA_CLOSE_MINS; start += step) {
            int end = start + safeDuration;
            boolean isPast = dateTarget.date().equals(today) && start <= nowMins;

            int busyFemale = 0;
            int busyMale = 0;
            int busyUntyped = 0;
            for (BookedSpaWindow w : activeWindows) {
                if (w.overlapsWithBuffer(start, end)) {
                    busyFemale += w.femaleCount();
                    busyMale += w.maleCount();
                    busyUntyped += w.untypedCount();
                }
            }

            int availFemale = Math.max(0, activeFemaleCount - busyFemale);
            int availMale = Math.max(0, activeMaleCount - busyMale);
            int totalFree = Math.max(0, spaStaff.size() - busyFemale - busyMale - busyUntyped);

            boolean hasFemale = reqFemale <= availFemale;
            boolean hasMale = reqMale <= availMale;
            boolean hasGeneric = (reqFemale + reqMale > 0) || totalFree >= 1;
            boolean available = !isPast && hasFemale && hasMale && hasGeneric;

            String reason = null;
            if (isPast) {
                reason = "Past";
            } else if (!hasFemale && !hasMale) {
                if (activeFemaleCount < reqFemale && activeMaleCount < reqMale) {
                    reason = "Staff off-duty";
                } else {
                    reason = "Therapists busy";
                }
            } else if (!hasFemale) {
                reason = activeFemaleCount < reqFemale ? "Female off-duty" : "Female busy";
            } else if (!hasMale) {
                reason = activeMaleCount < reqMale ? "Male off-duty" : "Male busy";
            } else if (!hasGeneric) {
                reason = (activeFemaleCount + activeMaleCount + activeOtherCount) == 0
                        ? "Staff off-duty"
                        : "Therapists busy";
            }

            String startLabel = formatMinutes12h(start);
            String endLabel = formatMinutes12h(end);
            slots.add(new SpaSlotStatus(
                    startLabel + " – " + endLabel,
                    startLabel,
                    endLabel,
                    start,
                    end,
                    availFemale,
                    availMale,
                    available,
                    isPast,
                    reason));
        }

        return new SpaSlotAvailabilityResponse(
                dateTarget.dateKey(),
                dateTarget.date().toString(),
                safeDuration,
                activeFemaleCount,
                activeMaleCount,
                slots);
    }

    private record ResolvedDateTarget(String dateKey, LocalDate date) {}

    private record BookedSpaWindow(
            int startMins,
            int endMins,
            int femaleCount,
            int maleCount,
            int untypedCount,
            Long assigneeId) {
        boolean overlapsWithBuffer(int candStart, int candEnd) {
            return startMins < (candEnd + SPA_BUFFER_MINS) && candStart < (endMins + SPA_BUFFER_MINS);
        }
    }

    private record SlotCapacitySnapshot(
            int availableFemale,
            int availableMale,
            int availableTotal,
            Set<Long> busyAssigneeIds) {}

    private SlotCapacitySnapshot computeSlotCapacity(
            Long hotelId,
            Long spaDeptId,
            LocalDate date,
            int startMins,
            int endMins,
            LocalDate today) {
        List<User> allHotelUsers = users.findByHotelIdWithDepartment(hotelId);
        List<User> spaStaff = allHotelUsers.stream()
                .filter(u -> u.getRole() == Role.FULFILLER)
                .filter(User::isActive)
                .filter(User::isOnDuty)
                .filter(u -> u.getDepartment() != null && Objects.equals(u.getDepartment().getId(), spaDeptId))
                .toList();

        int activeFemale = (int) spaStaff.stream()
                .filter(u -> u.getGender() != null && "FEMALE".equalsIgnoreCase(u.getGender().trim()))
                .count();
        int activeMale = (int) spaStaff.stream()
                .filter(u -> u.getGender() != null && "MALE".equalsIgnoreCase(u.getGender().trim()))
                .count();

        Map<Long, String> genderById = new HashMap<>();
        for (User u : allHotelUsers) {
            if (u.getGender() != null) {
                genderById.put(u.getId(), u.getGender().trim().toUpperCase(Locale.ROOT));
            }
        }

        List<BookedSpaWindow> windows = collectActiveSpaWindowsForDate(hotelId, spaDeptId, date, today, genderById);
        int busyFemale = 0;
        int busyMale = 0;
        int busyUntyped = 0;
        Set<Long> busyAssignees = new HashSet<>();
        for (BookedSpaWindow w : windows) {
            if (w.overlapsWithBuffer(startMins, endMins)) {
                busyFemale += w.femaleCount();
                busyMale += w.maleCount();
                busyUntyped += w.untypedCount();
                if (w.assigneeId() != null) {
                    busyAssignees.add(w.assigneeId());
                }
            }
        }
        return new SlotCapacitySnapshot(
                Math.max(0, activeFemale - busyFemale),
                Math.max(0, activeMale - busyMale),
                Math.max(0, spaStaff.size() - busyFemale - busyMale - busyUntyped),
                busyAssignees);
    }

    private List<BookedSpaWindow> collectActiveSpaWindowsForDate(
            Long hotelId,
            Long spaDeptId,
            LocalDate targetDate,
            LocalDate today,
            Map<Long, String> userGenderById) {
        if (hotelId == null || spaDeptId == null) {
            return List.of();
        }
        ZoneId zone = ZoneId.systemDefault();
        List<RoomServiceRequest> deptRequests =
                requests.findByHotelIdAndDepartmentIdOrderByCreatedAtDesc(hotelId, spaDeptId);

        List<BookedSpaWindow> windows = new ArrayList<>();
        for (RoomServiceRequest req : deptRequests) {
            if (req.getStatus() == Status.COMPLETED || req.getStatus() == Status.CANCELLED) {
                continue;
            }
            LocalDate reqDate = req.getAppointmentDate();
            if (reqDate == null) {
                LocalDate baseDate = req.getCreatedAt() != null
                        ? LocalDate.ofInstant(req.getCreatedAt(), zone)
                        : today;
                reqDate = resolveAppointmentDate(
                        extractDateHintFromRequestedFor(req.getRequestedFor()), baseDate).date();
            }
            if (!Objects.equals(reqDate, targetDate)) {
                continue;
            }

            Integer wStart = req.getSlotStartMins();
            Integer wEnd = req.getSlotEndMins();
            if (wStart == null || wEnd == null) {
                int[] parsed = parseTimeWindow(req.getRequestedFor(), 60);
                if (parsed == null) {
                    continue;
                }
                wStart = parsed[0];
                wEnd = parsed[1];
            }

            int fCount = req.getFemaleTherapistsRequested() != null ? Math.max(0, req.getFemaleTherapistsRequested()) : 0;
            int mCount = req.getMaleTherapistsRequested() != null ? Math.max(0, req.getMaleTherapistsRequested()) : 0;
            int uCount = 0;

            if (fCount == 0 && mCount == 0) {
                String assigneeGender = req.getAssigneeId() != null ? userGenderById.get(req.getAssigneeId()) : null;
                if ("FEMALE".equals(assigneeGender)) {
                    fCount = 1;
                } else if ("MALE".equals(assigneeGender)) {
                    mCount = 1;
                } else {
                    String descLower = req.getDescription() != null
                            ? req.getDescription().toLowerCase(Locale.ROOT)
                            : "";
                    if (descLower.contains("therapist preference: female")) {
                        fCount = 1;
                    } else if (descLower.contains("therapist preference: male")) {
                        mCount = 1;
                    } else {
                        uCount = 1;
                    }
                }
            }

            windows.add(new BookedSpaWindow(wStart, wEnd, fCount, mCount, uCount, req.getAssigneeId()));
        }
        return windows;
    }

    private ResolvedDateTarget resolveAppointmentDate(String rawDate, LocalDate today) {
        String clean = rawDate == null ? "" : rawDate.trim().toLowerCase(Locale.ROOT);
        if (clean.isEmpty() || "today".equals(clean)) {
            return new ResolvedDateTarget("today", today);
        }
        if ("tomorrow".equals(clean)) {
            return new ResolvedDateTarget("tomorrow", today.plusDays(1));
        }
        if ("day_after".equals(clean) || "day after".equals(clean)) {
            return new ResolvedDateTarget("day_after", today.plusDays(2));
        }
        try {
            LocalDate parsed = LocalDate.parse(rawDate.trim());
            if (parsed.equals(today)) {
                return new ResolvedDateTarget("today", parsed);
            }
            if (parsed.equals(today.plusDays(1))) {
                return new ResolvedDateTarget("tomorrow", parsed);
            }
            if (parsed.equals(today.plusDays(2))) {
                return new ResolvedDateTarget("day_after", parsed);
            }
            return new ResolvedDateTarget(parsed.toString(), parsed);
        } catch (Exception ex) {
            return new ResolvedDateTarget("today", today);
        }
    }

    private static String extractDateHintFromRequestedFor(String requestedFor) {
        if (requestedFor == null) {
            return "today";
        }
        String lower = requestedFor.trim().toLowerCase(Locale.ROOT);
        if (lower.startsWith("day after") || lower.startsWith("day_after")) {
            return "day_after";
        }
        if (lower.startsWith("tomorrow")) {
            return "tomorrow";
        }
        return "today";
    }

    private static int[] parseTimeWindow(String requestedFor, int defaultDurationMins) {
        if (requestedFor == null || requestedFor.isBlank()) {
            return null;
        }
        Matcher m12 = CLOCK_12H_PATTERN.matcher(requestedFor);
        List<Integer> found = new ArrayList<>();
        while (m12.find() && found.size() < 2) {
            int h = Integer.parseInt(m12.group(1));
            int m = Integer.parseInt(m12.group(2));
            String ampm = m12.group(3).toUpperCase(Locale.ROOT);
            if ("PM".equals(ampm) && h < 12) h += 12;
            if ("AM".equals(ampm) && h == 12) h = 0;
            found.add(h * 60 + m);
        }
        if (found.isEmpty()) {
            Matcher m24 = CLOCK_24H_PATTERN.matcher(requestedFor);
            while (m24.find() && found.size() < 2) {
                int h = Integer.parseInt(m24.group(1));
                int m = Integer.parseInt(m24.group(2));
                if (h >= 0 && h < 24 && m >= 0 && m < 60) {
                    found.add(h * 60 + m);
                }
            }
        }
        if (found.isEmpty()) {
            return null;
        }
        int start = found.get(0);
        int end = found.size() >= 2 && found.get(1) > start
                ? found.get(1)
                : Math.min(1440, start + Math.max(15, defaultDurationMins));
        return new int[]{start, end};
    }

    private static String formatMinutes12h(int totalMins) {
        int hour24 = (totalMins / 60) % 24;
        int mins = totalMins % 60;
        String period = hour24 >= 12 ? "PM" : "AM";
        int hour12 = hour24 % 12 == 0 ? 12 : hour24 % 12;
        return String.format(Locale.ROOT, "%02d:%02d %s", hour12, mins, period);
    }

    private Department findSpaDepartmentReadOnly(Long hotelId) {
        if (hotelId == null) {
            return null;
        }
        List<Department> activeDepts = departments.findByHotelIdAndActiveTrueOrderByNameAsc(hotelId);
        for (Department dept : activeDepts) {
            String name = dept.getName() == null ? "" : dept.getName().toLowerCase(Locale.ROOT);
            if (name.contains("spa") || name.contains("well")) {
                return dept;
            }
        }
        return departments.findByHotelIdAndNameIgnoreCase(hotelId, "Spa")
                .filter(Department::isActive)
                .orElse(null);
    }

    private User resolveEligibleSpaFulfiller(
            Long hotelId,
            Long spaDepartmentId,
            String therapistPref,
            Set<Long> busyAssigneeIds) {
        if (hotelId == null || spaDepartmentId == null) {
            return null;
        }
        String requiredGender = switch (therapistPref) {
            case "male" -> "MALE";
            case "female" -> "FEMALE";
            default -> null;
        };

        List<User> eligible = users.findByHotelIdWithDepartment(hotelId).stream()
                .filter(u -> u.getRole() == Role.FULFILLER)
                .filter(User::isActive)
                .filter(User::isOnDuty)
                .filter(u -> u.getDepartment() != null && Objects.equals(u.getDepartment().getId(), spaDeptIdFallback(spaDepartmentId)))
                .filter(u -> requiredGender == null
                        || (u.getGender() != null && requiredGender.equalsIgnoreCase(u.getGender().trim())))
                .toList();
        if (eligible.isEmpty()) {
            return null;
        }

        List<User> freeInSlot = busyAssigneeIds == null || busyAssigneeIds.isEmpty()
                ? eligible
                : eligible.stream().filter(u -> !busyAssigneeIds.contains(u.getId())).toList();
        List<User> candidatePool = !freeInSlot.isEmpty() ? freeInSlot : eligible;

        Map<Long, Integer> activeLoads = new HashMap<>();
        List<RoomServiceRequest> deptRequests =
                requests.findByHotelIdAndDepartmentIdOrderByCreatedAtDesc(hotelId, spaDepartmentId);
        for (RoomServiceRequest req : deptRequests) {
            if (req.getAssigneeId() != null
                    && req.getStatus() != Status.COMPLETED
                    && req.getStatus() != Status.CANCELLED) {
                activeLoads.merge(req.getAssigneeId(), 1, Integer::sum);
            }
        }

        return candidatePool.stream()
                .min(Comparator
                        .<User>comparingInt(u -> activeLoads.getOrDefault(u.getId(), 0))
                        .thenComparing(User::getId))
                .orElse(null);
    }

    private static Long spaDeptIdFallback(Long id) {
        return id;
    }

    private Department resolveOrCreateSpaDepartment(Hotel hotel) {
        List<Department> activeDepts = departments.findByHotelIdAndActiveTrueOrderByNameAsc(hotel.getId());
        for (Department dept : activeDepts) {
            String name = dept.getName() == null ? "" : dept.getName().toLowerCase(Locale.ROOT);
            if (name.contains("spa") || name.contains("well")) {
                return dept;
            }
        }
        return departments.findByHotelIdAndNameIgnoreCase(hotel.getId(), "Spa")
                .map(existing -> {
                    if (!existing.isActive()) {
                        existing.setActive(true);
                        return departments.save(existing);
                    }
                    return existing;
                })
                .orElseGet(() -> departments.save(Department.builder()
                        .hotel(hotel)
                        .name("Spa")
                        .active(true)
                        .build()));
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
        Room room = lockRoom(guest, token);
        RoomServiceRequest request = findForUpdate(id, guest.getHotelId());
        requireGuestStay(request, guest);
        requireAction(request, null, input);
        if (request.isFolioPosted()) {
            RoomServiceCatalog.adjustBalance(room, -request.getChargeMinor());
        }
        request.transition(Status.CANCELLED, "Guest", null);
        RoomServiceRequest saved = requests.saveAndFlush(request);
        if (request.getChargeMinor() != 0) {
            realtimeService.publishHotelEventAfterCommit(saved.getHotelId(), "ROOM_UPDATED", null);
        }
        realtimeService.publishHotelEventAfterCommit(saved.getHotelId(), "ROOM_SERVICE_UPDATED", null);
        syncRoomCleaningAfterTerminalChange(saved);
        return view(saved, null);
    }

    @Transactional(readOnly = true)
    public List<RequestView> staffRequests(String slug, AuthenticatedUserPrincipal staff) {
        requireStaff(slug, staff);
        List<RoomServiceRequest> visible = switch (staff.getRole()) {
            case FULFILLER, SUPERVISOR -> requests.findByHotelIdAndDepartmentIdOrderByCreatedAtDesc(
                    staff.getHotelId(), staff.getDepartmentId());
            case GENERAL_MANAGER -> List.of();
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
        if (List.of(Action.ESCALATE, Action.REQUEUE, Action.RESOLVE, Action.RETURN_FOR_REWORK).contains(input.action())
                && (note == null || note.isEmpty())) {
            throw new IllegalArgumentException("A reason is required for this action.");
        }
        Instant actionTime = Instant.now();
        List<String> photos = input.inspectionPhotos() == null ? List.of() : input.inspectionPhotos();
        if (!photos.isEmpty() && input.action() != Action.SUBMIT_INSPECTION) {
            throw new IllegalArgumentException("Photos can only be attached to an inspection submission.");
        }
        photos.forEach(RoomServiceCatalog::validatePhoto);
        switch (input.action()) {
            case CLAIM -> {
                request.assign(staff.getUserId(), actor);
                request.markAcknowledged(actionTime);
            }
            case ASSIGN -> {
                if (input.assigneeId() == null) {
                    throw new IllegalArgumentException("A registered staff member must be selected for assignment.");
                }
                User target = users.findById(input.assigneeId())
                        .filter(User::isActive)
                        .filter(u -> u.getHotel() != null && Objects.equals(u.getHotel().getId(), staff.getHotelId()))
                        .filter(u -> u.getDepartment() != null && Objects.equals(u.getDepartment().getId(), request.getDepartmentId()))
                        .filter(u -> u.getRole() == Role.FULFILLER || u.getRole() == Role.SUPERVISOR)
                        .orElseThrow(() -> new IllegalArgumentException("Selected staff member is not active in this department."));
                // Reassignment/routing never resets createdAt or acknowledgedAt.
                request.assign(target.getId(), target.getFullName(), actor, note);
                if (taskEscalationService != null) {
                    taskEscalationService.clearPendingDecisionAfterAssign(
                            request.getHotelId(), "ROOM_SERVICE", request.getId().toString());
                }
            }
            case START -> {
                request.markAcknowledged(actionTime);
                request.transition(Status.IN_PROGRESS, actor, note);
            }
            case SUBMIT_REVIEW -> {
                request.markAcknowledged(actionTime);
                request.markDelivered(actionTime);
                request.transition(Status.UNDER_REVIEW, actor,
                        (note != null && !note.isEmpty()) ? note : "Completed by " + actor + ". Submitted for supervisor review.");
            }
            case COMPLETE -> {
                request.markAcknowledged(actionTime);
                request.markDelivered(actionTime);
                request.transition(Status.COMPLETED, actor, note);
            }
            case ESCALATE -> {
                request.transition(Status.ESCALATED, actor, note);
                if (taskEscalationService != null) {
                    Hotel hotel = hotels.findById(request.getHotelId()).orElse(null);
                    String deptName = departments.findById(request.getDepartmentId())
                            .map(Department::getName).orElse("Housekeeping");
                    String ref = "RS-" + request.getId().toString().substring(0, 12).toUpperCase(Locale.ROOT);
                    taskEscalationService.recordBlockerInternal(
                            hotel,
                            "ROOM_SERVICE",
                            request.getId().toString(),
                            ref,
                            deptName,
                            request.getRoomNumber(),
                            request.getTitle(),
                            "normal",
                            staff.getUserId(),
                            actor,
                            note,
                            null);
                }
            }
            case ACKNOWLEDGE -> {
                request.markAcknowledged(actionTime);
                request.transition(Status.UNDER_REVIEW, actor, note);
            }
            case SUBMIT_INSPECTION -> {
                request.markAcknowledged(actionTime);
                request.submitInspection(actor, note, photos);
            }
            case RETURN_FOR_REWORK -> request.transition(Status.IN_PROGRESS, actor, note);
            case REQUEUE -> request.requeue(actor, note);
            case RESOLVE -> {
                request.markAcknowledged(actionTime);
                request.markDelivered(actionTime);
                request.transition(Status.COMPLETED, actor, note);
            }
            case CANCEL -> throw new AccessDeniedException("Only the requesting guest can cancel queued work.");
        }
        RoomServiceRequest saved = requests.saveAndFlush(request);
        realtimeService.publishHotelEventAfterCommit(saved.getHotelId(), "ROOM_SERVICE_UPDATED", null);
        if (input.action() == Action.ASSIGN && saved.getAssigneeId() != null && pushNotificationService != null) {
            pushNotificationService.notifyUser(
                    saved.getAssigneeId(),
                    "New Task · Room " + saved.getRoomNumber(),
                    saved.getTitle(),
                    java.util.Map.of(
                            "type", "room_service_task",
                            "roomNumber", saved.getRoomNumber(),
                            "taskId", String.valueOf(saved.getId())));
        }
        if (saved.getStatus() == Status.COMPLETED && saved.getChargeMinor() > 0 && !saved.isFolioPosted()) {
            Room room = rooms.findOneByHotelIdAndRoomNumber(saved.getHotelId(), saved.getRoomNumber()).orElse(null);
            if (room != null && room.isOccupied() && Objects.equals(room.getBookingRef(), saved.getStayRef())) {
                RoomServiceCatalog.adjustBalance(room, saved.getChargeMinor());
                rooms.save(room);

                if (room.getHotel() != null && vipGuestRepository != null) {
                    var vipMatches = vipGuestRepository.findByHotelAndRoomNumberAndStatusIn(
                            room.getHotel(), room.getRoomNumber(), List.of("ACTIVE", "EXPECTED"));
                    if (!vipMatches.isEmpty()) {
                        vipMatches.forEach(vg -> vg.setFolioBalance(room.getFolioBalance()));
                        vipGuestRepository.saveAll(vipMatches);
                    }
                }

                saved.markFolioPosted();
                saved = requests.saveAndFlush(saved);
                realtimeService.publishHotelEvent(saved.getHotelId(), "ROOM_UPDATED", null);
            }
        }
        if (saved.getStatus() == Status.COMPLETED || saved.getStatus() == Status.CANCELLED) {
            syncRoomCleaningAfterTerminalChange(saved);
        }
        return view(saved, staff);
    }

    private static boolean isCheckoutDeepCleanRequest(String title) {
        return title != null && title.toLowerCase(Locale.ROOT).contains("check-out deep cleaning");
    }

    private static boolean isGuestCleaningRequest(RoomServiceRequest request) {
        String title = request.getTitle();
        String description = request.getDescription();
        if (request.getCatalogServiceId() != null) return description.startsWith("Cleaning Services:\n");
        String titleLower = title == null ? "" : title.toLowerCase(Locale.ROOT);
        String descLower = description == null ? "" : description.toLowerCase(Locale.ROOT);
        if (titleLower.contains("check-out deep cleaning")) {
            return false;
        }
        return descLower.contains("cleaning services:")
                || titleLower.contains("cleaning")
                || titleLower.contains("room clean")
                || titleLower.contains("bed making")
                || titleLower.contains("linen change")
                || titleLower.contains("turndown")
                || titleLower.contains("trash collection");
    }

    private void syncRoomCleaningAfterTerminalChange(RoomServiceRequest completedReq) {
        if (completedReq.getCatalogServiceId() == null && isCheckoutDeepCleanRequest(completedReq.getTitle())) {
            if (completedReq.getStatus() != Status.COMPLETED) {
                return;
            }
            Room room = rooms.findOneByHotelIdAndRoomNumber(completedReq.getHotelId(), completedReq.getRoomNumber())
                    .orElse(null);
            if (room != null && !room.isOccupied()) {
                room.setCleaningCategory(null);
                room.setCleanerAssigned(null);
                room.setReadiness("ready");
                room.setBadgeStatus(room.isDnd() ? "DND" : "READY");
                rooms.save(room);
                realtimeService.publishHotelEventAfterCommit(completedReq.getHotelId(), "ROOM_UPDATED", null);
            }
            return;
        }
        if (!isGuestCleaningRequest(completedReq)) {
            return;
        }
        Room room = rooms.findOneByHotelIdAndRoomNumber(completedReq.getHotelId(), completedReq.getRoomNumber())
                .orElse(null);
        if (room == null) {
            return;
        }
        boolean hasGuestCleaningCategory = "guest_request".equalsIgnoreCase(room.getCleaningCategory());
        boolean isInHouseCleaning = room.isOccupied() && ("cleaning".equalsIgnoreCase(room.getReadiness()) || "dirty".equalsIgnoreCase(room.getReadiness()));
        if (!hasGuestCleaningCategory && !isInHouseCleaning) {
            return;
        }
        boolean stillHasOpenCleaning = requests
                .findByHotelIdAndRoomNumberAndStayRefOrderByCreatedAtDesc(
                        completedReq.getHotelId(), completedReq.getRoomNumber(), completedReq.getStayRef())
                .stream()
                .anyMatch(other -> !other.getId().equals(completedReq.getId())
                        && other.getStatus() != Status.COMPLETED
                        && other.getStatus() != Status.CANCELLED
                        && isGuestCleaningRequest(other));
        if (!stillHasOpenCleaning) {
            room.setCleaningCategory(null);
            room.setCleanerAssigned(null);
            String curReadiness = room.getReadiness() != null ? room.getReadiness().toLowerCase(Locale.ROOT) : "ready";
            // Preserve inspection_pending / inspection_failed / out_of_order if another operational workflow set it.
            if ("cleaning".equals(curReadiness) || "dirty".equals(curReadiness)) {
                room.setReadiness("ready");
            }
            if (room.isOccupied()) {
                room.setBadgeStatus("OCCUPIED");
            } else if (!room.isDnd() && ("cleaning".equals(curReadiness) || "dirty".equals(curReadiness))) {
                room.setBadgeStatus("READY");
            }
            rooms.save(room);
            realtimeService.publishHotelEventAfterCommit(completedReq.getHotelId(), "ROOM_UPDATED", null);
        }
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
            case FRONT_DESK -> true;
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
                case QUEUED -> List.of(Action.ASSIGN);
                case ASSIGNED -> List.of(Action.ASSIGN, Action.START, Action.REQUEUE);
                case IN_PROGRESS -> List.of(Action.ASSIGN);
                case AWAITING_INSPECTION -> List.of(Action.COMPLETE, Action.RETURN_FOR_REWORK);
                case ESCALATED -> List.of(Action.ACKNOWLEDGE, Action.ASSIGN, Action.RESOLVE);
                case UNDER_REVIEW -> List.of(Action.REQUEUE, Action.RESOLVE, Action.ASSIGN);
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
            case ASSIGNED -> List.of(Action.START, Action.SUBMIT_INSPECTION, Action.SUBMIT_REVIEW, Action.ESCALATE);
            case IN_PROGRESS -> List.of(Action.SUBMIT_INSPECTION, Action.SUBMIT_REVIEW, Action.ESCALATE);
            default -> List.of();
        };
    }

    private Department resolveDepartment(Long hotelId, String requestedDepartment) {
        String clean = requestedDepartment == null ? "" : requestedDepartment.trim().toLowerCase(Locale.ROOT);
        if (!clean.isEmpty()) {
            List<Department> activeDepts = departments.findByHotelIdAndActiveTrueOrderByNameAsc(hotelId);
            for (Department dept : activeDepts) {
                String name = dept.getName() == null ? "" : dept.getName().toLowerCase(Locale.ROOT);
                if (name.equals(clean)) {
                    return dept;
                }
                if ((clean.contains("maint") || clean.contains("eng")) && (name.contains("maint") || name.contains("eng"))) {
                    return dept;
                }
                if ((clean.contains("food") || clean.contains("bev") || clean.contains("dining"))
                        && (name.contains("food") || name.contains("bev") || name.contains("dining"))) {
                    return dept;
                }
                if ((clean.contains("spa") || clean.contains("well")) && (name.contains("spa") || name.contains("well"))) {
                    return dept;
                }
                if (clean.contains("house") && name.contains("house")) {
                    return dept;
                }
            }
        }
        return departments.findByHotelIdAndNameIgnoreCase(hotelId, "Housekeeping")
                .filter(Department::isActive)
                .orElseThrow(() -> new IllegalStateException("Requested service department is unavailable. Please contact Front Desk."));
    }

    @Transactional(readOnly = true)
    public String inspectionPhoto(String slug, AuthenticatedUserPrincipal staff, UUID id, int eventIndex, int photoIndex) {
        requireStaff(slug, staff);
        if (staff.getRole() != Role.SUPERVISOR) throw new AccessDeniedException("Only department supervisors can view inspection photos.");
        RoomServiceRequest request = requests.findByIdAndHotelIdAndDepartmentId(id, staff.getHotelId(), staff.getDepartmentId())
                .orElseThrow(() -> new ResourceNotFoundException("Inspection photo not found."));
        var events = request.getEvents();
        if (eventIndex >= 0 && eventIndex < events.size()) {
            var photos = events.get(eventIndex).getInspectionPhotos();
            if (photoIndex >= 0 && photoIndex < photos.size()) return photos.get(photoIndex);
        }
        throw new ResourceNotFoundException("Inspection photo not found.");
    }

    private RequestView view(RoomServiceRequest request, AuthenticatedUserPrincipal staff) {
        boolean guest = staff == null;
        String reference = "RS-" + request.getId().toString().substring(0, 12).toUpperCase(Locale.ROOT);
        String deptName = departments.findById(request.getDepartmentId())
                .map(Department::getName)
                .orElse(null);
        return new RequestView(request.getId(), reference, request.getRoomNumber(), request.getTitle(),
                request.getDescription(), request.getRequestedFor(), request.getStatus(),
                request.getAssigneeName(), request.getCreatedAt(), request.getVersion(),
                request.getEvents().stream()
                        .map(event -> new Event(event.getStatus(), event.getAt(), guest ? null : event.getActor(),
                                guest ? null : event.getNote(),
                                !guest && staff.getRole() == Role.SUPERVISOR ? event.getInspectionPhotos().size() : 0))
                        .toList(),
                availableActions(request, staff),
                deptName,
                guest ? null : request.getAssigneeId(), request.getChargeMinor(), guest ? null : request.getServiceGuestName(), request.getQuantity());
    }
}
