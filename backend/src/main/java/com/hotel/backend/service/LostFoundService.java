package com.hotel.backend.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.hotel.backend.dto.*;
import com.hotel.backend.exception.ResourceNotFoundException;
import com.hotel.backend.model.GuestLostReport;
import com.hotel.backend.model.Hotel;
import com.hotel.backend.model.LostFoundClaim;
import com.hotel.backend.model.LostFoundItem;
import com.hotel.backend.model.Room;
import com.hotel.backend.repository.GuestLostReportRepository;
import com.hotel.backend.repository.HotelRepository;
import com.hotel.backend.repository.LostFoundClaimRepository;
import com.hotel.backend.repository.LostFoundItemRepository;
import com.hotel.backend.repository.RoomRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;

@Service
public class LostFoundService {

    private static final ObjectMapper MAPPER = new ObjectMapper();
    private static final DateTimeFormatter TIME_FMT = DateTimeFormatter.ofPattern("hh:mm a");
    private static final DateTimeFormatter DATE_FMT = DateTimeFormatter.ofPattern("EEE, d MMM");

    private static final Set<String> VALID_LIFECYCLE_STATUSES = Set.of(
            "Unclaimed",
            "Claimed",
            "Logged / Published",
            "Claim Pending Verification",
            "Verified & Returned to Guest",
            "Archived"
    );

    private static final Set<String> VALID_REPORT_STATUSES = Set.of(
            "Reported",
            "Under Investigation",
            "Item Found",
            "Not Found",
            "Verification Pending",
            "Returned to Guest",
            "Closed"
    );

    private final LostFoundItemRepository itemRepository;
    private final LostFoundClaimRepository claimRepository;
    private final GuestLostReportRepository reportRepository;
    private final HotelRepository hotelRepository;
    private final GuestAuthService guestAuthService;
    private final FrontDeskNotificationService notificationService;
    private FrontDeskRealtimeService realtimeService;
    private RoomRepository roomRepository;

    @Autowired(required = false)
    public void setRoomRepository(RoomRepository roomRepository) {
        this.roomRepository = roomRepository;
    }

    @Autowired(required = false)
    public void setRealtimeService(FrontDeskRealtimeService realtimeService) {
        this.realtimeService = realtimeService;
    }

    private void publishLostFoundUpdate(Long hotelId) {
        if (realtimeService != null && hotelId != null) {
            realtimeService.publishHotelEventAfterCommit(hotelId, "LOST_FOUND_UPDATED", null);
        }
    }

    public LostFoundService(
            LostFoundItemRepository itemRepository,
            LostFoundClaimRepository claimRepository,
            GuestLostReportRepository reportRepository,
            HotelRepository hotelRepository,
            GuestAuthService guestAuthService,
            FrontDeskNotificationService notificationService) {
        this.itemRepository = itemRepository;
        this.claimRepository = claimRepository;
        this.reportRepository = reportRepository;
        this.hotelRepository = hotelRepository;
        this.guestAuthService = guestAuthService;
        this.notificationService = notificationService;
    }

    // -------------------------------------------------------------------------
    // Guest Portal operations (authenticated via HttpOnly hotel_guest_token)
    // -------------------------------------------------------------------------

