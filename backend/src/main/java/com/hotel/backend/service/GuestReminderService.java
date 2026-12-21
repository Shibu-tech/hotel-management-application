package com.hotel.backend.service;

import com.hotel.backend.dto.CreateGuestReminderRequest;
import com.hotel.backend.dto.GuestReminderDto;
import com.hotel.backend.dto.GuestSessionResponse;
import com.hotel.backend.dto.UpdateGuestReminderRequest;
import com.hotel.backend.exception.ResourceNotFoundException;
import com.hotel.backend.model.GuestReminder;
import com.hotel.backend.model.Hotel;
import com.hotel.backend.model.Room;
import com.hotel.backend.repository.GuestReminderRepository;
import com.hotel.backend.repository.HotelRepository;
import com.hotel.backend.repository.RoomRepository;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.Instant;
import java.time.LocalTime;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeParseException;
import java.util.List;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

@Service
public class GuestReminderService {

    private static final Set<String> VALID_PRIORITIES = Set.of("normal", "urgent", "vip");
    private static final Set<String> VALID_STATUSES = Set.of("pending", "completed", "dismissed");
    private static final Set<String> VALID_ALARM_STATES = Set.of("unscheduled", "scheduled", "ringing", "snoozed", "acknowledged", "completed");

    private final GuestReminderRepository reminderRepository;
    private final HotelRepository hotelRepository;
    private final RoomRepository roomRepository;
    private final GuestAuthService guestAuthService;
    private final FrontDeskNotificationService notificationService;
    private final FrontDeskRealtimeService realtimeService;
    private final ZoneId hotelZone;
    private final LocalTime checkoutTime;

    public GuestReminderService(
            GuestReminderRepository reminderRepository,
            HotelRepository hotelRepository,
            RoomRepository roomRepository,
            GuestAuthService guestAuthService,
            FrontDeskNotificationService notificationService,
            FrontDeskRealtimeService realtimeService,
            @Value("${app.hotel.time-zone:Asia/Kolkata}") String hotelZone,
            @Value("${app.hotel.checkout-time:11:00}") String checkoutTime) {
        this.reminderRepository = reminderRepository;
        this.hotelRepository = hotelRepository;
        this.roomRepository = roomRepository;
        this.guestAuthService = guestAuthService;
        this.notificationService = notificationService;
        this.realtimeService = realtimeService;
        this.hotelZone = ZoneId.of(hotelZone);
        this.checkoutTime = LocalTime.parse(checkoutTime);
    }

    // -------------------------------------------------------------------------
    // Guest Portal operations (bound to verified HttpOnly hotel_guest_token)
    // -------------------------------------------------------------------------

    @Transactional(readOnly = true)
    public List<GuestReminderDto> listForGuest(String guestToken) {
        GuestSessionResponse session = guestAuthService.verifyGuestSession(guestToken);
        Hotel hotel = findHotelByIdOrThrow(session.getHotelId());

        return reminderRepository.findByHotelAndRoomNumberOrderByCreatedAtDescIdDesc(hotel, session.getRoomNumber())
                .stream()
                .filter(rem -> belongsToGuestStay(rem, session))
                .map(GuestReminderDto::fromEntity)
                .toList();
    }

