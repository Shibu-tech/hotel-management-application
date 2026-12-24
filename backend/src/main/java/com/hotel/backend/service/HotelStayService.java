package com.hotel.backend.service;

import com.hotel.backend.dto.FolioPaymentDto;
import com.hotel.backend.dto.MoveStayRequest;
import com.hotel.backend.dto.RoomDto;
import com.hotel.backend.dto.RoomReservationDto;
import com.hotel.backend.dto.UpdateStayContactRequest;
import com.hotel.backend.dto.UpsertStayRequest;
import com.hotel.backend.dto.VerifyStayIdRequest;
import com.hotel.backend.exception.ResourceNotFoundException;
import com.hotel.backend.model.Floor;
import com.hotel.backend.model.FolioPayment;
import com.hotel.backend.model.GuestOrder;
import com.hotel.backend.model.Hotel;
import com.hotel.backend.model.MaintenanceIssue;
import com.hotel.backend.model.Department;
import com.hotel.backend.model.Role;
import com.hotel.backend.model.Room;
import com.hotel.backend.model.RoomReservation;
import com.hotel.backend.model.RoomServiceRequest;
import com.hotel.backend.model.RoomServiceRequest.Status;
import com.hotel.backend.model.RoomType;
import com.hotel.backend.model.User;
import com.hotel.backend.model.VipGuest;
import com.hotel.backend.repository.DepartmentRepository;
import com.hotel.backend.repository.FloorRepository;
import com.hotel.backend.repository.FolioPaymentRepository;
import com.hotel.backend.repository.GuestOrderRepository;
import com.hotel.backend.repository.GuestPortalSessionRepository;
import com.hotel.backend.repository.HotelRepository;
import com.hotel.backend.repository.MaintenanceIssueRepository;
import com.hotel.backend.repository.RoomRepository;
import com.hotel.backend.repository.RoomReservationRepository;
import com.hotel.backend.repository.RoomServiceRequestRepository;
import com.hotel.backend.repository.RoomTypeRepository;
import com.hotel.backend.repository.UserRepository;
import com.hotel.backend.repository.VipGuestRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.security.SecureRandom;
import java.util.Comparator;
import java.util.EnumSet;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.time.Instant;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.Locale;
import java.util.UUID;

/**
 * Manages persisted hotel stays on PostgreSQL Room records:
 * registering guest email/phone per room, check-in, room moves, and checkout access revocation.
 */
@Service
public class HotelStayService {

    private static final SecureRandom RANDOM = new SecureRandom();

    private final HotelRepository hotelRepository;
    private final RoomRepository roomRepository;
    private final RoomReservationRepository roomReservationRepository;
    private final FolioPaymentRepository folioPaymentRepository;
    private final FloorRepository floorRepository;
    private final RoomTypeRepository roomTypeRepository;
    private final RoomServiceRequestRepository roomServiceRequests;
    private final GuestOrderRepository guestOrderRepository;
    private final GuestPortalSessionRepository guestPortalSessionRepository;
    private final MaintenanceIssueRepository maintenanceIssueRepository;
    private final VipGuestRepository vipGuestRepository;
    private final DepartmentRepository departmentRepository;
    private final UserRepository userRepository;
    private final FrontDeskRealtimeService realtimeService;

    private static final Set<Status> OPEN_ROOM_SERVICE_STATUSES = EnumSet.of(
            Status.QUEUED, Status.ASSIGNED, Status.IN_PROGRESS, Status.ESCALATED, Status.UNDER_REVIEW);

    public HotelStayService(
            HotelRepository hotelRepository,
            RoomRepository roomRepository,
            RoomReservationRepository roomReservationRepository,
            FolioPaymentRepository folioPaymentRepository,
            FloorRepository floorRepository,
            RoomTypeRepository roomTypeRepository,
            RoomServiceRequestRepository roomServiceRequests,
            GuestOrderRepository guestOrderRepository,
            GuestPortalSessionRepository guestPortalSessionRepository,
            MaintenanceIssueRepository maintenanceIssueRepository,
            VipGuestRepository vipGuestRepository,
            DepartmentRepository departmentRepository,
            UserRepository userRepository,
            FrontDeskRealtimeService realtimeService) {
        this.hotelRepository = hotelRepository;
        this.roomRepository = roomRepository;
        this.roomReservationRepository = roomReservationRepository;
        this.folioPaymentRepository = folioPaymentRepository;
        this.floorRepository = floorRepository;
        this.roomTypeRepository = roomTypeRepository;
        this.roomServiceRequests = roomServiceRequests;
        this.guestOrderRepository = guestOrderRepository;
        this.guestPortalSessionRepository = guestPortalSessionRepository;
        this.maintenanceIssueRepository = maintenanceIssueRepository;
        this.vipGuestRepository = vipGuestRepository;
        this.departmentRepository = departmentRepository;
        this.userRepository = userRepository;
        this.realtimeService = realtimeService;
    }