    @Transactional(readOnly = true)
    public LostFoundOverviewResponse getOverviewForGuest(String guestToken) {
        GuestSessionResponse session = guestAuthService.verifyGuestSession(guestToken);
        Hotel hotel = findHotelByIdOrThrow(session.getHotelId());

        List<LostFoundItem> allItems = itemRepository.findByHotelOrderByCreatedAtDescIdDesc(hotel);

        long restrictedCount = allItems.stream()
                .filter(LostFoundItem::isSensitive)
                .filter(i -> !"Claimed".equalsIgnoreCase(i.getLifecycleStatus())
                        && !"Verified & Returned to Guest".equalsIgnoreCase(i.getLifecycleStatus())
                        && !"Archived".equalsIgnoreCase(i.getLifecycleStatus()))
                .count();

        List<LostFoundItemDto> guestVisibleItems = allItems.stream()
                .filter(i -> !i.isSensitive())
                .filter(i -> !"Archived".equalsIgnoreCase(i.getLifecycleStatus())
                        || session.getRoomNumber().equalsIgnoreCase(i.getClaimedRoom()))
                .map(i -> LostFoundItemDto.fromEntity(i, true))
                .toList();

        List<GuestLostReportDto> myReports = reportRepository
                .findByHotelAndRoomNumberOrderByCreatedAtDescIdDesc(hotel, session.getRoomNumber())
                .stream()
                .filter(r -> belongsToGuestStay(r.getRoomNumber(), r.getBookingRef(), session))
                .map(GuestLostReportDto::fromEntity)
                .toList();

        return new LostFoundOverviewResponse(guestVisibleItems, List.of(), myReports, restrictedCount);
    }

    @Transactional
    public LostFoundClaimDto claimItemForGuest(String guestToken, Long itemId, ClaimLostFoundItemRequest req) {
        GuestSessionResponse session = guestAuthService.verifyGuestSession(guestToken);
        Hotel hotel = findHotelByIdOrThrow(session.getHotelId());

        LostFoundItem item = itemRepository.findByIdAndHotel(itemId, hotel)
                .orElseThrow(() -> new ResourceNotFoundException("Found item not found with id: " + itemId));

        if (item.isSensitive()) {
            throw new IllegalArgumentException("Restricted items require in-person verification at Front Desk.");
        }
        if (item.isClaimed()) {
            throw new IllegalArgumentException("This item already has an active claim.");
        }

        String guestName = cleanOrDefault(session.getGuestName(), "Guest");
        String nowTime = LocalDateTime.now().format(TIME_FMT);
        String msg = req != null ? cleanOptional(req.getMessage()) : null;
        String claimRef = "CLM-" + session.getRoomNumber() + "-" + String.format("%04d", item.getId() % 10000);

        item.setClaimed(true);
        item.setClaimedRoom(session.getRoomNumber());
        item.setClaimedByName(guestName);
        item.setLifecycleStatus("Claim Pending Verification");
        itemRepository.save(item);

        LostFoundClaim claim = new LostFoundClaim();
        claim.setHotel(hotel);
        claim.setItem(item);
        claim.setItemName(item.getName());
        claim.setGuestName(guestName);
        claim.setRoomNumber(session.getRoomNumber());
        claim.setBookingRef(cleanOptional(session.getBookingRef()));
        claim.setClaimRef(claimRef);
        claim.setClaimMessage(msg);
        claim.setClaimedDate("Today, " + nowTime);
        claim.setStatus("pending_verification");
        claim.setIdType("Room Key & Photo ID Verification");

        LostFoundClaim savedClaim = claimRepository.save(claim);
        publishLostFoundUpdate(hotel.getId());
        return LostFoundClaimDto.fromEntity(savedClaim);
    }

