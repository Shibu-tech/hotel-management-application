package com.hotel.backend.service;

import com.hotel.backend.dto.GuestLoginRequest;
import com.hotel.backend.dto.GuestSessionResponse;
import com.hotel.backend.exception.ResourceNotFoundException;
import com.hotel.backend.exception.TooManyRequestsException;
import com.hotel.backend.model.Hotel;
import com.hotel.backend.model.GuestPortalSession;
import com.hotel.backend.model.Room;
import com.hotel.backend.model.RoomType;
import com.hotel.backend.repository.HotelRepository;
import com.hotel.backend.repository.GuestPortalSessionRepository;
import com.hotel.backend.repository.RoomRepository;
import com.hotel.backend.repository.RoomTypeRepository;
import com.hotel.backend.security.JwtUtil;
import com.hotel.backend.security.LoginRateLimiter;
import io.jsonwebtoken.Claims;
import io.jsonwebtoken.JwtException;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.UUID;

/**
 * Passwordless QR Guest Portal authentication using registered email or phone number.
 * Strictly binds each session to an active occupied room stay and immediately revokes access on checkout.
 */
@Service
public class GuestAuthService {

    public record GuestLoginResult(GuestSessionResponse session, String token, long lifetimeMs) {}

    private final HotelRepository hotelRepository;
    private final RoomRepository roomRepository;
    private final RoomTypeRepository roomTypeRepository;
    private final HotelStayService hotelStayService;
    private final JwtUtil jwtUtil;
    private final LoginRateLimiter rateLimiter;
    private final GuestPortalSessionRepository guestSessionRepository;

    public GuestAuthService(
            HotelRepository hotelRepository,
            RoomRepository roomRepository,
            RoomTypeRepository roomTypeRepository,
            HotelStayService hotelStayService,
            JwtUtil jwtUtil,
            LoginRateLimiter rateLimiter,
            GuestPortalSessionRepository guestSessionRepository) {
        this.hotelRepository = hotelRepository;
        this.roomRepository = roomRepository;
        this.roomTypeRepository = roomTypeRepository;
        this.hotelStayService = hotelStayService;
        this.jwtUtil = jwtUtil;
        this.rateLimiter = rateLimiter;
        this.guestSessionRepository = guestSessionRepository;
    }

    @Transactional(noRollbackFor = {BadCredentialsException.class, AccessDeniedException.class})
    public GuestLoginResult loginWithIdentifier(GuestLoginRequest request, String clientIp) {
        String rawIdentifier = request.getIdentifier() != null ? request.getIdentifier().trim() : "";
        if (rawIdentifier.isEmpty()) {
            throw new IllegalArgumentException("Please enter your registered email address or phone number.");
        }

        String ipKey = "guest-ip:" + (clientIp != null ? clientIp : "unknown");
        if (!rateLimiter.isAllowed(ipKey)) {
            throw new TooManyRequestsException("Too many verification attempts. Please wait a moment before trying again.");
        }

        Hotel hotel = hotelRepository.findById(request.getHotelId())
                .orElseThrow(() -> new ResourceNotFoundException("Hotel not found with id: " + request.getHotelId()));
        if (!hotel.isActive()) {
            throw new AccessDeniedException("This hotel property is currently inactive.");
        }

        boolean isEmailLookup = rawIdentifier.contains("@");
        String normalizedEmail = isEmailLookup ? GuestContactHelper.normalizeEmail(rawIdentifier) : null;
        String normalizedPhone = !isEmailLookup ? GuestContactHelper.normalizePhone(rawIdentifier) : null;
        String canonicalSubject = isEmailLookup ? normalizedEmail : GuestContactHelper.extractDigits(normalizedPhone);
        if (!rateLimiter.isAllowed("guest-id:" + canonicalSubject)) {
            throw new TooManyRequestsException("Too many verification attempts. Please wait a moment before trying again.");
        }

        String requestedRoom = request.getRoomNumber() == null ? null : request.getRoomNumber().trim();
        boolean roomSpecified = requestedRoom != null && !requestedRoom.isEmpty();

        Room matchedActiveRoom;
        if (roomSpecified) {
            matchedActiveRoom = roomRepository.findByHotelAndRoomNumber(hotel, requestedRoom)
                    .filter(Room::isOccupied)
                    .filter(r -> matchesContact(r, isEmailLookup, normalizedEmail, normalizedPhone))
                    .orElse(null);
        } else {
            matchedActiveRoom = roomRepository.findByHotelOrderByFloorAscRoomNumberAsc(hotel).stream()
                    .filter(Room::isOccupied)
                    .filter(r -> matchesContact(r, isEmailLookup, normalizedEmail, normalizedPhone))
                    .findFirst()
                    .orElse(null);
        }

        if (matchedActiveRoom != null) {
            if (matchedActiveRoom.getBookingRef() == null || matchedActiveRoom.getBookingRef().isBlank()) {
                matchedActiveRoom.setBookingRef("STAY-" + UUID.randomUUID().toString().replace("-", "").substring(0, 8).toUpperCase());
                matchedActiveRoom = roomRepository.save(matchedActiveRoom);
            }
            String jti = UUID.randomUUID().toString();
            long lifetimeMs = computeSessionLifetimeMs(matchedActiveRoom);
            Instant expiresAt = Instant.now().plusMillis(lifetimeMs);
            String token = jwtUtil.generateGuestToken(hotel, matchedActiveRoom, canonicalSubject, jti, lifetimeMs);
            guestSessionRepository.save(new GuestPortalSession(
                    jti, hotel.getId(), matchedActiveRoom.getRoomNumber(), matchedActiveRoom.getBookingRef(), expiresAt));
            return new GuestLoginResult(toSessionResponse(hotel, matchedActiveRoom), token, lifetimeMs);
        }

        // Provide clear feedback when a reservation is registered for arrival but Front Desk hasn't checked them in yet
        Room matchedExpectedRoom;
        if (roomSpecified) {
            matchedExpectedRoom = roomRepository.findByHotelAndRoomNumber(hotel, requestedRoom)
                    .filter(r -> !r.isOccupied() && "EXPECTED".equalsIgnoreCase(r.getBadgeStatus()))
                    .filter(r -> matchesContact(r, isEmailLookup, normalizedEmail, normalizedPhone))
                    .orElse(null);
        } else {
            matchedExpectedRoom = roomRepository.findByHotelOrderByFloorAscRoomNumberAsc(hotel).stream()
                    .filter(r -> !r.isOccupied() && "EXPECTED".equalsIgnoreCase(r.getBadgeStatus()))
                    .filter(r -> matchesContact(r, isEmailLookup, normalizedEmail, normalizedPhone))
                    .findFirst()
                    .orElse(null);
        }

        if (matchedExpectedRoom != null) {
            throw new AccessDeniedException(
                    "Your stay for Room " + matchedExpectedRoom.getRoomNumber()
                            + " is registered as arriving. Please ask Front Desk to complete check-in to unlock your room portal.");
        }

        throw new BadCredentialsException(
                "No active stay found for that email or phone number at " + hotel.getName()
                        + ". Please verify your details with Front Desk.");
    }