    @Transactional
    public RoomDto upsertStay(String slug, UpsertStayRequest req) {
        Hotel hotel = findHotelOrThrow(slug);
        String roomNumber = req.getRoomNumber().trim();
        String guestName = req.getGuestName().trim();
        if (guestName.length() < 2) {
            throw new IllegalArgumentException("Guest name must be at least 2 characters.");
        }

        GuestContactHelper.ValidatedContact contact =
                GuestContactHelper.validateAndRequireAtLeastOne(req.getGuestEmail(), req.getGuestPhone());

        ensureNoContactConflict(hotel, roomNumber, contact);

        // Room type (fixed price): resolve from the requested type tag. Unknown tag -> 400.
        String requestedTypeTag = cleanOptional(req.getTypeTag());
        RoomType roomType = null;
        if (requestedTypeTag != null) {
            roomType = roomTypeRepository.findByHotelAndTagIgnoreCase(hotel, requestedTypeTag)
                    .orElseThrow(() -> new IllegalArgumentException(
                            "Room type '" + requestedTypeTag + "' is not defined for this hotel. Add it under Room Types first."));
            if (roomType.getPrice() == null || roomType.getPrice().signum() <= 0) {
                throw new IllegalStateException(
                        "Price is not set for room type '" + roomType.getName() + "'. Set a fixed price under Room Types first.");
            }
            // Always store the canonical type tag + name
            req.setTypeTag(roomType.getTag());
            req.setTypeFull(roomType.getName());
        }

        Room room = findOrProvisionRoom(hotel, roomNumber, req.getFloor(), req.getTypeTag(), req.getTypeFull());

        if (roomType != null && room.getTypeTag() != null && !room.getTypeTag().equalsIgnoreCase(roomType.getTag())) {
            throw new IllegalArgumentException("Room " + roomNumber + " is a '" + room.getTypeFull()
                    + "' room, not '" + roomType.getName() + "'. Pick a room of the selected type.");
        }
        if (roomType == null && room.getTypeTag() != null) {
            // Re-sync of an existing room without a type in the request: use the room's own type price
            roomType = roomTypeRepository.findByHotelAndTagIgnoreCase(hotel, room.getTypeTag()).orElse(null);
        }
        if (roomType != null && roomType.getMaxGuests() != null
                && req.getGuestsCount() != null && req.getGuestsCount() > roomType.getMaxGuests()) {
            throw new IllegalArgumentException(
                    "Guest count (" + req.getGuestsCount() + ") exceeds maximum occupancy of "
                            + roomType.getMaxGuests() + " for room type '" + roomType.getName() + "'.");
        }
        boolean hasExistingOccupant = (room.isOccupied() || "EXPECTED".equalsIgnoreCase(room.getBadgeStatus()))
                && room.getGuestName() != null && !room.getGuestName().isBlank();
        String requestedRef = req.getBookingRef() != null ? req.getBookingRef().trim() : "";
        boolean sameExistingStay = hasExistingOccupant
                && !requestedRef.isEmpty()
                && requestedRef.equals(room.getBookingRef());
        boolean isExpected = "arriving".equalsIgnoreCase(req.getCategory())
                || "expected".equalsIgnoreCase(req.getCategory());

        String rawCheckInStr = cleanOptional(req.getCheckInDate());
        String effectiveCheckInStr = (!isExpected && !sameExistingStay)
                ? LocalDate.now().format(DateTimeFormatter.ofPattern("dd MMM", Locale.ENGLISH))
                : rawCheckInStr;
        String effectiveCheckOutStr = cleanOptional(req.getCheckOutDate());
        LocalDate[] reqRange = resolveDateRange(effectiveCheckInStr, effectiveCheckOutStr, req.getNights());
        if (reqRange[0] != null && reqRange[1] != null && !reqRange[1].isAfter(reqRange[0])) {
            throw new IllegalArgumentException("Check-Out date must be after Check-In date (at least 1 night).");
        }

        // Enforce date-range overlap check across BOTH the room inline stay and room_reservations
        ensureNoDateOverlap(hotel, room, reqRange[0], reqRange[1], requestedRef.isEmpty() ? null : requestedRef);

        if (hasExistingOccupant && !sameExistingStay) {
            if (!isExpected && room.isOccupied()) {
                throw new IllegalStateException("Room " + roomNumber + " is currently occupied by " + room.getGuestName() + ".");
            }
            if (isExpected) {
                // Save as a non-overlapping scheduled reservation without blocking open date gaps
                int nights = StayDurationHelper.resolveNights(
                        req.getNights(), req.getDuration(), effectiveCheckInStr, effectiveCheckOutStr);
                String duration = cleanOptional(req.getDuration());
                if (duration == null) {
                    duration = StayDurationHelper.formatDuration(nights, 1);
                }
                String stayRef = !requestedRef.isEmpty() ? requestedRef : nextStayRef();
                String idDocTypeRes = cleanOptional(req.getIdDocType());
                String idDocNumRes = cleanOptional(req.getIdDocNumber());
                if (idDocNumRes != null && idDocTypeRes == null) {
                    throw new IllegalArgumentException("Select an ID type for the entered ID number.");
                }
                String folioStr = cleanOptional(req.getFolioBalance());
                if (roomType != null && roomType.getPrice() != null && roomType.getPrice().signum() > 0) {
                    folioStr = StayDurationHelper.formatInr(roomType.getPrice().multiply(BigDecimal.valueOf(nights)));
                }
                RoomReservation res = roomReservationRepository.findByHotelIdAndBookingRef(hotel.getId(), stayRef)
                        .orElseGet(RoomReservation::new);
                res.setHotel(hotel);
                res.setRoomNumber(roomNumber);
                res.setBookingRef(stayRef);
                res.setGuestName(guestName);
                res.setGuestEmail(contact.email());
                res.setGuestPhone(contact.phone());
                res.setTypeTag(req.getTypeTag() != null ? req.getTypeTag().trim() : room.getTypeTag());
                res.setTypeFull(req.getTypeFull() != null ? req.getTypeFull().trim() : room.getTypeFull());
                res.setCheckInDate(effectiveCheckInStr != null ? effectiveCheckInStr : LocalDate.now().toString());
                res.setCheckOutDate(effectiveCheckOutStr != null ? effectiveCheckOutStr : LocalDate.now().plusDays(1).toString());
                res.setNights(nights);
                res.setDuration(duration);
                res.setFolioBalance(folioStr);
                res.setIdDocType(idDocTypeRes);
                res.setIdDocNumber(idDocNumRes);
                res.setIdVerified(idDocTypeRes != null && idDocNumRes != null);
                res.setVip(req.isVip());
                res.setVipTier(req.isVip()
                        ? (cleanOptional(req.getVipTier()) != null ? cleanOptional(req.getVipTier()) : "VIP")
                        : null);
                res.setStatus("EXPECTED");
                roomReservationRepository.save(res);
                realtimeService.publishHotelEventAfterCommit(hotel.getId(), "STAY_UPDATED", null);
                RoomDto dto = RoomDto.fromEntity(room);
                dto.setBookingRef(stayRef);
                return dto;
            }
            // Incoming is Arrived (in_house) and the inline stay is a non-overlapping future EXPECTED booking:
            // preserve that future reservation inside room_reservations before checking in the walk-in guest!
            demoteInlineExpectedToReservation(hotel, room);
        }

        String idDocType = cleanOptional(req.getIdDocType());
        String idDocNumber = cleanOptional(req.getIdDocNumber());
        if (!isExpected && (idDocType == null || idDocNumber == null) && !room.isIdVerified()) {
            throw new IllegalArgumentException("Both ID type and ID number are required when checking in an Arrived guest.");
        }
        if (idDocNumber != null && idDocType == null) {
            throw new IllegalArgumentException("Select an ID type for the entered ID number.");
        }
        if (idDocType != null && idDocNumber != null) {
            room.setIdDocType(idDocType);
            room.setIdDocNumber(idDocNumber);
            room.setIdVerified(true);
        } else if (!sameExistingStay) {
            room.setIdDocType(idDocType);
            room.setIdDocNumber(null);
            room.setIdVerified(false);
        }

        room.setEarlyCheckIn(false);
        room.setEarlyCheckInFee(BigDecimal.ZERO);

        String stayRef = !requestedRef.isEmpty() ? requestedRef : nextStayRef();
        String readiness = (req.getReadiness() != null && !req.getReadiness().isBlank())
                ? req.getReadiness().trim().toLowerCase()
                : "ready";

        room.setOccupied(!isExpected);
        room.setBadgeStatus(isExpected ? "EXPECTED" : "OCCUPIED");
        room.setReadiness(isExpected ? readiness : "ready");
        if (!sameExistingStay) {
            room.setCleaningCategory(null);
            room.setCleanerAssigned(null);
            room.setDnd(false);
            room.setDndUntil(null);
            room.setDndDuration(null);
            room.setDndInstructions(null);
        }
        room.setGuestName(guestName);
        room.setGuestEmail(contact.email());
        room.setGuestPhone(contact.phone());
        if (!sameExistingStay) room.setRoomServiceStayId(null);
        room.setBookingRef(stayRef);
        String previousFolioDigits = (room.getFolioBalance() == null ? "0" : room.getFolioBalance()).replaceAll("[^0-9.]", "");
        BigDecimal previousFolioTotal = previousFolioDigits.isBlank() ? BigDecimal.ZERO : new BigDecimal(previousFolioDigits);
        int previousNights = StayDurationHelper.resolveNights(null, room.getDuration(), room.getCheckInDate(), room.getCheckOutDate());
        room.setCheckInDate(effectiveCheckInStr);
        room.setCheckOutDate(cleanOptional(req.getCheckOutDate()));
        // Folio: fixed room-type nightly price * nights from actual check-in date.
        if (req.getGuestsCount() != null && req.getGuestsCount() > 0) {
            room.setGuestsCount(req.getGuestsCount());
        }
        int nights = StayDurationHelper.resolveNights(
                req.getNights(), req.getDuration(), effectiveCheckInStr, req.getCheckOutDate());
        String duration = cleanOptional(req.getDuration());
        if (duration == null) {
            duration = StayDurationHelper.formatDuration(nights, room.getGuestsCount());
        }
        room.setDuration(duration);
        String requestedFolio = cleanOptional(req.getFolioBalance());
        if (roomType != null && roomType.getPrice() != null && roomType.getPrice().signum() > 0) {
            BigDecimal stayTariff = roomType.getPrice().multiply(BigDecimal.valueOf(nights));
            BigDecimal addOns = sameExistingStay
                    ? previousFolioTotal.subtract(roomType.getPrice().multiply(BigDecimal.valueOf(Math.max(previousNights, 0)))).max(BigDecimal.ZERO)
                    : BigDecimal.ZERO;
            room.setFolioBalance(StayDurationHelper.formatInr(stayTariff.add(addOns)));
        } else if (sameExistingStay && requestedFolio == null) {
            // Preserve manually managed folio totals when the room type has no configured nightly rate.
        } else {
            room.setFolioBalance(requestedFolio);
        }
        room.setVip(req.isVip());
        room.setVipTier(req.isVip()
                ? (cleanOptional(req.getVipTier()) != null ? cleanOptional(req.getVipTier()) : "VIP")
                : null);
        if (req.getTypeFull() != null && !req.getTypeFull().isBlank()) {
            room.setTypeFull(req.getTypeFull().trim());
        }
        if (req.getTypeTag() != null && !req.getTypeTag().isBlank()) {
            room.setTypeTag(req.getTypeTag().trim());
        }
        if (room.getPin() == null || room.getPin().isBlank()) {
            room.setPin(generateRandomPin());
        }

        Room saved = roomRepository.save(room);
        syncActiveVipRecords(hotel, saved, "ACTIVE", saved.getRoomNumber(), saved.getBookingRef());
        realtimeService.publishHotelEventAfterCommit(hotel.getId(), "STAY_UPDATED", null);
        return RoomDto.fromEntity(saved);
    }

