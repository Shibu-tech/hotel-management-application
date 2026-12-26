package com.hotel.backend.service;

import com.hotel.backend.dto.GuestSessionResponse;
import com.hotel.backend.dto.RoomDndDtos.DndLogDto;
import com.hotel.backend.dto.RoomDndDtos.DndStateResponse;
import com.hotel.backend.dto.RoomDndDtos.UpdateGuestDndRequest;
import com.hotel.backend.exception.ResourceNotFoundException;
import com.hotel.backend.model.Hotel;
import com.hotel.backend.model.Room;
import com.hotel.backend.model.RoomDndLog;
import com.hotel.backend.model.ServiceKey;
import com.hotel.backend.repository.HotelRepository;
import com.hotel.backend.repository.RoomDndLogRepository;
import com.hotel.backend.repository.RoomRepository;
import org.springframework.stereotype.Service;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeParseException;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

@Service
public class RoomDndService {

    private final RoomRepository roomRepository;
    private final RoomDndLogRepository dndLogRepository;
    private final HotelRepository hotelRepository;
    private final GuestAuthService guestAuthService;
    private final FrontDeskNotificationService notificationService;
    private final FrontDeskRealtimeService realtimeService;
    private final ServiceVisibilityService serviceVisibilityService;
    private final ApplicationEventPublisher events;
    private final ZoneId hotelZone;
    private final LocalTime checkoutTime;
    private final ConcurrentHashMap<Long, Instant> scheduledExpiries = new ConcurrentHashMap<>();

    public RoomDndService(
            RoomRepository roomRepository,
            RoomDndLogRepository dndLogRepository,
            HotelRepository hotelRepository,
            GuestAuthService guestAuthService,
            FrontDeskNotificationService notificationService,
            FrontDeskRealtimeService realtimeService,
            ServiceVisibilityService serviceVisibilityService,
            ApplicationEventPublisher events,
            @Value("${app.hotel.time-zone:Asia/Kolkata}") String hotelZone,
            @Value("${app.hotel.checkout-time:11:00}") String checkoutTime) {
        this.roomRepository = roomRepository;
        this.dndLogRepository = dndLogRepository;
        this.hotelRepository = hotelRepository;
        this.guestAuthService = guestAuthService;
        this.notificationService = notificationService;
        this.realtimeService = realtimeService;
        this.serviceVisibilityService = serviceVisibilityService;
        this.events = events;
        this.hotelZone = ZoneId.of(hotelZone);
        this.checkoutTime = LocalTime.parse(checkoutTime);
    }

    @Transactional
    public DndStateResponse getGuestDndState(String guestToken) {
        GuestSessionResponse session = guestAuthService.verifyGuestSession(guestToken);
        Room room = roomRepository.findByHotelIdAndRoomNumber(session.getHotelId(), session.getRoomNumber())
                .orElseThrow(() -> new ResourceNotFoundException("Room " + session.getRoomNumber() + " not found."));

        if (isDue(room, Instant.now())) {
            room = roomRepository.findOneByHotelIdAndRoomNumber(session.getHotelId(), session.getRoomNumber())
                    .orElseThrow(() -> new ResourceNotFoundException("Room not found."));
            expireIfDue(room, Instant.now());
        }
        List<RoomDndLog> logs = loadLogs(session.getHotelId(), room);

        return toStateResponse(room, logs);
    }