    @Transactional
    public GuestLostReportDto createReportForGuest(String guestToken, CreateGuestLostReportRequest req) {
        GuestSessionResponse session = guestAuthService.verifyGuestSession(guestToken);
        Hotel hotel = findHotelByIdOrThrow(session.getHotelId());

        String itemName = cleanRequired(req.getItemName(), "Item name is required.");
        String description = cleanRequired(req.getDescription(), "Description is required.");
        String guestName = cleanOrDefault(session.getGuestName(), "Guest");

        LocalDateTime now = LocalDateTime.now();
        String nowTime = now.format(TIME_FMT);
        long suffix = Math.abs(System.currentTimeMillis() % 10000);
        String ref = "LF-" + session.getRoomNumber() + "-" + String.format("%04d", suffix);

        String lastLoc = cleanOrDefault(req.getLastLocation(), "Hotel Property");
        List<GuestLostReportDto.HistoryEntry> history = new ArrayList<>();
        history.add(new GuestLostReportDto.HistoryEntry(nowTime, "Reported", "Last seen: " + lastLoc));
        history.add(new GuestLostReportDto.HistoryEntry(nowTime, "Searching", "Searching property inventory"));

        GuestLostReport entity = new GuestLostReport();
        entity.setHotel(hotel);
        entity.setRef(ref);
        entity.setRoomNumber(session.getRoomNumber());
        entity.setGuestName(guestName);
        entity.setGuestPhone(cleanOptional(req.getGuestPhone()) != null ? cleanOptional(req.getGuestPhone()) : cleanOptional(session.getGuestPhone()));
        entity.setBookingRef(cleanOptional(session.getBookingRef()));
        entity.setItemName(itemName);
        entity.setCategory(cleanOrDefault(req.getCategory(), "Other Items"));
        entity.setDescription(description);
        entity.setDateLost(cleanOrDefault(req.getDateLost(), "Today"));
        entity.setTimeLost(cleanOptional(req.getTimeLost()));
        entity.setLastLocation(cleanOrDefault(req.getLastLocation(), "Hotel Property"));
        entity.setPhotoUrl(cleanOptional(req.getPhotoUrl()));
        entity.setAdditionalInfo(cleanOptional(req.getAdditionalInfo()));
        entity.setStatus("Reported");
        entity.setSubmittedAt("Today, " + nowTime);
        entity.setHistoryJson(writeHistoryJson(history));

        GuestLostReport savedReport = reportRepository.save(entity);
        notificationService.createNotification(hotel, null,
                session.isVip() ? "VIP_GUEST_LOST_FOUND" : "GUEST_LOST_FOUND",
                "Lost item report · Room " + session.getRoomNumber(), itemName,
                session.getRoomNumber(), guestName, "lostfound");
        publishLostFoundUpdate(hotel.getId());
        return GuestLostReportDto.fromEntity(savedReport);
    }

    // -------------------------------------------------------------------------
    // Front Desk / Hotel Staff operations (protected by @PreAuthorize tenantAuth)
    // -------------------------------------------------------------------------

    @Transactional(readOnly = true)
    public LostFoundOverviewResponse getOverviewForHotel(String slug) {
        Hotel hotel = findHotelBySlugOrThrow(slug);

        List<LostFoundItem> items = itemRepository.findByHotelOrderByCreatedAtDescIdDesc(hotel);
        long restrictedCount = items.stream()
                .filter(LostFoundItem::isSensitive)
                .filter(i -> !"Claimed".equalsIgnoreCase(i.getLifecycleStatus())
                        && !"Verified & Returned to Guest".equalsIgnoreCase(i.getLifecycleStatus())
                        && !"Archived".equalsIgnoreCase(i.getLifecycleStatus()))
                .count();

        List<LostFoundItemDto> itemDtos = items.stream()
                .map(i -> LostFoundItemDto.fromEntity(i, false))
                .toList();

        List<LostFoundClaimDto> claimDtos = claimRepository.findByHotelOrderByCreatedAtDescIdDesc(hotel)
                .stream()
                .map(LostFoundClaimDto::fromEntity)
                .toList();

        List<GuestLostReportDto> reportDtos = reportRepository.findByHotelOrderByCreatedAtDescIdDesc(hotel)
                .stream()
                .map(GuestLostReportDto::fromEntity)
                .toList();

        return new LostFoundOverviewResponse(itemDtos, claimDtos, reportDtos, restrictedCount);
    }