    @Transactional
    public GuestReminderDto createForGuest(String guestToken, CreateGuestReminderRequest req) {
        GuestSessionResponse session = guestAuthService.verifyGuestSession(guestToken);
        Hotel hotel = findHotelByIdOrThrow(session.getHotelId());

        Room room = roomRepository.findByHotelAndRoomNumber(hotel, session.getRoomNumber())
                .filter(Room::isOccupied)
                .orElseThrow(() -> new AccessDeniedException("An active room booking is required to schedule a reminder."));
        String bookingRef = cleanOptional(session.getBookingRef());
        if (bookingRef != null && !bookingRef.equals(cleanOptional(room.getBookingRef()))) {
            throw new AccessDeniedException("This guest session is not linked to the active room booking.");
        }

        String title = cleanRequired(req.getTitle(), "Reminder title is required.");
        TimeFields timeFields = resolveTimeFields(req.getDueDateTime(), req.getDueDate(), req.getDueTime(), "Tomorrow");
        Instant reminderAt = parseReminderAt(timeFields, room);
        Instant now = Instant.now();
        if (reminderAt.isBefore(now)) {
            throw new IllegalArgumentException("Reminder time cannot be in the past.");
        }
        Instant checkoutAt = parseCheckoutAt(room);
        if (checkoutAt == null) {
            throw new IllegalArgumentException("A valid checkout date and time is required to schedule a reminder.");
        }
        if (reminderAt.isAfter(checkoutAt)) {
            throw new IllegalArgumentException("Reminder time cannot be after the guest's checkout time.");
        }
        String dueDateTime = timeFields.dueDateTime();
        String dueDate = timeFields.dueDate();
        String dueTime = timeFields.dueTime();

        String notes = cleanOptional(req.getSpecialInstructions());
        if (notes == null) {
            notes = cleanOptional(req.getNotes());
        }
        String description = cleanOptional(req.getText());
        if (description == null) {
            description = dueDateTime != null ? title + " scheduled for " + dueDateTime : title;
        }

        GuestReminder entity = new GuestReminder();
        entity.setHotel(hotel);
        entity.setRoomNumber(session.getRoomNumber());
        entity.setGuestName(session.getGuestName() != null && !session.getGuestName().isBlank()
                ? session.getGuestName()
                : "Guest");
        entity.setBookingRef(cleanOptional(room.getBookingRef()));
        entity.setTitle(title);
        entity.setDescription(description);
        entity.setSpecialInstructions(notes);
        entity.setDueDateTime(dueDateTime);
        entity.setDueDate(dueDate);
        entity.setDueTime(dueTime);
        entity.setStatus("pending");
        entity.setPriority(normalizePriority(req.getPriority()));
        entity.setCategory(cleanOptional(req.getCategory()) != null ? cleanOptional(req.getCategory()) : "front_desk_guest");
        entity.setCreatedBy(entity.getGuestName() + " (Guest Portal)");
        entity.setAssignedTo(cleanOptional(req.getAssignedTo()) != null ? cleanOptional(req.getAssignedTo()) : "Front Desk Team");
        // Guest requests do NOT auto-start an alarm; Front Desk manually sets the alarm.
        TimerFields timerFields = resolveTimers(reminderAt.toEpochMilli(), null, dueDate, dueTime, 0);
        entity.setLeadMinutes(null);
        entity.setRequestedAtMs(timerFields.requestedAtMs());
        entity.setAlertAtMs(null);
        entity.setCaseRef(cleanOptional(req.getCaseRef()));
        entity.setAlarmState("unscheduled");
        entity.setSnoozeCount(0);

        GuestReminder saved = reminderRepository.save(entity);
        boolean vipGuest = session.isVip();
        notificationService.createNotification(
                hotel,
                null,
                vipGuest ? "GUEST_REMINDER_VIP" : "GUEST_REMINDER",
                vipGuest ? "VIP guest reminder" : "New guest reminder",
                (vipGuest ? "VIP guest " : "Guest ") + saved.getGuestName()
                        + " requested: " + saved.getTitle()
                        + (saved.getDueDateTime() != null ? " · " + saved.getDueDateTime() : ""),
                saved.getRoomNumber(),
                saved.getGuestName(),
                "reminders"
        );
        realtimeService.publishHotelEventAfterCommit(hotel.getId(), "REMINDER_UPDATED", saved.getId());
        return GuestReminderDto.fromEntity(saved);
    }

    @Transactional
    public GuestReminderDto updateStatusForGuest(String guestToken, Long id, String rawStatus) {
        GuestSessionResponse session = guestAuthService.verifyGuestSession(guestToken);
        Hotel hotel = findHotelByIdOrThrow(session.getHotelId());

        GuestReminder entity = reminderRepository.findByIdAndHotel(id, hotel)
                .orElseThrow(() -> new ResourceNotFoundException("Reminder not found with id: " + id));
        if (!belongsToGuestStay(entity, session)) {
            throw new AccessDeniedException("You do not have permission to modify this reminder.");
        }

        applyStatusUpdate(entity, rawStatus);
        GuestReminder saved = reminderRepository.save(entity);
        realtimeService.publishHotelEventAfterCommit(hotel.getId(), "REMINDER_UPDATED", saved.getId());
        return GuestReminderDto.fromEntity(saved);
    }