    @Transactional(readOnly = true)
    public GuestSessionResponse verifyGuestSession(String token) {
        if (token == null || token.isBlank()) {
            throw new BadCredentialsException("No active guest session found.");
        }

        Claims claims;
        try {
            claims = jwtUtil.extractAllClaims(token);
        } catch (JwtException | IllegalArgumentException ex) {
            throw new BadCredentialsException("Invalid or expired guest session.");
        }

        if (!jwtUtil.isGuestToken(claims)) {
            throw new BadCredentialsException("Invalid guest session token.");
        }

        Number hotelIdNum = claims.get("hotelId", Number.class);
        String roomNumber = claims.get("roomNumber", String.class);
        String stayRef = claims.get("stayRef", String.class);
        String jti = claims.get("jti", String.class);
        String subjectIdentifier = claims.getSubject();

        if (hotelIdNum == null || roomNumber == null || roomNumber.isBlank()
                || stayRef == null || stayRef.isBlank() || subjectIdentifier == null
                || jti == null || jti.isBlank()) {
            throw new BadCredentialsException("Incomplete guest session.");
        }

        GuestPortalSession guestSession = guestSessionRepository.findById(jti)
                .orElseThrow(() -> new BadCredentialsException("Guest session has been revoked."));
        if (!guestSession.isActiveAt(Instant.now())
                || !guestSession.matches(hotelIdNum.longValue(), roomNumber, stayRef)) {
            throw new BadCredentialsException("Guest session has expired or been revoked.");
        }

        Hotel hotel = hotelRepository.findById(hotelIdNum.longValue())
                .orElseThrow(() -> new BadCredentialsException("Hotel property no longer exists."));
        if (!hotel.isActive()) {
            throw new BadCredentialsException("Hotel property is currently inactive.");
        }

        Room room = roomRepository.findByHotelAndRoomNumber(hotel, roomNumber)
                .orElseThrow(() -> new BadCredentialsException("Room session no longer exists."));

        // Immediate revocation on check-out or room move
        boolean stillCheckedIn = room.isOccupied()
                && room.getBookingRef() != null
                && stayRef.equals(room.getBookingRef());

        if (!stillCheckedIn) {
            throw new BadCredentialsException("Your stay has ended. Room portal access has been revoked.");
        }

        boolean isEmailSubject = subjectIdentifier.contains("@");
        boolean contactStillRegistered = isEmailSubject
                ? GuestContactHelper.emailsMatch(room.getGuestEmail(), subjectIdentifier)
                : GuestContactHelper.phonesMatch(room.getGuestPhone(), subjectIdentifier);

        if (!contactStillRegistered) {
            throw new BadCredentialsException("Guest room access credentials have been revoked.");
        }

        return toSessionResponse(hotel, room);
    }