    @Transactional
    public LostFoundItemDto createItemForHotel(String slug, CreateLostFoundItemRequest req) {
        Hotel hotel = findHotelBySlugOrThrow(slug);
        String name = cleanRequired(req.getName(), "Item name is required.");
        String location = cleanRequired(req.getFoundLocation(), "Found location is required.");

        LostFoundItem item = new LostFoundItem();
        item.setHotel(hotel);
        item.setName(name);
        item.setCategory(cleanOrDefault(req.getCategory(), "Other"));
        item.setFoundLocation(location);
        item.setFoundDate(cleanOrDefault(req.getFoundDate(), LocalDateTime.now().format(DATE_FMT)));
        item.setSensitive(req.isSensitive());
        item.setPhoto(req.isSensitive() ? null : cleanOptional(req.getPhoto()));
        item.setLoggedBy(cleanOrDefault(req.getLoggedBy(), "Front Desk"));
        item.setLifecycleStatus("Unclaimed");
        item.setClaimed(false);

        LostFoundItem savedItem = itemRepository.save(item);
        publishLostFoundUpdate(hotel.getId());
        return LostFoundItemDto.fromEntity(savedItem, false);
    }

    @Transactional
    public LostFoundItemDto updateItemStatusForHotel(String slug, Long itemId, String rawStatus) {
        Hotel hotel = findHotelBySlugOrThrow(slug);
        LostFoundItem item = itemRepository.findByIdAndHotel(itemId, hotel)
                .orElseThrow(() -> new ResourceNotFoundException("Found item not found with id: " + itemId));

        String status = normalizeLifecycleStatus(rawStatus);
        item.setLifecycleStatus(status);
        if ("Unclaimed".equals(status) || "Logged / Published".equals(status)) {
            item.setClaimed(false);
            item.setClaimedRoom(null);
            item.setClaimedByName(null);
        } else if ("Claimed".equals(status) || "Verified & Returned to Guest".equals(status)) {
            item.setClaimed(true);
            claimRepository.findFirstByItemAndHotelOrderByCreatedAtDescIdDesc(item, hotel)
                    .ifPresent(claim -> {
                        claim.setStatus("released");
                        claimRepository.save(claim);
                    });
        }

        LostFoundItem savedItem = itemRepository.save(item);
        publishLostFoundUpdate(hotel.getId());
        return LostFoundItemDto.fromEntity(savedItem, false);
    }

    @Transactional
    public void deleteItemForHotel(String slug, Long itemId) {
        Hotel hotel = findHotelBySlugOrThrow(slug);
        LostFoundItem item = itemRepository.findByIdAndHotel(itemId, hotel)
                .orElseThrow(() -> new ResourceNotFoundException("Found item not found with id: " + itemId));
        itemRepository.delete(item);
        publishLostFoundUpdate(hotel.getId());
    }

    @Transactional
    public LostFoundClaimDto releaseClaimForHotel(String slug, Long claimId) {
        Hotel hotel = findHotelBySlugOrThrow(slug);
        LostFoundClaim claim = claimRepository.findByIdAndHotel(claimId, hotel)
                .orElseThrow(() -> new ResourceNotFoundException("Claim not found with id: " + claimId));

        claim.setStatus("released");
        LostFoundItem item = claim.getItem();
        if (item != null) {
            item.setClaimed(true);
            item.setLifecycleStatus("Claimed");
            itemRepository.save(item);
        }

        LostFoundClaim savedClaim = claimRepository.save(claim);
        publishLostFoundUpdate(hotel.getId());
        return LostFoundClaimDto.fromEntity(savedClaim);
    }