    @Transactional
    public DndStateResponse updateGuestDndState(String guestToken, UpdateGuestDndRequest req) {
        GuestSessionResponse session = guestAuthService.verifyGuestSession(guestToken);
        Hotel hotel = hotelRepository.findById(session.getHotelId())
                .orElseThrow(() -> new ResourceNotFoundException("Hotel not found."));
        Room room = roomRepository.findOneByHotelIdAndRoomNumber(hotel.getId(), session.getRoomNumber())
                .orElseThrow(() -> new ResourceNotFoundException("Room " + session.getRoomNumber() + " not found."));
        if (!room.isOccupied()) {
            throw new IllegalStateException("Room " + room.getRoomNumber() + " does not have an active stay.");
        }

        boolean active = req.active();
        Instant until = active ? req.dndUntil() : null;
        if (active) {
            serviceVisibilityService.assertServiceEnabled(hotel.getId(), ServiceKey.DND);
            if (until != null) {
                Instant checkout = checkoutAt(room);
                Instant now = Instant.now();
                if (checkout == null || !until.isAfter(now) || !until.isBefore(checkout)) {
                    throw new IllegalArgumentException("Choose a turn-off time after now and before checkout.");
                }
            }
        }
        String duration = cleanOptional(req.duration(), 120);
        if (duration == null) {
            duration = active ? "Until I Turn It Off" : "Manual release";
        }
        String instructions = cleanOptional(req.instructions(), 1000);
        String guestActor = room.getGuestName() != null && !room.getGuestName().isBlank()
                ? room.getGuestName()
                : (session.getGuestName() != null ? session.getGuestName() : "Registered Guest");

        room.setDnd(active);
        room.setDndUntil(until);
        String effectiveDuration = until != null ? "Until " + until : duration;
        room.setDndDuration(active ? effectiveDuration : null);
        if (instructions != null) {
            room.setDndInstructions(instructions);
        } else if (req.instructions() != null && req.instructions().isBlank()) {
            room.setDndInstructions(null);
        }
        room.setBadgeStatus(resolveBadgeStatus(room));
        roomRepository.save(room);

        recordLog(hotel, room, active, active ? effectiveDuration : "Manual release", room.getDndInstructions(), guestActor);

        String notifTitle = active
                ? "Room " + room.getRoomNumber() + " Activated DND"
                : "Room " + room.getRoomNumber() + " Cleared DND";
        String notifMessage = active
                ? "Guest " + guestActor + " enabled Do Not Disturb (" + effectiveDuration + ")."
                        + (room.getDndInstructions() != null ? " Note: " + room.getDndInstructions() : "")
                : "Guest " + guestActor + " turned off Do Not Disturb. Normal service resumed.";

        notificationService.createNotification(
                hotel,
                null,
                "GUEST_DND",
                notifTitle,
                notifMessage,
                room.getRoomNumber(),
                guestActor,
                "rooms"
        );
        realtimeService.publishHotelEventAfterCommit(hotel.getId(), "DND_UPDATED", null);
        Long roomId = room.getId();
        Instant expiry = room.isDnd() ? room.getDndUntil() : null;
        afterCommit(() -> {
            if (roomId == null) return;
            if (expiry == null) scheduledExpiries.remove(roomId);
            else scheduledExpiries.put(roomId, expiry);
            events.publishEvent(new ScheduleChanged());
        });

        return toStateResponse(room, loadLogs(hotel.getId(), room));
    }

    private List<RoomDndLog> loadLogs(Long hotelId, Room room) {
        return (room.getBookingRef() != null && !room.getBookingRef().isBlank())
                ? dndLogRepository.findByHotelIdAndRoomNumberAndStayRefOrderByCreatedAtDesc(
                        hotelId, room.getRoomNumber(), room.getBookingRef())
                : dndLogRepository.findByHotelIdAndRoomNumberOrderByCreatedAtDesc(
                        hotelId, room.getRoomNumber());
    }

    private DndStateResponse toStateResponse(Room room, List<RoomDndLog> logs) {
        return new DndStateResponse(
                room.getRoomNumber(),
                room.isDnd(),
                room.getDndDuration() != null ? room.getDndDuration() : "",
                room.getDndInstructions() != null ? room.getDndInstructions() : "",
                room.getDndUntil(),
                checkoutAt(room),
                logs.stream().map(DndLogDto::fromEntity).toList()
        );
    }

    private Instant checkoutAt(Room room) {
        String raw = room.getCheckOutDate();
        if (raw == null || raw.isBlank()) return null;
        String value = raw.trim();
        try {
            return OffsetDateTime.parse(value).toInstant();
        } catch (DateTimeParseException ignored) {}
        try {
            return LocalDateTime.parse(value.replace(' ', 'T')).atZone(hotelZone).toInstant();
        } catch (DateTimeParseException ignored) {}
        LocalTime time = checkoutTime;
        int separator = value.lastIndexOf('·');
        if (separator >= 0) {
            try {
                time = LocalTime.parse(value.substring(separator + 1).trim());
                value = value.substring(0, separator).trim();
            } catch (DateTimeParseException ignored) {}
        }
        LocalDate date = StayDurationHelper.parseFlexibleDate(value);
        if (date == null) return null;
        // Older stays use labels such as "Fri 02 Jan" without a year.
        if (!value.matches(".*\\b\\d{4}\\b.*")) {
            LocalDate today = LocalDate.now(hotelZone);
            LocalDate checkIn = StayDurationHelper.parseFlexibleDate(room.getCheckInDate());
            if (checkIn != null) {
                if (!room.getCheckInDate().matches(".*\\b\\d{4}\\b.*")) {
                    checkIn = checkIn.withYear(today.getYear());
                    if (checkIn.isAfter(today)) checkIn = checkIn.minusYears(1);
                }
                date = date.withYear(checkIn.getYear());
                if (date.isBefore(checkIn)) date = date.plusYears(1);
            } else {
                date = date.withYear(today.getYear());
            }
        }
        return date.atTime(time).atZone(hotelZone).toInstant();
    }

    private static boolean isDue(Room room, Instant now) {
        return room.isDnd() && room.getDndUntil() != null && !room.getDndUntil().isAfter(now);
    }