    @Transactional
    public void deleteForGuest(String guestToken, Long id) {
        GuestSessionResponse session = guestAuthService.verifyGuestSession(guestToken);
        Hotel hotel = findHotelByIdOrThrow(session.getHotelId());

        GuestReminder entity = reminderRepository.findByIdAndHotel(id, hotel)
                .orElseThrow(() -> new ResourceNotFoundException("Reminder not found with id: " + id));
        if (!belongsToGuestStay(entity, session)) {
            throw new AccessDeniedException("You do not have permission to delete this reminder.");
        }

        reminderRepository.delete(entity);
        realtimeService.publishHotelEventAfterCommit(hotel.getId(), "REMINDER_UPDATED", id);
    }

    // -------------------------------------------------------------------------
    // Front Desk / Hotel Staff operations (protected by @PreAuthorize tenantAuth)
    // -------------------------------------------------------------------------

    @Transactional(readOnly = true)
    public List<GuestReminderDto> listForHotel(String slug) {
        Hotel hotel = findHotelBySlugOrThrow(slug);
        return reminderRepository.findByHotelOrderByCreatedAtDescIdDesc(hotel)
                .stream()
                .map(GuestReminderDto::fromEntity)
                .toList();
    }

    @Transactional
    public GuestReminderDto createForHotel(String slug, CreateGuestReminderRequest req) {
        Hotel hotel = findHotelBySlugOrThrow(slug);
        String title = cleanRequired(req.getTitle(), "Reminder title is required.");
        String roomNo = cleanOptional(req.getRoom()) != null ? cleanOptional(req.getRoom()) : "General";

        Room room = roomRepository.findByHotelAndRoomNumber(hotel, roomNo).orElse(null);
        String guestName = cleanOptional(req.getGuestName());
        if (guestName == null && room != null && room.isOccupied() && room.getGuestName() != null) {
            guestName = room.getGuestName();
        }
        if (guestName == null) {
            guestName = "In-House Guest";
        }
        String bookingRef = (room != null && room.isOccupied()) ? cleanOptional(room.getBookingRef()) : null;

        TimeFields timeFields = resolveTimeFields(req.getDueDateTime(), req.getDueDate(), req.getDueTime(), "Today");
        String dueTime = timeFields.dueTime();
        String dueDate = timeFields.dueDate();
        String dueDateTime = timeFields.dueDateTime();

        String notes = cleanOptional(req.getSpecialInstructions());
        if (notes == null) {
            notes = cleanOptional(req.getNotes());
        }
        String description = cleanOptional(req.getText());
        if (description == null) {
            description = "Attend to guest service at scheduled time.";
        }

        GuestReminder entity = new GuestReminder();
        entity.setHotel(hotel);
        entity.setRoomNumber(roomNo);
        entity.setGuestName(guestName);
        entity.setBookingRef(bookingRef);
        entity.setTitle(title);
        entity.setDescription(description);
        entity.setSpecialInstructions(notes);
        entity.setDueDate(dueDate);
        entity.setDueTime(dueTime);
        entity.setDueDateTime(dueDateTime);
        entity.setStatus("pending");
        entity.setPriority(normalizePriority(req.getPriority()));
        entity.setCategory(cleanOptional(req.getCategory()) != null ? cleanOptional(req.getCategory()) : "front_desk_guest");
        entity.setCreatedBy("Front Desk Coordinator");
        entity.setAssignedTo(cleanOptional(req.getAssignedTo()) != null ? cleanOptional(req.getAssignedTo()) : "Front Desk Coordinator");
        int leadMins = (req.getLeadMinutes() != null && req.getLeadMinutes() >= 0) ? req.getLeadMinutes() : 0;
        TimerFields timerFields = resolveTimers(req.getRequestedAtMs(), req.getAlertAtMs(), dueDate, dueTime, leadMins);
        entity.setLeadMinutes(leadMins);
        entity.setRequestedAtMs(timerFields.requestedAtMs());
        entity.setAlertAtMs(timerFields.alertAtMs());
        entity.setCaseRef(cleanOptional(req.getCaseRef()));
        entity.setAlarmState(timerFields.alertAtMs() != null ? "scheduled" : "unscheduled");
        entity.setSnoozeCount(0);

        GuestReminder saved = reminderRepository.save(entity);
        realtimeService.publishHotelEventAfterCommit(hotel.getId(), "REMINDER_UPDATED", saved.getId());
        return GuestReminderDto.fromEntity(saved);
    }