    @Transactional
    public RoomDto checkInStay(String slug, String roomNumber) {
        return checkInStay(slug, roomNumber, null);
    }

    @Transactional
    public RoomDto checkInStay(String slug, String roomNumber, String stayRef) {
        Hotel hotel = findHotelOrThrow(slug);
        String cleanRoomNo = roomNumber != null ? roomNumber.trim() : "";
        Room room = roomRepository.findByHotelAndRoomNumber(hotel, cleanRoomNo)
                .orElseThrow(() -> new ResourceNotFoundException("Room " + cleanRoomNo + " not found."));

        // If checking in a reservation stored in room_reservations, promote it to the inline room stay.
        if (stayRef != null && !stayRef.isBlank()
                && (room.getBookingRef() == null || !stayRef.trim().equals(room.getBookingRef()))) {
            RoomReservation res = roomReservationRepository.findByHotelIdAndBookingRef(hotel.getId(), stayRef.trim())
                    .orElseThrow(() -> new ResourceNotFoundException("Reservation " + stayRef + " not found."));
            if (room.isOccupied() && room.getGuestName() != null && !room.getGuestName().isBlank()) {
                throw new IllegalStateException("Room " + cleanRoomNo + " is currently occupied by " + room.getGuestName() + ". Check them out first.");
            }
            if ("EXPECTED".equalsIgnoreCase(room.getBadgeStatus()) && room.getGuestName() != null && !room.getGuestName().isBlank()) {
                demoteInlineExpectedToReservation(hotel, room);
            }
            promoteReservationToRoom(hotel, room, res);
            roomReservationRepository.delete(res);
            Room saved = roomRepository.save(room);
            syncActiveVipRecords(hotel, saved, "ACTIVE", saved.getRoomNumber(), saved.getBookingRef());
            realtimeService.publishHotelEventAfterCommit(hotel.getId(), "STAY_UPDATED", null);
            return RoomDto.fromEntity(saved);
        }

        if (room.getGuestName() == null || room.getGuestName().isBlank()) {
            throw new IllegalStateException("No expected guest arrival registered for Room " + cleanRoomNo + ".");
        }

        LocalDate actualCheckIn = LocalDate.now();
        String formattedCheckIn = actualCheckIn.format(DateTimeFormatter.ofPattern("dd MMM", Locale.ENGLISH));
        room.setCheckInDate(formattedCheckIn);

        LocalDate checkOut = StayDurationHelper.parseFlexibleDate(room.getCheckOutDate());
        int nights = (checkOut != null && checkOut.isAfter(actualCheckIn))
                ? (int) Math.min(365, ChronoUnit.DAYS.between(actualCheckIn, checkOut))
                : 1;
        room.setDuration(StayDurationHelper.formatDuration(nights, room.getGuestsCount()));
        room.setEarlyCheckIn(false);
        room.setEarlyCheckInFee(BigDecimal.ZERO);

        if (room.getTypeTag() != null && !room.getTypeTag().isBlank()) {
            roomTypeRepository.findByHotelAndTagIgnoreCase(hotel, room.getTypeTag().trim())
                    .filter(rt -> rt.getPrice() != null && rt.getPrice().signum() > 0)
                    .ifPresent(rt -> room.setFolioBalance(
                            StayDurationHelper.formatInr(rt.getPrice().multiply(BigDecimal.valueOf(nights)))));
        }

        room.setOccupied(true);
        room.setReadiness("ready");
        room.setBadgeStatus("OCCUPIED");
        room.setCleaningCategory(null);
        room.setCleanerAssigned(null);
        if (room.getBookingRef() == null || room.getBookingRef().isBlank()) {
            room.setBookingRef(nextStayRef());
        }
        if (room.getPin() == null || room.getPin().isBlank()) {
            room.setPin(generateRandomPin());
        }

        Room saved = roomRepository.save(room);
        syncActiveVipRecords(hotel, saved, "ACTIVE", saved.getRoomNumber(), saved.getBookingRef());
        realtimeService.publishHotelEventAfterCommit(hotel.getId(), "STAY_UPDATED", null);
        return RoomDto.fromEntity(saved);
    }

    @Transactional
    public RoomDto checkOutStay(String slug, String roomNumber) {
        Hotel hotel = findHotelOrThrow(slug);
        return clearRoomStay(hotel, roomNumber);
    }

    @Transactional
    public RoomDto checkOutStayByHotelAndRoom(Hotel hotel, String roomNumber) {
        return clearRoomStay(hotel, roomNumber);
    }