    @Transactional
    public GuestLostReportDto createReportForHotel(String slug, CreateHotelLostReportRequest req) {
        Hotel hotel = findHotelBySlugOrThrow(slug);

        String roomNumber = cleanRequired(req.getRoomNumber(), "Room number is required.");
        String guestName = cleanRequired(req.getGuestName(), "Guest name is required.");
        String itemName = cleanRequired(req.getItemName(), "Item name is required.");
        String description = cleanOrDefault(req.getDescription(), "Logged by Front Desk");
        String bookingRef = cleanOptional(req.getBookingRef());
        String guestPhone = cleanOptional(req.getGuestPhone());
        boolean isVip = false;

        // Bind to the live room record when available so bookingRef, phone, and VIP flag stay accurate
        // and the report appears directly inside the guest's portal history/timeline.
        if (roomRepository != null) {
            Room room = roomRepository.findByHotelAndRoomNumber(hotel, roomNumber).orElse(null);
            if (room != null) {
                if (bookingRef == null) {
                    bookingRef = cleanOptional(room.getBookingRef());
                }
                if (guestPhone == null) {
                    guestPhone = cleanOptional(room.getGuestPhone());
                }
                isVip = room.isVip();
            }
        }

        LocalDateTime now = LocalDateTime.now();
        String nowTime = now.format(TIME_FMT);
        long suffix = Math.abs(System.currentTimeMillis() % 10000);
        String ref = "LF-" + roomNumber + "-" + String.format("%04d", suffix);

        String lastLoc = cleanOrDefault(req.getLastLocation(), "Hotel Property");
        List<GuestLostReportDto.HistoryEntry> history = new ArrayList<>();
        history.add(new GuestLostReportDto.HistoryEntry(nowTime, "Reported", "Logged by Front Desk · Last seen: " + lastLoc));
        history.add(new GuestLostReportDto.HistoryEntry(nowTime, "Searching", "Searching property inventory"));

        GuestLostReport entity = new GuestLostReport();
        entity.setHotel(hotel);
        entity.setRef(ref);
        entity.setRoomNumber(roomNumber);
        entity.setGuestName(guestName);
        entity.setGuestPhone(guestPhone);
        entity.setBookingRef(bookingRef);
        entity.setItemName(itemName);
        entity.setCategory(cleanOrDefault(req.getCategory(), "Other Items"));
        entity.setDescription(description);
        entity.setDateLost(cleanOrDefault(req.getDateLost(), "Today"));
        entity.setTimeLost(cleanOptional(req.getTimeLost()));
        entity.setLastLocation(lastLoc);
        entity.setPhotoUrl(cleanOptional(req.getPhotoUrl()));
        entity.setStatus("Reported");
        entity.setSubmittedAt("Today, " + nowTime);
        entity.setHistoryJson(writeHistoryJson(history));

        GuestLostReport savedReport = reportRepository.save(entity);
        notificationService.createNotification(hotel, null,
                isVip ? "VIP_GUEST_LOST_FOUND" : "GUEST_LOST_FOUND",
                "Lost item report · Room " + roomNumber, itemName,
                roomNumber, guestName, "lostfound");
        publishLostFoundUpdate(hotel.getId());
        return GuestLostReportDto.fromEntity(savedReport);
    }

    @Transactional
    public GuestLostReportDto updateReportForHotel(String slug, Long reportId, UpdateGuestLostReportRequest req) {
        Hotel hotel = findHotelBySlugOrThrow(slug);
        GuestLostReport report = reportRepository.findByIdAndHotel(reportId, hotel)
                .orElseThrow(() -> new ResourceNotFoundException("Lost report not found with id: " + reportId));

        List<GuestLostReportDto.HistoryEntry> history = readHistoryJson(report.getHistoryJson());
        String nowTime = LocalDateTime.now().format(TIME_FMT);

        if (req.getStaffNotes() != null) {
            report.setStaffNotes(cleanOptional(req.getStaffNotes()));
        }
        if (req.getMatchedFoundItemId() != null) {
            report.setMatchedFoundItemId(req.getMatchedFoundItemId());
        }
        if (req.getStatus() != null && !req.getStatus().isBlank()) {
            String nextStatus = normalizeReportStatus(req.getStatus());
            report.setStatus(nextStatus);
            String note = req.getStaffNotes() != null && !req.getStaffNotes().isBlank()
                    ? req.getStaffNotes().trim()
                    : "Status updated by Front Desk";
            history.add(new GuestLostReportDto.HistoryEntry(nowTime, toTimelineStatus(nextStatus), note));
        } else if (req.getStaffNotes() != null && !req.getStaffNotes().isBlank()) {
            history.add(new GuestLostReportDto.HistoryEntry(nowTime, toTimelineStatus(report.getStatus()), req.getStaffNotes().trim()));
        }

        report.setHistoryJson(writeHistoryJson(history));
        GuestLostReport savedReport = reportRepository.save(report);
        publishLostFoundUpdate(hotel.getId());
        return GuestLostReportDto.fromEntity(savedReport);
    }