    @Transactional
    public GuestReminderDto updateForHotel(String slug, Long id, UpdateGuestReminderRequest req) {
        Hotel hotel = findHotelBySlugOrThrow(slug);
        GuestReminder entity = reminderRepository.findByIdAndHotel(id, hotel)
                .orElseThrow(() -> new ResourceNotFoundException("Reminder not found with id: " + id));

        if (req.getTitle() != null && !req.getTitle().isBlank()) {
            entity.setTitle(req.getTitle().trim());
        }
        if (req.getText() != null) {
            entity.setDescription(cleanOptional(req.getText()));
        }
        if (req.getRoom() != null && !req.getRoom().isBlank()) {
            String newRoomNo = req.getRoom().trim();
            entity.setRoomNumber(newRoomNo);
            roomRepository.findByHotelAndRoomNumber(hotel, newRoomNo).ifPresent(r -> {
                if (r.isOccupied()) {
                    entity.setBookingRef(cleanOptional(r.getBookingRef()));
                }
            });
        }
        if (req.getGuestName() != null && !req.getGuestName().isBlank()) {
            entity.setGuestName(req.getGuestName().trim());
        }
        if (req.getAssignedTo() != null) {
            entity.setAssignedTo(cleanOptional(req.getAssignedTo()));
        }
        if (req.getDueDate() != null) {
            String cleanedDate = cleanOptional(req.getDueDate());
            if (cleanedDate != null && !looksLikeTimeOnly(cleanedDate)) {
                entity.setDueDate(cleanedDate);
            }
        }
        if (req.getDueTime() != null) {
            entity.setDueTime(cleanOptional(req.getDueTime()));
        }
        if (req.getDueDateTime() != null) {
            TimeFields updated = resolveTimeFields(
                    req.getDueDateTime(),
                    req.getDueDate() != null ? req.getDueDate() : entity.getDueDate(),
                    req.getDueTime() != null ? req.getDueTime() : entity.getDueTime(),
                    entity.getDueDate() != null ? entity.getDueDate() : "Today"
            );
            entity.setDueDate(updated.dueDate());
            entity.setDueTime(updated.dueTime());
            entity.setDueDateTime(updated.dueDateTime());
        } else if (req.getDueTime() != null && entity.getDueTime() != null) {
            String day = (entity.getDueDate() != null && !looksLikeTimeOnly(entity.getDueDate()))
                    ? entity.getDueDate()
                    : "Today";
            entity.setDueDate(day);
            entity.setDueDateTime(day + ", " + entity.getDueTime());
        }
        if (req.getPriority() != null) {
            entity.setPriority(normalizePriority(req.getPriority()));
        }
        if (req.getStatus() != null) {
            applyStatusUpdate(entity, req.getStatus());
        }
        if (req.getLeadMinutes() != null && req.getLeadMinutes() >= 0) {
            entity.setLeadMinutes(req.getLeadMinutes());
        }
        if (req.getRequestedAtMs() != null) {
            entity.setRequestedAtMs(req.getRequestedAtMs());
        }
        if (req.getAlertAtMs() != null) {
            entity.setAlertAtMs(req.getAlertAtMs());
        } else if (req.getDueDate() != null || req.getDueTime() != null || req.getDueDateTime() != null || req.getLeadMinutes() != null) {
            int leadMins = entity.getLeadMinutes() != null ? entity.getLeadMinutes() : 0;
            TimerFields timerFields = resolveTimers(
                    entity.getRequestedAtMs(),
                    null,
                    entity.getDueDate(),
                    entity.getDueTime(),
                    leadMins
            );
            if (req.getRequestedAtMs() == null && timerFields.requestedAtMs() != null) {
                entity.setRequestedAtMs(timerFields.requestedAtMs());
            }
            if (timerFields.alertAtMs() != null) {
                entity.setAlertAtMs(timerFields.alertAtMs());
            }
        }
        if (req.getSpecialInstructions() != null) {
            entity.setSpecialInstructions(cleanOptional(req.getSpecialInstructions()));
        }
        if (req.getAlarmState() != null && !req.getAlarmState().isBlank()) {
            String alarm = req.getAlarmState().trim().toLowerCase();
            if (!VALID_ALARM_STATES.contains(alarm)) {
                throw new IllegalArgumentException("Invalid alarm state: " + req.getAlarmState());
            }
            entity.setAlarmState(alarm);
        }
        if (req.getAlarmFiredAtMs() != null) {
            entity.setAlarmFiredAtMs(req.getAlarmFiredAtMs());
        }
        if (req.getSnoozeCount() != null && req.getSnoozeCount() >= 0) {
            entity.setSnoozeCount(req.getSnoozeCount());
        }

        GuestReminder saved = reminderRepository.save(entity);
        realtimeService.publishHotelEventAfterCommit(hotel.getId(), "REMINDER_UPDATED", saved.getId());
        return GuestReminderDto.fromEntity(saved);
    }