    @Transactional
    public RoomDto moveStay(String slug, MoveStayRequest req) {
        Hotel hotel = findHotelOrThrow(slug);
        String fromNo = req.getFromRoomNumber().trim();
        String toNo = req.getToRoomNumber().trim();
        if (fromNo.equalsIgnoreCase(toNo)) {
            throw new IllegalArgumentException("Source and destination rooms must be different.");
        }

        Room source = roomRepository.findOneByHotelIdAndRoomNumber(hotel.getId(), fromNo).orElse(null);
        String guestName = source != null && source.getGuestName() != null ? source.getGuestName() : cleanOptional(req.getGuestName());
        String guestEmail = source != null && source.getGuestEmail() != null ? source.getGuestEmail() : GuestContactHelper.normalizeEmail(req.getGuestEmail());
        String guestPhone = source != null && source.getGuestPhone() != null ? source.getGuestPhone() : GuestContactHelper.normalizePhone(req.getGuestPhone());
        String checkInDate = source != null && source.getCheckInDate() != null ? source.getCheckInDate() : cleanOptional(req.getCheckInDate());
        String checkOutDate = source != null && source.getCheckOutDate() != null ? source.getCheckOutDate() : cleanOptional(req.getCheckOutDate());
        String duration = source != null && source.getDuration() != null ? source.getDuration() : cleanOptional(req.getDuration());
        boolean vip = (source != null && source.isVip()) || req.isVip();
        String folioBalance = source != null ? source.getFolioBalance() : null;
        String idDocType = source != null ? source.getIdDocType() : null;
        String idDocNumber = source != null ? source.getIdDocNumber() : null;
        boolean idVerified = source != null && source.isIdVerified();
        boolean earlyCheckIn = source != null && source.isEarlyCheckIn();
        BigDecimal earlyCheckInFee = source != null && source.getEarlyCheckInFee() != null ? source.getEarlyCheckInFee() : BigDecimal.ZERO;

        if (guestName == null || guestName.isBlank()) {
            throw new ResourceNotFoundException("No active guest stay found in Room " + fromNo + ".");
        }

        String requestedTypeTag = cleanOptional(req.getToTypeTag());
        RoomType destRoomType = requestedTypeTag != null
                ? roomTypeRepository.findByHotelAndTagIgnoreCase(hotel, requestedTypeTag)
                        .orElseThrow(() -> new IllegalArgumentException(
                                "Room type '" + requestedTypeTag + "' is not defined for this hotel."))
                : null;
        String resolvedTypeTag = destRoomType != null ? destRoomType.getTag() : requestedTypeTag;
        String resolvedTypeFull = destRoomType != null ? destRoomType.getName() : cleanOptional(req.getToTypeFull());

        Room dest = findOrProvisionRoom(hotel, toNo, req.getToFloor(), resolvedTypeTag, resolvedTypeFull);
        if (dest.isOccupied() && dest.getGuestName() != null && !dest.getGuestName().isBlank()) {
            throw new IllegalStateException("Destination Room " + toNo + " is already occupied.");
        }
        if (destRoomType != null && dest.getTypeTag() != null && !dest.getTypeTag().equalsIgnoreCase(destRoomType.getTag())) {
            throw new IllegalArgumentException("Room " + toNo + " is a '" + dest.getTypeFull()
                    + "' room, not '" + destRoomType.getName() + "'. Pick a room of the selected type.");
        }

        long cancelledMinor = 0;
        UUID billingStayId = source == null ? null : source.getRoomServiceStayId();
        // Clear source room access immediately (old bookingRef/contact wiped and PIN rotated)
        // Moving out of a room puts the vacated room directly under Required Inspection.
        if (source != null) {
            revokeGuestSessions(hotel.getId(), source.getRoomNumber(), source.getBookingRef());
            cancelledMinor = clearGuestFieldsAndMarkDirty(source);
            source.setReadiness("inspection_pending");
            source.setBadgeStatus("REQUIRED INSPECTION");
            source.setCleaningCategory(null);
            source.setCleanerAssigned(null);
            roomRepository.save(source);
            realtimeService.publishHotelEventAfterCommit(hotel.getId(), "ROOM_UPDATED", null);
        }

        // Assign fresh session ref on destination room so old room tokens remain unusable
        dest.setOccupied(true);
        dest.setReadiness("ready");
        dest.setBadgeStatus("OCCUPIED");
        dest.setCleaningCategory(null);
        dest.setCleanerAssigned(null);
        dest.setGuestName(guestName);
        dest.setGuestEmail(guestEmail);
        dest.setGuestPhone(guestPhone);
        dest.setBookingRef(nextStayRef());
        dest.setRoomServiceStayId(billingStayId);
        dest.setCheckInDate(checkInDate);
        dest.setCheckOutDate(checkOutDate);
        dest.setDuration(duration);
        dest.setVip(vip);
        if (vip) {
            dest.setVipTier("VIP");
        }
        dest.setFolioBalance(folioBalance);
        RoomServiceCatalog.adjustBalance(dest, -cancelledMinor);
        dest.setIdDocType(idDocType);
        dest.setIdDocNumber(idDocNumber);
        dest.setIdVerified(idVerified);
        dest.setEarlyCheckIn(earlyCheckIn);
        dest.setEarlyCheckInFee(earlyCheckInFee);
        if (resolvedTypeTag != null && !resolvedTypeTag.isBlank()) {
            dest.setTypeTag(resolvedTypeTag);
        }
        if (resolvedTypeFull != null && !resolvedTypeFull.isBlank()) {
            dest.setTypeFull(resolvedTypeFull);
        }
        dest.setPin(generateRandomPin());

        Room savedDest = roomRepository.save(dest);
        if (vip) {
            syncActiveVipRecords(hotel, savedDest, "ACTIVE", fromNo, savedDest.getBookingRef());
        }
        return RoomDto.fromEntity(savedDest);
    }

    /**
     * Permanently deletes every database record that belongs to one CHECKED-OUT stay: guest orders,
     * maintenance issues, VIP records, guest-portal sessions and closed room-service requests.
     * Refuses to run while that booking is still the room's active stay. Requests that are still open
     * (e.g. the Check-Out Deep Cleaning task) are kept so Housekeeping work is never disrupted.
     */
    @Transactional
    public void deleteCheckedOutStayRecords(String slug, String roomNumber, String stayRef) {
        Hotel hotel = findHotelOrThrow(slug);
        String cleanRoomNo = roomNumber != null ? roomNumber.trim() : "";
        String cleanRef = stayRef != null ? stayRef.trim() : "";
        if (cleanRoomNo.isEmpty()) {
            throw new IllegalArgumentException("Room number is required.");
        }
        if (cleanRef.isEmpty()) {
            return; // nothing in the database is keyed to this stay
        }

        Room room = roomRepository.findOneByHotelIdAndRoomNumber(hotel.getId(), cleanRoomNo).orElse(null);
        if (room != null && cleanRef.equals(room.getBookingRef())) {
            throw new IllegalStateException("This guest is still checked in. Only checked-out guests can be deleted.");
        }

        Long hotelId = hotel.getId();
        folioPaymentRepository.deleteByHotelIdAndStayRef(hotelId, cleanRef);
        guestPortalSessionRepository.deleteAll(
                guestPortalSessionRepository.findAllByHotelIdAndRoomNumberAndStayRef(hotelId, cleanRoomNo, cleanRef));
        guestOrderRepository.deleteAll(
                guestOrderRepository.findByHotelIdAndRoomNumberAndStayRef(hotelId, cleanRoomNo, cleanRef));
        maintenanceIssueRepository.deleteAll(
                maintenanceIssueRepository.findByHotelIdAndRoomNumberAndStayRef(hotelId, cleanRoomNo, cleanRef));
        vipGuestRepository.deleteAll(
                vipGuestRepository.findByHotelAndRoomNumberAndStayRef(hotel, cleanRoomNo, cleanRef));

        List<RoomServiceRequest> closedRequests = roomServiceRequests
                .findByHotelIdAndRoomNumberAndStayRefOrderByCreatedAtDesc(hotelId, cleanRoomNo, cleanRef)
                .stream()
                .filter(r -> !OPEN_ROOM_SERVICE_STATUSES.contains(r.getStatus()))
                .toList();
        roomServiceRequests.deleteAll(closedRequests);

        realtimeService.publishHotelEventAfterCommit(hotelId, "STAY_UPDATED", null);
    }

    private RoomDto clearRoomStay(Hotel hotel, String roomNumber) {
        String cleanRoomNo = roomNumber != null ? roomNumber.trim() : "";
        Room room = roomRepository.findOneByHotelIdAndRoomNumber(hotel.getId(), cleanRoomNo).orElse(null);
        if (room == null) {
            // Provision dirty vacant placeholder for seeded demo rooms not yet persisted in rooms table
            room = findOrProvisionRoom(hotel, cleanRoomNo, null, null, null);
        }
        boolean hadActiveGuest = room.isOccupied()
                || (room.getGuestName() != null && !room.getGuestName().isBlank());
        String previousStayRef = room.getBookingRef();
        revokeGuestSessions(hotel.getId(), room.getRoomNumber(), previousStayRef);
        clearGuestFieldsAndMarkDirty(room);
        if (hadActiveGuest) {
            createCheckoutDeepCleanTask(hotel, room, previousStayRef);
        }
        Room saved = roomRepository.save(room);
        syncActiveVipRecords(hotel, saved, "ACTIVE", saved.getRoomNumber(), saved.getBookingRef());
        realtimeService.publishHotelEventAfterCommit(hotel.getId(), "STAY_UPDATED", null);
        return RoomDto.fromEntity(saved);
    }

    /**
     * Front Desk checkout automatically flags the vacated room for Check-Out Deep Cleaning and
     * dispatches a Housekeeping deep-cleaning task assigned to the least busy active fulfiller.
     */
    private void createCheckoutDeepCleanTask(Hotel hotel, Room room, String previousStayRef) {
        room.setCleaningCategory("checkout");
        room.setCleanerAssigned(null);

        Department housekeeping = departmentRepository.findByHotelIdAndNameIgnoreCase(hotel.getId(), "Housekeeping")
                .filter(Department::isActive)
                .orElse(null);
        if (housekeeping == null) {
            return;
        }

        String stayRef = (previousStayRef != null && !previousStayRef.isBlank())
                ? previousStayRef
                : "CHECKOUT-" + room.getRoomNumber() + "-" + System.currentTimeMillis();

        RoomServiceRequest task = new RoomServiceRequest(
                UUID.randomUUID(),
                hotel.getId(),
                housekeeping.getId(),
                room.getRoomNumber(),
                stayRef,
                "Check-Out Deep Cleaning",
                "Guest checked out of Room " + room.getRoomNumber()
                        + ". Automatic deep-cleaning turnover required before the room can be marked Ready.",
                "Front Desk");

        User assignee = findLeastBusyHousekeepingFulfiller(hotel.getId(), housekeeping.getId());
        if (assignee != null) {
            task.assign(assignee.getId(), assignee.getFullName(), "System",
                    "Auto-assigned at checkout to the least busy Housekeeping fulfiller.");
            room.setCleanerAssigned(assignee.getFullName());
        }

        roomServiceRequests.saveAndFlush(task);
    }

