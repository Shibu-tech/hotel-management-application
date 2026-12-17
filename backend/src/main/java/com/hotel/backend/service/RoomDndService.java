package com.hotel.backend.service;

import com.hotel.backend.dto.GuestSessionResponse;
import com.hotel.backend.dto.RoomDndDtos.DndLogDto;
import com.hotel.backend.dto.RoomDndDtos.DndStateResponse;
import com.hotel.backend.dto.RoomDndDtos.UpdateGuestDndRequest;
import com.hotel.backend.exception.ResourceNotFoundException;
import com.hotel.backend.model.Hotel;
import com.hotel.backend.model.Room;
import com.hotel.backend.model.RoomDndLog;
import com.hotel.backend.repository.HotelRepository;
import com.hotel.backend.repository.RoomDndLogRepository;
import com.hotel.backend.repository.RoomRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Locale;

@Service
public class RoomDndService {

    private final RoomRepository roomRepository;
    private final RoomDndLogRepository dndLogRepository;
    private final HotelRepository hotelRepository;
    private final GuestAuthService guestAuthService;
    private final FrontDeskNotificationService notificationService;
    private final FrontDeskRealtimeService realtimeService;

    public RoomDndService(
            RoomRepository roomRepository,
            RoomDndLogRepository dndLogRepository,
            HotelRepository hotelRepository,
            GuestAuthService guestAuthService,
            FrontDeskNotificationService notificationService,
            FrontDeskRealtimeService realtimeService) {
        this.roomRepository = roomRepository;
        this.dndLogRepository = dndLogRepository;
        this.hotelRepository = hotelRepository;
        this.guestAuthService = guestAuthService;
        this.notificationService = notificationService;
        this.realtimeService = realtimeService;
    }

    @Transactional(readOnly = true)
    public DndStateResponse getGuestDndState(String guestToken) {
        GuestSessionResponse session = guestAuthService.verifyGuestSession(guestToken);
        Room room = roomRepository.findByHotelIdAndRoomNumber(session.getHotelId(), session.getRoomNumber())
                .orElseThrow(() -> new ResourceNotFoundException("Room " + session.getRoomNumber() + " not found."));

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
        String duration = cleanOptional(req.duration(), 120);
        if (duration == null) {
            duration = active ? "Until I Turn It Off" : "Manual release";
        }
        String instructions = cleanOptional(req.instructions(), 1000);
        String guestActor = room.getGuestName() != null && !room.getGuestName().isBlank()
                ? room.getGuestName()
                : (session.getGuestName() != null ? session.getGuestName() : "Registered Guest");

        room.setDnd(active);
        room.setDndDuration(duration);
        if (instructions != null) {
            room.setDndInstructions(instructions);
        } else if (req.instructions() != null && req.instructions().isBlank()) {
            room.setDndInstructions(null);
        }
        room.setBadgeStatus(resolveBadgeStatus(room));
        roomRepository.save(room);

        recordLog(hotel, room, active, duration, room.getDndInstructions(), guestActor);

        String notifTitle = active
                ? "Room " + room.getRoomNumber() + " Activated DND"
                : "Room " + room.getRoomNumber() + " Cleared DND";
        String notifMessage = active
                ? "Guest " + guestActor + " enabled Do Not Disturb (" + duration + ")."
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
        realtimeService.publishHotelEvent(hotel.getId(), "DND_UPDATED", null);

        return toStateResponse(room, loadLogs(hotel.getId(), room));
    }

    private List<RoomDndLog> loadLogs(Long hotelId, Room room) {
        return (room.getBookingRef() != null && !room.getBookingRef().isBlank())
                ? dndLogRepository.findByHotelIdAndRoomNumberAndStayRefOrderByCreatedAtDesc(
                        hotelId, room.getRoomNumber(), room.getBookingRef())
                : dndLogRepository.findByHotelIdAndRoomNumberOrderByCreatedAtDesc(
                        hotelId, room.getRoomNumber());
    }

    private static DndStateResponse toStateResponse(Room room, List<RoomDndLog> logs) {
        return new DndStateResponse(
                room.getRoomNumber(),
                room.isDnd(),
                room.getDndDuration() != null ? room.getDndDuration() : "Until I Turn It Off",
                room.getDndInstructions() != null ? room.getDndInstructions() : "",
                logs.stream().map(DndLogDto::fromEntity).toList()
        );
    }

    @Transactional
    public void recordStaffDndChange(Hotel hotel, Room room, boolean active, String duration, String instructions, String staffActor) {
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
        if (room.isDnd()) return "DND";
        if ("guest_request".equalsIgnoreCase(room.getCleaningCategory())) return "CLEANING";
        if (room.isOccupied()) return "OCCUPIED";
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