    @Transactional
    public GuestReminderDto updateStatusForHotel(String slug, Long id, String rawStatus) {
        Hotel hotel = findHotelBySlugOrThrow(slug);
        GuestReminder entity = reminderRepository.findByIdAndHotel(id, hotel)
                .orElseThrow(() -> new ResourceNotFoundException("Reminder not found with id: " + id));
        applyStatusUpdate(entity, rawStatus);
        GuestReminder saved = reminderRepository.save(entity);
        realtimeService.publishHotelEventAfterCommit(hotel.getId(), "REMINDER_UPDATED", saved.getId());
        return GuestReminderDto.fromEntity(saved);
    }

    @Transactional
    public void deleteForHotel(String slug, Long id) {
        Hotel hotel = findHotelBySlugOrThrow(slug);
        GuestReminder entity = reminderRepository.findByIdAndHotel(id, hotel)
                .orElseThrow(() -> new ResourceNotFoundException("Reminder not found with id: " + id));
        reminderRepository.delete(entity);
        realtimeService.publishHotelEventAfterCommit(hotel.getId(), "REMINDER_UPDATED", id);
    }

    // -------------------------------------------------------------------------
    // Helpers
    // -------------------------------------------------------------------------

    private boolean belongsToGuestStay(GuestReminder rem, GuestSessionResponse session) {
        if (rem.getRoomNumber() == null || !rem.getRoomNumber().equalsIgnoreCase(session.getRoomNumber())) {
            return false;
        }
        String remRef = rem.getBookingRef();
        String sessionRef = session.getBookingRef();
        if (remRef != null && !remRef.isBlank() && sessionRef != null && !sessionRef.isBlank()) {
            return remRef.equals(sessionRef);
        }
        return true;
    }

    private void applyStatusUpdate(GuestReminder entity, String rawStatus) {
        String normalized = normalizeStatus(rawStatus);
        entity.setStatus(normalized);
        if ("completed".equals(normalized) || "dismissed".equals(normalized)) {
            entity.setAlarmState("completed");
        } else if ("pending".equals(normalized)) {
            entity.setAlarmState(entity.getAlertAtMs() != null ? "scheduled" : "unscheduled");
        }
    }

    private Hotel findHotelByIdOrThrow(Long hotelId) {
        return hotelRepository.findById(hotelId)
                .orElseThrow(() -> new ResourceNotFoundException("Hotel not found with id: " + hotelId));
    }

    private Hotel findHotelBySlugOrThrow(String slug) {
        if (slug == null || slug.isBlank()) {
            throw new ResourceNotFoundException("Hotel slug is required.");
        }
        return hotelRepository.findBySlug(slug.trim().toLowerCase())
                .orElseThrow(() -> new ResourceNotFoundException("Hotel not found with slug: " + slug));
    }

    private String normalizePriority(String raw) {
        if (raw == null || raw.isBlank()) {
            return "normal";
        }
        String p = raw.trim().toLowerCase();
        if (!VALID_PRIORITIES.contains(p)) {
            throw new IllegalArgumentException("Invalid priority: " + raw);
        }
        return p;
    }

    private String normalizeStatus(String raw) {
        if (raw == null || raw.isBlank()) {
            throw new IllegalArgumentException("Status is required.");
        }
        String s = raw.trim().toLowerCase();
        if (!VALID_STATUSES.contains(s)) {
            throw new IllegalArgumentException("Invalid reminder status: " + raw);
        }
        return s;
    }