    @Transactional
    public void deleteReportForHotel(String slug, Long reportId) {
        Hotel hotel = findHotelBySlugOrThrow(slug);
        GuestLostReport report = reportRepository.findByIdAndHotel(reportId, hotel)
                .orElseThrow(() -> new ResourceNotFoundException("Lost report not found with id: " + reportId));
        reportRepository.delete(report);
        publishLostFoundUpdate(hotel.getId());
    }

    // -------------------------------------------------------------------------
    // Helpers
    // -------------------------------------------------------------------------

    private boolean belongsToGuestStay(String roomNumber, String bookingRef, GuestSessionResponse session) {
        if (roomNumber == null || !roomNumber.equalsIgnoreCase(session.getRoomNumber())) {
            return false;
        }
        String sessionRef = session.getBookingRef();
        if (bookingRef != null && !bookingRef.isBlank() && sessionRef != null && !sessionRef.isBlank()) {
            return bookingRef.equals(sessionRef);
        }
        return true;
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

    private String normalizeLifecycleStatus(String raw) {
        String trimmed = cleanRequired(raw, "Lifecycle status is required.");
        for (String valid : VALID_LIFECYCLE_STATUSES) {
            if (valid.equalsIgnoreCase(trimmed)) {
                return valid;
            }
        }
        throw new IllegalArgumentException("Invalid lifecycle status: " + raw);
    }

    private String normalizeReportStatus(String raw) {
        String trimmed = cleanRequired(raw, "Report status is required.");
        for (String valid : VALID_REPORT_STATUSES) {
            if (valid.equalsIgnoreCase(trimmed)) {
                return valid;
            }
        }
        throw new IllegalArgumentException("Invalid report status: " + raw);
    }

    private String toTimelineStatus(String status) {
        if ("Under Investigation".equalsIgnoreCase(status)) {
            return "Searching";
        }
        if ("Item Found".equalsIgnoreCase(status)
                || "Verification Pending".equalsIgnoreCase(status)
                || "Returned to Guest".equalsIgnoreCase(status)) {
            return "Item Found";
        }
        if ("Not Found".equalsIgnoreCase(status) || "Closed".equalsIgnoreCase(status)) {
            return "Not Found";
        }
        return "Reported";
    }

    private List<GuestLostReportDto.HistoryEntry> readHistoryJson(String json) {
        if (json == null || json.isBlank()) {
            return new ArrayList<>();
        }
        try {
            return MAPPER.readValue(json, new TypeReference<List<GuestLostReportDto.HistoryEntry>>() {});
        } catch (Exception ignored) {
            return new ArrayList<>();
        }
    }

    private String writeHistoryJson(List<GuestLostReportDto.HistoryEntry> history) {
        try {
            return MAPPER.writeValueAsString(history);
        } catch (Exception ignored) {
            return "[]";
        }
    }

    private String cleanRequired(String raw, String message) {
        if (raw == null || raw.isBlank()) {
            throw new IllegalArgumentException(message);
        }
        return raw.trim();
    }

    private String cleanOptional(String raw) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        return raw.trim();
    }

    private String cleanOrDefault(String raw, String fallback) {
        String cleaned = cleanOptional(raw);
        return cleaned != null ? cleaned : fallback;
    }
}
