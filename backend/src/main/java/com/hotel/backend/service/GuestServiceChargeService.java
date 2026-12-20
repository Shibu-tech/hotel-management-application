package com.hotel.backend.service;

import com.hotel.backend.dto.CreateGuestServiceChargeRequest;
import com.hotel.backend.dto.GuestServiceChargeDto;
import com.hotel.backend.dto.GuestSessionResponse;
import com.hotel.backend.exception.ResourceNotFoundException;
import com.hotel.backend.model.GuestServiceCharge;
import com.hotel.backend.model.Hotel;
import com.hotel.backend.model.Room;
import com.hotel.backend.repository.GuestServiceChargeRepository;
import com.hotel.backend.repository.HotelRepository;
import com.hotel.backend.repository.RoomRepository;
import com.hotel.backend.repository.VipGuestRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.List;

@Service
public class GuestServiceChargeService {

    private final GuestServiceChargeRepository chargeRepository;
    private final HotelRepository hotelRepository;
    private final RoomRepository roomRepository;
    private final VipGuestRepository vipGuestRepository;
    private final GuestAuthService guestAuthService;
    private final FrontDeskRealtimeService realtimeService;

    public GuestServiceChargeService(
            GuestServiceChargeRepository chargeRepository,
            HotelRepository hotelRepository,
            RoomRepository roomRepository,
            VipGuestRepository vipGuestRepository,
            GuestAuthService guestAuthService,
            FrontDeskRealtimeService realtimeService) {
        this.chargeRepository = chargeRepository;
        this.hotelRepository = hotelRepository;
        this.roomRepository = roomRepository;
        this.vipGuestRepository = vipGuestRepository;
        this.guestAuthService = guestAuthService;
        this.realtimeService = realtimeService;
    }

    @Transactional(readOnly = true)
    public List<GuestServiceChargeDto> getChargesForGuest(String guestToken) {
        GuestSessionResponse session = guestAuthService.verifyGuestSession(guestToken);
        String stayRef = session.getBookingRef();
        List<GuestServiceCharge> rows = (stayRef != null && !stayRef.isBlank())
                ? chargeRepository.findByHotelIdAndRoomNumberAndStayRefOrderByCreatedAtDescIdDesc(
                        session.getHotelId(), session.getRoomNumber(), stayRef)
                : chargeRepository.findByHotelIdAndRoomNumberOrderByCreatedAtDescIdDesc(
                        session.getHotelId(), session.getRoomNumber());

        return rows.stream()
                .map(c -> GuestServiceChargeDto.fromEntity(c, session.getFolioBalance()))
                .toList();
    }

    @Transactional
    public GuestServiceChargeDto addChargeForGuest(String guestToken, CreateGuestServiceChargeRequest request) {
        GuestSessionResponse session = guestAuthService.verifyGuestSession(guestToken);
        Hotel hotel = hotelRepository.findById(session.getHotelId())
                .orElseThrow(() -> new ResourceNotFoundException("Hotel not found with id: " + session.getHotelId()));
        Room room = roomRepository.findByHotelAndRoomNumber(hotel, session.getRoomNumber())
                .orElseThrow(() -> new ResourceNotFoundException("Room " + session.getRoomNumber() + " not found."));

        if (!room.isOccupied()) {
            throw new IllegalStateException("Room " + room.getRoomNumber() + " does not have an active stay.");
        }

        String stayRef = room.getBookingRef();
        String ref = request.reference() != null && !request.reference().isBlank()
                ? request.reference().trim()
                : null;
        if (ref != null && stayRef != null && !stayRef.isBlank()) {
            var existing = chargeRepository.findFirstByHotelIdAndRoomNumberAndStayRefAndReference(
                    hotel.getId(), room.getRoomNumber(), stayRef, ref);
            if (existing.isPresent()) {
                return GuestServiceChargeDto.fromEntity(existing.get(), room.getFolioBalance());
            }
        }

        BigDecimal chargeAmt = request.amount().setScale(2, RoundingMode.HALF_UP);
        BigDecimal parsedBalance = StayDurationHelper.parseMoney(room.getFolioBalance());
        BigDecimal currentBalance = parsedBalance != null ? parsedBalance : BigDecimal.ZERO;
        BigDecimal nextBalance = currentBalance.add(chargeAmt).setScale(2, RoundingMode.HALF_UP);
        String formattedBalance = StayDurationHelper.formatInr(nextBalance);

        room.setFolioBalance(formattedBalance);
        roomRepository.save(room);

        var vipMatches = vipGuestRepository.findByHotelAndRoomNumberAndStatusIn(
                hotel, room.getRoomNumber(), List.of("ACTIVE", "EXPECTED"));
        if (!vipMatches.isEmpty()) {
            vipMatches.forEach(vg -> vg.setFolioBalance(formattedBalance));
            vipGuestRepository.saveAll(vipMatches);
        }

        GuestServiceCharge entity = new GuestServiceCharge(
                hotel,
                room.getRoomNumber(),
                stayRef,
                ref,
                request.label().trim(),
                chargeAmt
        );
        GuestServiceCharge saved = chargeRepository.save(entity);
        realtimeService.publishHotelEventAfterCommit(hotel.getId(), "ROOM_UPDATED", null);
        return GuestServiceChargeDto.fromEntity(saved, formattedBalance);
    }
}