    private String cleanRequired(String value, String message) {
        if (value == null || value.isBlank()) {
            throw new IllegalArgumentException(message);
        }
        return value.trim();
    }

    private String cleanOptional(String value) {
        return (value != null && !value.isBlank()) ? value.trim() : null;
    }

    private record TimeFields(String dueDate, String dueTime, String dueDateTime) {}

    private TimeFields resolveTimeFields(String rawDueDateTime, String rawDueDate, String rawDueTime, String defaultDay) {
        String dueDateTime = cleanOptional(rawDueDateTime);
        String dueDate = cleanOptional(rawDueDate);
        String dueTime = cleanOptional(rawDueTime);

        if (dueDate != null && looksLikeTimeOnly(dueDate)) {
            if (dueTime == null) {
                dueTime = dueDate;
            }
            dueDate = null;
        }

        if (dueDateTime != null && dueDateTime.contains(",")) {
            String[] parts = dueDateTime.split(",", 2);
            String prefix = cleanOptional(parts[0]);
            String suffix = cleanOptional(parts[1]);
            if (dueDate == null && prefix != null && !looksLikeTimeOnly(prefix)) {
                dueDate = prefix;
            }
            if (dueTime == null && suffix != null) {
                dueTime = suffix;
            }
        } else if (dueDateTime != null && dueTime == null) {
            dueTime = dueDateTime;
        }

        if (dueDate == null) {
            dueDate = defaultDay;
        }
        if (dueTime != null && (dueDateTime == null || !dueDateTime.contains(","))) {
            dueDateTime = dueDate + ", " + dueTime;
        } else if (dueDateTime == null && dueDate != null) {
            dueDateTime = dueDate;
        }

        return new TimeFields(dueDate, dueTime, dueDateTime);
    }

    private boolean looksLikeTimeOnly(String value) {
        return value != null && value.trim().matches("^\\d{1,2}:\\d{2}(\\s*(?i)(AM|PM))?$");
    }

    private Instant parseReminderAt(TimeFields fields, Room room) {
        String rawDateTime = cleanOptional(fields.dueDateTime());
        if (rawDateTime != null) {
            try { return OffsetDateTime.parse(rawDateTime).toInstant(); } catch (DateTimeParseException ignored) {}
            try { return Instant.parse(rawDateTime); } catch (DateTimeParseException ignored) {}
            try { return LocalDateTime.parse(rawDateTime.replace(' ', 'T')).atZone(hotelZone).toInstant(); } catch (DateTimeParseException ignored) {}
        }

        LocalDate date = parseReminderDate(fields.dueDate(), room);
        LocalTime time = parseReminderTime(fields.dueTime());
        if (date == null || time == null) {
            throw new IllegalArgumentException("A valid reminder date and time are required.");
        }
        return date.atTime(time).atZone(hotelZone).toInstant();
    }

    private LocalDate parseReminderDate(String raw, Room room) {
        if (raw == null || raw.isBlank()) return null;
        String value = raw.trim();
        try { return LocalDate.parse(value); } catch (DateTimeParseException ignored) {}
        if ("today".equalsIgnoreCase(value)) return LocalDate.now(hotelZone);
        if ("tomorrow".equalsIgnoreCase(value)) return LocalDate.now(hotelZone).plusDays(1);
        if ("departure day".equalsIgnoreCase(value)) return parseFlexibleCheckoutDate(room);
        return StayDurationHelper.parseFlexibleDate(value);
    }

    private LocalTime parseReminderTime(String raw) {
        if (raw == null || raw.isBlank()) return null;
        String value = raw.trim();
        try { return LocalTime.parse(value); } catch (DateTimeParseException ignored) {}
        Matcher matcher = TIME_PATTERN.matcher(value);
        if (!matcher.find()) return null;
        int hour = Integer.parseInt(matcher.group(1));
        int minute = Integer.parseInt(matcher.group(2));
        String ampm = matcher.group(3);
        if (ampm != null) {
            if (hour < 1 || hour > 12) return null;
            if ("PM".equalsIgnoreCase(ampm) && hour < 12) hour += 12;
            if ("AM".equalsIgnoreCase(ampm) && hour == 12) hour = 0;
        }
        if (hour > 23 || minute > 59) return null;
        return LocalTime.of(hour, minute);
    }