    @Transactional(readOnly = true)
    public void recoverScheduledDnd() {
        for (Room room : roomRepository.findByDndTrueAndDndUntilIsNotNull()) {
            scheduledExpiries.putIfAbsent(room.getId(), room.getDndUntil());
        }
    }

    public record ScheduleChanged() {}

    public Optional<Instant> nextScheduledDnd() {
        return scheduledExpiries.values().stream().min(Instant::compareTo);
    }

    @Transactional
    public void expireScheduledDnd() {
        Instant now = Instant.now();
        var due = new java.util.HashMap<Long, Instant>();
        scheduledExpiries.forEach((id, expiry) -> {
            if (!expiry.isAfter(now)) due.put(id, expiry);
        });
        if (due.isEmpty()) return;
        for (Room room : roomRepository.findByDndTrueAndDndUntilLessThanEqual(now)) {
            expireIfDue(room, now);
        }
        // Also discard timers cleared by checkout or another room update.
        afterCommit(() -> due.forEach((id, expiry) -> scheduledExpiries.remove(id, expiry)));
    }

    private static void afterCommit(Runnable action) {
        if (!TransactionSynchronizationManager.isSynchronizationActive()) {
            action.run();
            return;
        }
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCommit() {
                action.run();
            }
        });
    }

    private void expireIfDue(Room room, Instant now) {
        if (!isDue(room, now)) return;
        Hotel hotel = room.getHotel();
        room.setDnd(false);
        room.setDndUntil(null);
        room.setDndDuration(null);
        room.setDndInstructions(null);
        room.setBadgeStatus(resolveBadgeStatus(room));
        roomRepository.save(room);
        recordLog(hotel, room, false, "Scheduled release", null, "System");
        notificationService.createNotification(hotel, null, "GUEST_DND",
                "Room " + room.getRoomNumber() + " DND ended",
                "The scheduled Do Not Disturb period has ended.", room.getRoomNumber(), "System", "rooms");
        realtimeService.publishHotelEventAfterCommit(hotel.getId(), "DND_UPDATED", null);
    }

    @Transactional
    public void recordStaffDndChange(Hotel hotel, Room room, boolean active, String duration, String instructions, String staffActor) {
        if (room.getId() != null) {
            Long roomId = room.getId();
            Instant expiry = active ? room.getDndUntil() : null;
            afterCommit(() -> {
                if (expiry == null) scheduledExpiries.remove(roomId);
                else scheduledExpiries.put(roomId, expiry);
                events.publishEvent(new ScheduleChanged());
            });
        }
        recordLog(hotel, room, active, duration, instructions, staffActor != null && !staffActor.isBlank() ? staffActor : "Front Desk");
    }

    @Transactional(readOnly = true)
    public List<DndLogDto> listRoomDndLogsForStaff(String slug, String roomNo) {
        Hotel hotel = hotelRepository.findBySlug(slug.trim().toLowerCase(Locale.ROOT))
                .orElseThrow(() -> new ResourceNotFoundException("Hotel not found with slug: " + slug));
        return dndLogRepository.findByHotelIdAndRoomNumberOrderByCreatedAtDesc(hotel.getId(), roomNo.trim())
                .stream()
                .map(DndLogDto::fromEntity)
                .toList();
    }

    private void recordLog(Hotel hotel, Room room, boolean active, String duration, String instructions, String updatedBy) {
        RoomDndLog entry = new RoomDndLog();
        entry.setHotel(hotel);
        entry.setRoomNumber(room.getRoomNumber());
        entry.setStayRef(room.getBookingRef());
        entry.setGuestName(room.getGuestName());
        entry.setActive(active);
        entry.setDuration(cleanOptional(duration, 120));
        entry.setInstructions(cleanOptional(instructions, 1000));
        entry.setUpdatedBy(cleanOptional(updatedBy, 120) != null ? cleanOptional(updatedBy, 120) : "System");
        dndLogRepository.save(entry);
    }

    private static String resolveBadgeStatus(Room room) {
        if (room.isOccupied()) return "OCCUPIED";
        if (room.isDnd()) return "DND";
        if ("guest_request".equalsIgnoreCase(room.getCleaningCategory())) return "CLEANING";
        String readiness = room.getReadiness() != null ? room.getReadiness().trim().toLowerCase(Locale.ROOT) : "ready";
        return switch (readiness) {
            case "dirty" -> "DIRTY";
            case "cleaning" -> "CLEANING";
            case "inspection", "inspection_pending" -> "INSPECTION PENDING";
            case "out_of_order" -> "OUT OF ORDER";
            case "expected" -> "BOOKED";
            default -> "READY";
        };
    }

    private static String cleanOptional(String s, int max) {
        if (s == null || s.isBlank()) return null;
        String trimmed = s.trim();
        return trimmed.length() > max ? trimmed.substring(0, max) : trimmed;
    }
}