    @Transactional
    public void checkoutCurrentGuestSession(String token) {
        GuestSessionResponse session = verifyGuestSession(token);
        Hotel hotel = hotelRepository.findById(session.getHotelId())
                .orElseThrow(() -> new ResourceNotFoundException("Hotel not found."));
        hotelStayService.checkOutStayByHotelAndRoom(hotel, session.getRoomNumber());
    }

    @Transactional
    public void revokeGuestSession(String token) {
        if (token == null || token.isBlank()) return;
        try {
            Claims claims = jwtUtil.extractAllClaims(token);
            if (!jwtUtil.isGuestToken(claims)) return;
            String jti = claims.get("jti", String.class);
            if (jti == null || jti.isBlank()) return;
            guestSessionRepository.findById(jti).ifPresent(session -> session.revoke(Instant.now()));
        } catch (JwtException | IllegalArgumentException ignored) {
            // Always allow the controller to clear an invalid or expired browser cookie.
        }
    }

    public long getSessionLifetimeMs() {
        return jwtUtil.getGuestExpirationMs();
    }

    private long computeSessionLifetimeMs(Room room) {
        long minMs = jwtUtil.getGuestExpirationMs(); // 30 days minimum
        long maxMs = 365L * 24L * 60L * 60L * 1000L;
        if (room == null) {
            return minMs;
        }
        int nights = StayDurationHelper.resolveNights(
                null, room.getDuration(), room.getCheckInDate(), room.getCheckOutDate());
        long stayDays = Math.max(0L, nights) + 2L;
        if (room.getCheckOutDate() != null && !room.getCheckOutDate().isBlank()) {
            try {
                LocalDate checkout = LocalDate.parse(room.getCheckOutDate().trim());
                long daysUntilCheckout = ChronoUnit.DAYS.between(LocalDate.now(), checkout) + 2L;
                if (daysUntilCheckout > stayDays) {
                    stayDays = daysUntilCheckout;
                }
            } catch (Exception ignored) {
                // Non-ISO formatted date; nights-based duration already covers it.
            }
        }
        long computedMs = stayDays * 24L * 60L * 60L * 1000L;
        return Math.min(maxMs, Math.max(minMs, computedMs));
    }

    private boolean matchesContact(Room room, boolean isEmailLookup, String normalizedEmail, String normalizedPhone) {
        if (isEmailLookup) {
            return GuestContactHelper.emailsMatch(room.getGuestEmail(), normalizedEmail);
        }
        return GuestContactHelper.phonesMatch(room.getGuestPhone(), normalizedPhone);
    }

    private GuestSessionResponse toSessionResponse(Hotel hotel, Room room) {
        String encodedRoom = URLEncoder.encode(room.getRoomNumber(), StandardCharsets.UTF_8);
        String redirectUrl = "/hotel/" + hotel.getSlug() + "/guest?room=" + encodedRoom;
        RoomType roomType = (room.getTypeTag() != null && !room.getTypeTag().isBlank())
                ? roomTypeRepository.findByHotelAndTagIgnoreCase(hotel, room.getTypeTag()).orElse(null)
                : null;
        java.math.BigDecimal roomPrice = roomType != null && roomType.getPrice() != null
                ? roomType.getPrice()
                : null;
        int nights = StayDurationHelper.resolveNights(
                null, room.getDuration(), room.getCheckInDate(), room.getCheckOutDate());
        java.math.BigDecimal stayTariff = roomPrice != null
                ? roomPrice.multiply(java.math.BigDecimal.valueOf(nights))
                : null;
        return GuestSessionResponse.builder()
                .hotelId(hotel.getId())
                .hotelName(hotel.getName())
                .hotelSlug(hotel.getSlug())
                .hotelLogo(hotel.getLogoUrl())
                .roomNumber(room.getRoomNumber())
                .roomType(room.getTypeFull())
                .guestName(room.getGuestName())
                .guestEmail(room.getGuestEmail())
                .guestPhone(room.getGuestPhone())
                .checkInDate(room.getCheckInDate())
                .checkOutDate(room.getCheckOutDate())
                .bookingRef(room.getBookingRef())
                .vip(room.isVip())
                .redirectUrl(redirectUrl)
                .folioBalance(room.getFolioBalance())
                .earlyCheckIn(room.isEarlyCheckIn())
                .earlyCheckInFee(room.getEarlyCheckInFee())
                .idDocType(room.getIdDocType())
                .idDocNumber(room.getIdDocNumber())
                .roomPrice(roomPrice)
                .nights(nights)
                .stayTariff(stayTariff)
                .build();
    }
}