    /** Picks the active Housekeeping FULFILLER with the fewest currently open (non-terminal) requests. */
    private User findLeastBusyHousekeepingFulfiller(Long hotelId, Long departmentId) {
        List<User> fulfillers = userRepository.findByHotelId(hotelId).stream()
                .filter(User::isActive)
                .filter(u -> u.getRole() == Role.FULFILLER)
                .filter(u -> u.getDepartment() != null && Objects.equals(u.getDepartment().getId(), departmentId))
                .toList();
        if (fulfillers.isEmpty()) {
            return null;
        }

        Map<Long, Long> openTaskCountByAssignee = new HashMap<>();
        for (RoomServiceRequest request : roomServiceRequests.findByHotelIdAndDepartmentIdOrderByCreatedAtDesc(hotelId, departmentId)) {
            if (request.getAssigneeId() != null && OPEN_ROOM_SERVICE_STATUSES.contains(request.getStatus())) {
                openTaskCountByAssignee.merge(request.getAssigneeId(), 1L, Long::sum);
            }
        }

        return fulfillers.stream()
                .min(Comparator.comparingLong(u -> openTaskCountByAssignee.getOrDefault(u.getId(), 0L)))
                .orElse(null);
    }

    private long clearGuestFieldsAndMarkDirty(Room room) {
        long cancelledMinor = 0;
        if (room.getBookingRef() != null) {
            var cancelled = roomServiceRequests.findByHotelIdAndRoomNumberAndStayRefAndStatusNotIn(
                            room.getHotel().getId(), room.getRoomNumber(), room.getBookingRef(),
                            List.of(Status.COMPLETED, Status.CANCELLED));
            for (RoomServiceRequest request : cancelled) {
                cancelledMinor += request.getChargeMinor();
                request.transition(Status.CANCELLED, "Stay ended", "Room access ended or moved.");
            }
        }
        // Archive guest portal order visibility while preserving complete order history in hotel DB
        if (room.getHotel() != null && room.getRoomNumber() != null) {
            List<GuestOrder> activeOrders = (room.getBookingRef() != null && !room.getBookingRef().isBlank())
                    ? guestOrderRepository.findByHotelIdAndRoomNumberAndStayRefAndActiveForGuestTrueOrderByCreatedAtDesc(
                            room.getHotel().getId(), room.getRoomNumber(), room.getBookingRef())
                    : guestOrderRepository.findByHotelIdAndRoomNumberAndActiveForGuestTrueOrderByCreatedAtDesc(
                            room.getHotel().getId(), room.getRoomNumber());
            if (!activeOrders.isEmpty()) {
                for (GuestOrder order : activeOrders) {
                    order.setActiveForGuest(false);
                }
                guestOrderRepository.saveAll(activeOrders);
                realtimeService.publishHotelEventAfterCommit(room.getHotel().getId(), "ORDER_UPDATED", null);
            }
            // Archive guest portal maintenance issue visibility while preserving records in DB
            List<MaintenanceIssue> activeIssues = (room.getBookingRef() != null && !room.getBookingRef().isBlank())
                    ? maintenanceIssueRepository.findByHotelIdAndRoomNumberAndStayRefAndActiveForGuestTrueOrderByCreatedAtDesc(
                            room.getHotel().getId(), room.getRoomNumber(), room.getBookingRef())
                    : maintenanceIssueRepository.findByHotelIdAndRoomNumberAndActiveForGuestTrueOrderByCreatedAtDesc(
                            room.getHotel().getId(), room.getRoomNumber());
            if (!activeIssues.isEmpty()) {
                for (MaintenanceIssue issue : activeIssues) {
                    issue.setActiveForGuest(false);
                }
                maintenanceIssueRepository.saveAll(activeIssues);
                realtimeService.publishHotelEventAfterCommit(room.getHotel().getId(), "MAINTENANCE_UPDATED", null);
            }
            // Mark matching active/expected VIP guest profile as checked out while preserving history
            List<VipGuest> activeVips = findMatchingVipGuests(room.getHotel(), room.getBookingRef(), room.getRoomNumber());
            if (!activeVips.isEmpty()) {
                for (VipGuest vg : activeVips) {
                    vg.setStatus("CHECKED_OUT");
                    if (room.getCheckOutDate() != null && !room.getCheckOutDate().isBlank()) {
                        vg.setCheckOutDate(room.getCheckOutDate());
                    }
                    if (room.getDuration() != null && !room.getDuration().isBlank()) {
                        vg.setDuration(room.getDuration());
                    }
                    if (room.getFolioBalance() != null && !room.getFolioBalance().isBlank()) {
                        vg.setFolioBalance(room.getFolioBalance());
                    }
                }
                vipGuestRepository.saveAll(activeVips);
            }
        }
        room.setOccupied(false);
        room.setReadiness("dirty");
        room.setBadgeStatus("CLEANING");
        room.setCleaningCategory(null);
        room.setCleanerAssigned(null);
        room.setDnd(false);
        room.setDndUntil(null);
        room.setDndDuration(null);
        room.setDndInstructions(null);
        room.setGuestName(null);
        room.setGuestPhone(null);
        room.setGuestEmail(null);
        room.setBookingRef(null);
        room.setRoomServiceStayId(null);
        room.setCheckInDate(null);
        room.setCheckOutDate(null);
        room.setDuration(null);
        room.setVip(false);
        room.setVipTier(null);
        room.setFolioBalance(null);
        room.setPreferences(null);
        room.setIdDocType(null);
        room.setIdDocNumber(null);
        room.setIdVerified(false);
        room.setEarlyCheckIn(false);
        room.setEarlyCheckInFee(BigDecimal.ZERO);
        room.setPin(generateRandomPin());
        return cancelledMinor;
    }

    private void revokeGuestSessions(Long hotelId, String roomNumber, String stayRef) {
        if (hotelId == null || roomNumber == null || stayRef == null || stayRef.isBlank()) return;
        List<com.hotel.backend.model.GuestPortalSession> sessions =
                guestPortalSessionRepository.findAllByHotelIdAndRoomNumberAndStayRefAndRevokedAtIsNull(
                        hotelId, roomNumber, stayRef);
        if (sessions.isEmpty()) return;
        Instant revokedAt = Instant.now();
        sessions.forEach(session -> session.revoke(revokedAt));
        guestPortalSessionRepository.saveAll(sessions);
    }

    @Transactional
    public RoomDto verifyStayId(String slug, String roomNumber, VerifyStayIdRequest req) {
        Hotel hotel = findHotelOrThrow(slug);
        String cleanRoomNo = roomNumber != null ? roomNumber.trim() : "";
        Room room = roomRepository.findByHotelAndRoomNumber(hotel, cleanRoomNo)
                .orElseThrow(() -> new ResourceNotFoundException("Room " + cleanRoomNo + " not found."));
        if (room.getGuestName() == null || room.getGuestName().isBlank()) {
            throw new IllegalStateException("No active guest stay found in Room " + cleanRoomNo + ".");
        }
        room.setIdDocType(req.getIdDocType().trim());
        room.setIdDocNumber(req.getIdDocNumber().trim());
        room.setIdVerified(true);
        Room saved = roomRepository.save(room);
        realtimeService.publishHotelEventAfterCommit(hotel.getId(), "STAY_UPDATED", null);
        return RoomDto.fromEntity(saved);
    }