    private Instant parseCheckoutAt(Room room) {
        String raw = room.getCheckOutDate();
        if (raw == null || raw.isBlank()) return null;
        String value = raw.trim();
        try { return OffsetDateTime.parse(value).toInstant(); } catch (DateTimeParseException ignored) {}
        try { return LocalDateTime.parse(value.replace(' ', 'T')).atZone(hotelZone).toInstant(); } catch (DateTimeParseException ignored) {}

        LocalTime time = checkoutTime;
        int separator = value.lastIndexOf('·');
        if (separator >= 0) {
            LocalTime parsedTime = parseReminderTime(value.substring(separator + 1).trim());
            if (parsedTime != null) {
                time = parsedTime;
                value = value.substring(0, separator).trim();
            }
        }
        LocalDate date = StayDurationHelper.parseFlexibleDate(value);
        if (date == null) return null;
        if (!value.matches(".*\\b\\d{4}\\b.*")) {
            LocalDate checkIn = StayDurationHelper.parseFlexibleDate(room.getCheckInDate());
            LocalDate today = LocalDate.now(hotelZone);
            if (checkIn != null) {
                if (room.getCheckInDate() == null || !room.getCheckInDate().matches(".*\\b\\d{4}\\b.*")) {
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

    private LocalDate parseFlexibleCheckoutDate(Room room) {
        String raw = room.getCheckOutDate();
        if (raw == null) return null;
        String value = raw.trim();
        int separator = value.lastIndexOf('·');
        if (separator >= 0) value = value.substring(0, separator).trim();
        try { return LocalDate.parse(value); } catch (DateTimeParseException ignored) {}
        LocalDate date = StayDurationHelper.parseFlexibleDate(value);
        if (date != null && !value.matches(".*\\b\\d{4}\\b.*")) {
            LocalDate today = LocalDate.now(hotelZone);
            date = date.withYear(today.getYear());
            if (date.isBefore(today.minusMonths(6))) date = date.plusYears(1);
        }
        return date;
    }

    private static final Pattern TIME_PATTERN = Pattern.compile("(\\d{1,2}):(\\d{2})\\s*(AM|PM)?", Pattern.CASE_INSENSITIVE);

    private record TimerFields(Long requestedAtMs, Long alertAtMs) {}

    private TimerFields resolveTimers(
            Long rawRequestedAtMs,
            Long rawAlertAtMs,
            String dueDate,
            String dueTime,
            int leadMinutes) {
        long leadMs = Math.max(0, leadMinutes) * 60_000L;
        if (rawRequestedAtMs != null) {
            long alertMs = rawAlertAtMs != null ? rawAlertAtMs : (rawRequestedAtMs - leadMs);
            return new TimerFields(rawRequestedAtMs, alertMs);
        }

        if (dueTime == null || dueTime.isBlank()) {
            return new TimerFields(null, rawAlertAtMs);
        }

        Matcher m = TIME_PATTERN.matcher(dueTime.trim());
        if (!m.find()) {
            return new TimerFields(null, rawAlertAtMs);
        }

        int h = Integer.parseInt(m.group(1));
        int min = Integer.parseInt(m.group(2));
        String ampm = m.group(3);
        if (ampm != null) {
            if ("PM".equalsIgnoreCase(ampm) && h < 12) h += 12;
            if ("AM".equalsIgnoreCase(ampm) && h == 12) h = 0;
        }
        if (h < 0 || h > 23 || min < 0 || min > 59) {
            return new TimerFields(null, rawAlertAtMs);
        }

        LocalDate baseDate = LocalDate.now();
        if (dueDate != null && "tomorrow".equalsIgnoreCase(dueDate.trim())) {
            baseDate = baseDate.plusDays(1);
        }
        long reqMs = baseDate.atTime(LocalTime.of(h, min))
                .atZone(ZoneId.systemDefault())
                .toInstant()
                .toEpochMilli();
        long alertMs = rawAlertAtMs != null ? rawAlertAtMs : (reqMs - leadMs);
        return new TimerFields(reqMs, alertMs);
    }
}