    @Transactional
    public RoomDto updateStayContact(String slug, String roomNumber, UpdateStayContactRequest req) {
        Hotel hotel = findHotelOrThrow(slug);
        String cleanRoomNo = roomNumber != null ? roomNumber.trim() : "";
        Room room = roomRepository.findByHotelAndRoomNumber(hotel, cleanRoomNo)
                .orElseThrow(() -> new ResourceNotFoundException("Room " + cleanRoomNo + " not found."));
        boolean hasActiveStay = (room.isOccupied() || "EXPECTED".equalsIgnoreCase(room.getBadgeStatus()))
                && room.getGuestName() != null && !room.getGuestName().isBlank();
        if (!hasActiveStay) {
            throw new IllegalStateException("No active guest stay found in Room " + cleanRoomNo + ".");
        }
        GuestContactHelper.ValidatedContact contact = GuestContactHelper.validateAndRequireAtLeastOne(
                req != null ? req.getGuestEmail() : null,
                req != null ? req.getGuestPhone() : null);
        ensureNoContactConflict(hotel, cleanRoomNo, contact);
        room.setGuestEmail(contact.email());
        room.setGuestPhone(contact.phone());
        Room saved = roomRepository.save(room);
        syncActiveVipRecords(hotel, saved, null, cleanRoomNo, saved.getBookingRef());
        realtimeService.publishHotelEventAfterCommit(hotel.getId(), "STAY_UPDATED", null);
        return RoomDto.fromEntity(saved);
    }

    @Transactional(readOnly = true)
    public List<RoomReservationDto> listReservations(String slug) {
        Hotel hotel = findHotelOrThrow(slug);
        return roomReservationRepository
                .findByHotelIdAndStatusOrderByCreatedAtAsc(hotel.getId(), "EXPECTED")
                .stream()
                .map(RoomReservationDto::fromEntity)
                .toList();
    }

    @Transactional
    public void deleteReservation(String slug, String bookingRef) {
        Hotel hotel = findHotelOrThrow(slug);
        String cleanRef = bookingRef != null ? bookingRef.trim() : "";
        RoomReservation res = roomReservationRepository.findByHotelIdAndBookingRef(hotel.getId(), cleanRef)
                .orElseThrow(() -> new ResourceNotFoundException("Reservation " + cleanRef + " not found."));
        roomReservationRepository.delete(res);
        realtimeService.publishHotelEventAfterCommit(hotel.getId(), "STAY_UPDATED", null);
    }

    @Transactional(readOnly = true)
    public RoomReservationDto.RoomAvailabilityResponse getAvailability(
            String slug, String checkInStr, String checkOutStr) {
        Hotel hotel = findHotelOrThrow(slug);
        LocalDate[] reqRange = resolveDateRange(checkInStr, checkOutStr, null);
        LocalDate reqStart = reqRange[0];
        LocalDate reqEnd = reqRange[1];
        if (reqStart == null || reqEnd == null || !reqEnd.isAfter(reqStart)) {
            throw new IllegalArgumentException("Valid checkIn and checkOut dates are required (checkOut must be after checkIn).");
        }

        List<Room> rooms = roomRepository.findByHotelOrderByFloorAscRoomNumberAsc(hotel);
        List<RoomReservation> reservations =
                roomReservationRepository.findByHotelIdAndStatusOrderByCreatedAtAsc(hotel.getId(), "EXPECTED");
        Map<String, List<RoomReservation>> resByRoom = new HashMap<>();
        for (RoomReservation res : reservations) {
            resByRoom.computeIfAbsent(res.getRoomNumber(), k -> new java.util.ArrayList<>()).add(res);
        }

        List<String> availableRooms = new java.util.ArrayList<>();
        java.util.Set<String> availableTypeTags = new java.util.LinkedHashSet<>();
        for (Room r : rooms) {
            if ("out_of_order".equalsIgnoreCase(r.getReadiness())) continue;
            if (isRoomBlockedForRange(r, resByRoom.getOrDefault(r.getRoomNumber(), List.of()), reqStart, reqEnd, null)) {
                continue;
            }
            availableRooms.add(r.getRoomNumber());
            if (r.getTypeTag() != null && !r.getTypeTag().isBlank()) {
                availableTypeTags.add(r.getTypeTag().trim().toUpperCase(Locale.ROOT));
            }
        }
        return new RoomReservationDto.RoomAvailabilityResponse(
                reqStart.toString(), reqEnd.toString(), availableRooms, new java.util.ArrayList<>(availableTypeTags));
    }

    private boolean isRoomBlockedForRange(
            Room room,
            List<RoomReservation> reservations,
            LocalDate reqStart,
            LocalDate reqEnd,
            String excludeBookingRef) {
        boolean hasInlineStay = (room.isOccupied() || "EXPECTED".equalsIgnoreCase(room.getBadgeStatus()))
                && room.getGuestName() != null && !room.getGuestName().isBlank();
        if (hasInlineStay && (excludeBookingRef == null || !excludeBookingRef.equals(room.getBookingRef()))) {
            LocalDate[] inlineRange = resolveDateRange(room.getCheckInDate(), room.getCheckOutDate(),
                    StayDurationHelper.parseNightsFromDuration(room.getDuration()));
            if (inlineRange[0] == null || inlineRange[1] == null
                    || StayDurationHelper.datesOverlap(reqStart, reqEnd, inlineRange[0], inlineRange[1])) {
                return true;
            }
        }
        for (RoomReservation res : reservations) {
            if (excludeBookingRef != null && excludeBookingRef.equals(res.getBookingRef())) continue;
            LocalDate[] resRange = resolveDateRange(res.getCheckInDate(), res.getCheckOutDate(), res.getNights());
            if (resRange[0] == null || resRange[1] == null
                    || StayDurationHelper.datesOverlap(reqStart, reqEnd, resRange[0], resRange[1])) {
                return true;
            }
        }
        return false;
    }

    private void ensureNoDateOverlap(
            Hotel hotel, Room room, LocalDate reqStart, LocalDate reqEnd, String excludeBookingRef) {
        if (reqStart == null || reqEnd == null) return;
        List<RoomReservation> reservations = roomReservationRepository
                .findByHotelIdAndRoomNumberAndStatusOrderByCreatedAtAsc(hotel.getId(), room.getRoomNumber(), "EXPECTED");
        boolean hasInlineStay = (room.isOccupied() || "EXPECTED".equalsIgnoreCase(room.getBadgeStatus()))
                && room.getGuestName() != null && !room.getGuestName().isBlank();
        if (hasInlineStay && (excludeBookingRef == null || !excludeBookingRef.equals(room.getBookingRef()))) {
            LocalDate[] inlineRange = resolveDateRange(room.getCheckInDate(), room.getCheckOutDate(),
                    StayDurationHelper.parseNightsFromDuration(room.getDuration()));
            if (inlineRange[0] == null || inlineRange[1] == null
                    || StayDurationHelper.datesOverlap(reqStart, reqEnd, inlineRange[0], inlineRange[1])) {
                throw new IllegalStateException("Room " + room.getRoomNumber() + " is already booked for overlapping dates ("
                        + room.getCheckInDate() + " to " + room.getCheckOutDate() + ").");
            }
        }
        for (RoomReservation res : reservations) {
            if (excludeBookingRef != null && excludeBookingRef.equals(res.getBookingRef())) continue;
            LocalDate[] resRange = resolveDateRange(res.getCheckInDate(), res.getCheckOutDate(), res.getNights());
            if (resRange[0] == null || resRange[1] == null
                    || StayDurationHelper.datesOverlap(reqStart, reqEnd, resRange[0], resRange[1])) {
                throw new IllegalStateException("Room " + room.getRoomNumber() + " is already booked for overlapping dates ("
                        + res.getCheckInDate() + " to " + res.getCheckOutDate() + ").");
            }
        }
    }

    private void demoteInlineExpectedToReservation(Hotel hotel, Room room) {
        String ref = (room.getBookingRef() != null && !room.getBookingRef().isBlank())
                ? room.getBookingRef()
                : nextStayRef();
        RoomReservation res = roomReservationRepository.findByHotelIdAndBookingRef(hotel.getId(), ref)
                .orElseGet(RoomReservation::new);
        res.setHotel(hotel);
        res.setRoomNumber(room.getRoomNumber());
        res.setBookingRef(ref);
        res.setGuestName(room.getGuestName());
        res.setGuestEmail(room.getGuestEmail());
        res.setGuestPhone(room.getGuestPhone());
        res.setTypeTag(room.getTypeTag());
        res.setTypeFull(room.getTypeFull());
        res.setCheckInDate(room.getCheckInDate() != null ? room.getCheckInDate() : LocalDate.now().toString());
        res.setCheckOutDate(room.getCheckOutDate() != null ? room.getCheckOutDate() : LocalDate.now().plusDays(1).toString());
        res.setNights(StayDurationHelper.resolveNights(null, room.getDuration(), room.getCheckInDate(), room.getCheckOutDate()));
        res.setDuration(room.getDuration());
        res.setFolioBalance(room.getFolioBalance());
        res.setIdDocType(room.getIdDocType());
        res.setIdDocNumber(room.getIdDocNumber());
        res.setIdVerified(room.isIdVerified());
        res.setVip(room.isVip());
        res.setVipTier(room.getVipTier());
        res.setStatus("EXPECTED");
        roomReservationRepository.save(res);
    }

    private void promoteReservationToRoom(Hotel hotel, Room room, RoomReservation res) {
        LocalDate actualCheckIn = LocalDate.now();
        String formattedCheckIn = actualCheckIn.format(DateTimeFormatter.ofPattern("dd MMM", Locale.ENGLISH));
        LocalDate checkOut = StayDurationHelper.parseFlexibleDate(res.getCheckOutDate());
        int nights = (checkOut != null && checkOut.isAfter(actualCheckIn))
                ? (int) Math.min(365, ChronoUnit.DAYS.between(actualCheckIn, checkOut))
                : Math.max(1, res.getNights());
        room.setOccupied(true);
        room.setReadiness("ready");
        room.setBadgeStatus("OCCUPIED");
        room.setCleaningCategory(null);
        room.setCleanerAssigned(null);
        room.setGuestName(res.getGuestName());
        room.setGuestEmail(res.getGuestEmail());
        room.setGuestPhone(res.getGuestPhone());
        room.setBookingRef(res.getBookingRef());
        room.setRoomServiceStayId(null);
        room.setCheckInDate(formattedCheckIn);
        room.setCheckOutDate(res.getCheckOutDate());
        room.setDuration(StayDurationHelper.formatDuration(nights, room.getGuestsCount()));
        room.setIdDocType(res.getIdDocType());
        room.setIdDocNumber(res.getIdDocNumber());
        room.setIdVerified(res.isIdVerified());
        room.setVip(res.isVip());
        room.setVipTier(res.getVipTier());
        room.setEarlyCheckIn(false);
        room.setEarlyCheckInFee(BigDecimal.ZERO);
        if (room.getTypeTag() != null && !room.getTypeTag().isBlank()) {
            roomTypeRepository.findByHotelAndTagIgnoreCase(hotel, room.getTypeTag().trim())
                    .filter(rt -> rt.getPrice() != null && rt.getPrice().signum() > 0)
                    .ifPresent(rt -> room.setFolioBalance(
                            StayDurationHelper.formatInr(rt.getPrice().multiply(BigDecimal.valueOf(nights)))));
        } else {
            room.setFolioBalance(res.getFolioBalance());
        }
        if (room.getPin() == null || room.getPin().isBlank()) {
            room.setPin(generateRandomPin());
        }
    }

    private static LocalDate[] resolveDateRange(String checkInStr, String checkOutStr, Integer fallbackNights) {
        LocalDate in = StayDurationHelper.parseFlexibleDate(checkInStr);
        LocalDate out = StayDurationHelper.parseFlexibleDate(checkOutStr);
        if (in != null && out != null && out.isBefore(in) && checkOutStr != null && !checkOutStr.matches(".*\\d{4}.*")) {
            out = out.plusYears(1);
        }
        if (in != null && out == null && fallbackNights != null && fallbackNights > 0) {
            out = in.plusDays(fallbackNights);
        }
        return new LocalDate[]{in, out};
    }

    private void ensureNoContactConflict(Hotel hotel, String targetRoomNumber, GuestContactHelper.ValidatedContact contact) {
        List<Room> existingRooms = roomRepository.findByHotelOrderByFloorAscRoomNumberAsc(hotel);
        for (Room other : existingRooms) {
            if (other.getRoomNumber().equalsIgnoreCase(targetRoomNumber)) {
                continue;
            }
            boolean hasActiveStay = other.isOccupied() || "EXPECTED".equalsIgnoreCase(other.getBadgeStatus());
            if (!hasActiveStay) {
                continue;
            }
            if (contact.email() != null && GuestContactHelper.emailsMatch(other.getGuestEmail(), contact.email())) {
                throw new IllegalStateException(
                        "Email '" + contact.email() + "' is already registered to Room " + other.getRoomNumber() + ".");
            }
            if (contact.phone() != null && GuestContactHelper.phonesMatch(other.getGuestPhone(), contact.phone())) {
                throw new IllegalStateException(
                        "Phone number '" + contact.phone() + "' is already registered to Room " + other.getRoomNumber() + ".");
            }
        }
        for (RoomReservation res : roomReservationRepository.findByHotelIdAndStatusOrderByCreatedAtAsc(hotel.getId(), "EXPECTED")) {
            if (res.getRoomNumber().equalsIgnoreCase(targetRoomNumber)) {
                continue;
            }
            if (contact.email() != null && GuestContactHelper.emailsMatch(res.getGuestEmail(), contact.email())) {
                throw new IllegalStateException(
                        "Email '" + contact.email() + "' is already registered to Room " + res.getRoomNumber() + ".");
            }
            if (contact.phone() != null && GuestContactHelper.phonesMatch(res.getGuestPhone(), contact.phone())) {
                throw new IllegalStateException(
                        "Phone number '" + contact.phone() + "' is already registered to Room " + res.getRoomNumber() + ".");
            }
        }
    }

    private Room findOrProvisionRoom(
            Hotel hotel, String roomNumber, Integer floorOpt, String typeTag, String typeFull) {
        return roomRepository.findByHotelAndRoomNumber(hotel, roomNumber).orElseGet(() -> {
            int floorNo = (floorOpt != null && floorOpt > 0) ? floorOpt : inferFloorNumber(roomNumber);
            if (!floorRepository.existsByHotelAndFloorNumber(hotel, floorNo)) {
                floorRepository.save(Floor.builder()
                        .hotel(hotel)
                        .floorNumber(floorNo)
                        .name("FLOOR " + floorNo)
                        .wing("Floor " + floorNo + " Wing")
                        .build());
            }
            return Room.builder()
                    .hotel(hotel)
                    .roomNumber(roomNumber)
                    .floor(floorNo)
                    .typeTag(typeTag != null && !typeTag.isBlank() ? typeTag.trim() : "DLX")
                    .typeFull(typeFull != null && !typeFull.isBlank() ? typeFull.trim() : "Deluxe Room")
                    .readiness("ready")
                    .occupied(false)
                    .dnd(false)
                    .badgeStatus("READY")
                    .pin(generateRandomPin())
                    .vip(false)
                    .build();
        });
    }

    @Transactional
    public RoomDto updateFolioBalance(String slug, String roomNumber, String folioBalance) {
        Hotel hotel = findHotelOrThrow(slug);
        String cleanRoomNo = roomNumber != null ? roomNumber.trim() : "";
        Room room = roomRepository.findByHotelAndRoomNumber(hotel, cleanRoomNo)
                .orElseThrow(() -> new ResourceNotFoundException("Room " + cleanRoomNo + " not found."));
        room.setFolioBalance(cleanOptional(folioBalance));
        Room saved = roomRepository.save(room);
        syncActiveVipRecords(hotel, saved, null, cleanRoomNo, saved.getBookingRef());
        realtimeService.publishHotelEventAfterCommit(hotel.getId(), "ROOM_UPDATED", null);
        return RoomDto.fromEntity(saved);
    }

    @Transactional(readOnly = true)
    public List<FolioPaymentDto> listFolioPayments(String slug, String roomNumber, String stayRef) {
        Hotel hotel = findHotelOrThrow(slug);
        String cleanRoomNo = roomNumber != null ? roomNumber.trim() : "";
        String cleanRef = stayRef != null ? stayRef.trim() : "";
        List<FolioPayment> rows = !cleanRef.isEmpty()
                ? folioPaymentRepository.findByHotelIdAndRoomNumberAndStayRefOrderByCreatedAtAsc(hotel.getId(), cleanRoomNo, cleanRef)
                : folioPaymentRepository.findByHotelIdAndRoomNumberOrderByCreatedAtAsc(hotel.getId(), cleanRoomNo);
        return rows.stream().map(FolioPaymentDto::fromEntity).toList();
    }

    @Transactional
    public List<FolioPaymentDto> recordFolioPayment(
            String slug, String roomNumber, FolioPaymentDto.RecordFolioPaymentRequest req) {
        Hotel hotel = findHotelOrThrow(slug);
        String cleanRoomNo = roomNumber != null ? roomNumber.trim() : "";
        if (req == null || req.items() == null || req.items().isEmpty()) {
            throw new IllegalArgumentException("At least one bill item is required to record payment.");
        }
        String method = req.paymentMethod() != null ? req.paymentMethod().trim() : "";
        if (!"Cash".equals(method) && !"UPI".equals(method) && !"Cash + UPI".equals(method)) {
            throw new IllegalArgumentException("Payment method must be Cash, UPI, or Cash + UPI.");
        }
        String txnId = cleanOptional(req.upiTransactionId());
        if (("UPI".equals(method) || "Cash + UPI".equals(method)) && txnId == null) {
            throw new IllegalArgumentException("UPI Transaction ID is required for " + method + " payments.");
        }

        Room room = roomRepository.findByHotelAndRoomNumber(hotel, cleanRoomNo).orElse(null);
        String effectiveStayRef = cleanOptional(req.stayRef());
        if (effectiveStayRef == null && room != null) {
            effectiveStayRef = cleanOptional(room.getBookingRef());
        }

        BigDecimal totalAmount = BigDecimal.ZERO;
        for (FolioPaymentDto.PaymentItem item : req.items()) {
            if (item.amount() != null && item.amount().signum() > 0) {
                totalAmount = totalAmount.add(item.amount());
            }
        }
        if ("Cash + UPI".equals(method)) {
            if (req.cashAmount() == null || req.upiAmount() == null
                    || req.cashAmount().signum() <= 0 || req.upiAmount().signum() <= 0) {
                throw new IllegalArgumentException("Both Cash and UPI amounts must be greater than zero for split payments.");
            }
            if (req.cashAmount().add(req.upiAmount()).subtract(totalAmount).abs().compareTo(new BigDecimal("0.01")) > 0) {
                throw new IllegalArgumentException("Cash + UPI amounts must equal the selected payment total.");
            }
        }

        List<FolioPayment> saved = new java.util.ArrayList<>();
        for (FolioPaymentDto.PaymentItem item : req.items()) {
            if (item.label() == null || item.label().isBlank() || item.amount() == null || item.amount().signum() <= 0) {
                continue;
            }
            FolioPayment p = new FolioPayment();
            p.setHotel(hotel);
            p.setRoomNumber(cleanRoomNo);
            p.setStayRef(effectiveStayRef);
            p.setItemLabel(item.label().trim());
            p.setAmount(item.amount().setScale(2, RoundingMode.HALF_UP));
            p.setPaymentMethod(method);
            p.setCashAmount(req.cashAmount() != null ? req.cashAmount().setScale(2, RoundingMode.HALF_UP) : null);
            p.setUpiAmount(req.upiAmount() != null ? req.upiAmount().setScale(2, RoundingMode.HALF_UP) : null);
            p.setUpiTransactionId(txnId);
            p.setPaidAtLabel(cleanOptional(req.paidAtLabel()));
            saved.add(folioPaymentRepository.save(p));
        }

        if (room != null && req.nextFolioBalance() != null && !req.nextFolioBalance().isBlank()) {
            room.setFolioBalance(req.nextFolioBalance().trim());
            roomRepository.save(room);
            syncActiveVipRecords(hotel, room, null, cleanRoomNo, room.getBookingRef());
        }
        realtimeService.publishHotelEventAfterCommit(hotel.getId(), "ROOM_UPDATED", null);
        return saved.stream().map(FolioPaymentDto::fromEntity).toList();
    }

    private List<VipGuest> findMatchingVipGuests(Hotel hotel, String stayRef, String roomNumber) {
        if (hotel == null) return List.of();
        if (stayRef != null && !stayRef.isBlank()) {
            var byRef = vipGuestRepository.findFirstByHotelAndStayRefOrderByCreatedAtDesc(hotel, stayRef);
            if (byRef.isPresent() && !"CHECKED_OUT".equalsIgnoreCase(byRef.get().getStatus())) {
                return List.of(byRef.get());
            }
        }
        if (roomNumber != null && !roomNumber.isBlank()) {
            return vipGuestRepository.findByHotelAndRoomNumberAndStatusIn(
                    hotel, roomNumber, List.of("ACTIVE", "EXPECTED"));
        }
        return List.of();
    }

    private void syncActiveVipRecords(Hotel hotel, Room room, String newStatus, String lookupRoomNo, String newStayRef) {
        if (hotel == null || room == null) return;
        List<VipGuest> matches = findMatchingVipGuests(hotel, room.getBookingRef(), lookupRoomNo);
        if (matches.isEmpty() && newStayRef != null && !newStayRef.equals(room.getBookingRef())) {
            matches = vipGuestRepository.findByHotelAndRoomNumberAndStatusIn(
                    hotel, lookupRoomNo, List.of("ACTIVE", "EXPECTED"));
        }
        if (matches.isEmpty()) return;
        for (VipGuest vg : matches) {
            if (newStatus != null) vg.setStatus(newStatus);
            vg.setRoomNumber(room.getRoomNumber());
            vg.setTypeTag(room.getTypeTag());
            vg.setTypeFull(room.getTypeFull());
            if (newStayRef != null && !newStayRef.isBlank()) vg.setStayRef(newStayRef);
            vg.setGuestEmail(room.getGuestEmail());
            vg.setGuestPhone(room.getGuestPhone());
            vg.setCheckInDate(room.getCheckInDate());
            vg.setCheckOutDate(room.getCheckOutDate());
            vg.setDuration(room.getDuration());
            vg.setFolioBalance(room.getFolioBalance());
        }
        vipGuestRepository.saveAll(matches);
    }

    private Hotel findHotelOrThrow(String slug) {
        if (slug == null || slug.isBlank()) {
            throw new ResourceNotFoundException("Hotel slug is required.");
        }
        return hotelRepository.findBySlug(slug.trim().toLowerCase())
                .orElseThrow(() -> new ResourceNotFoundException("Hotel not found with slug: " + slug));
    }

    private static int inferFloorNumber(String roomNumber) {
        if (roomNumber != null && !roomNumber.isBlank()) {
            String digits = roomNumber.replaceAll("\\D", "");
            if (digits.length() >= 3) {
                try {
                    int f = Integer.parseInt(digits.substring(0, digits.length() - 2));
                    if (f > 0) return f;
                } catch (NumberFormatException ignored) {}
            }
            if (!digits.isEmpty()) {
                try {
                    int first = Integer.parseInt(digits.substring(0, 1));
                    if (first > 0) return first;
                } catch (NumberFormatException ignored) {}
            }
        }
        return 1;
    }

    private static String formatInr(BigDecimal amount) {
        return "\u20B9" + amount.setScale(2, RoundingMode.HALF_UP).toPlainString();
    }

    private static String nextStayRef() {
        return "STAY-" + UUID.randomUUID().toString().replace("-", "").substring(0, 8).toUpperCase();
    }

    private static String generateRandomPin() {
        return (1000 + RANDOM.nextInt(9000)) + "#";
    }

    private static String cleanOptional(String s) {
        return (s != null && !s.isBlank()) ? s.trim() : null;
    }
}
