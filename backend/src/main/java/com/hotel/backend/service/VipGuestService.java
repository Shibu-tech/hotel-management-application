package com.hotel.backend.service;

import com.hotel.backend.dto.RegisterVipGuestRequest;
import com.hotel.backend.dto.RoomDto;
import com.hotel.backend.dto.UpsertStayRequest;
import com.hotel.backend.dto.VipGuestDto;
import com.hotel.backend.exception.ResourceNotFoundException;
import com.hotel.backend.model.Hotel;
import com.hotel.backend.model.Room;
import com.hotel.backend.model.VipGuest;
import com.hotel.backend.repository.HotelRepository;
import com.hotel.backend.repository.RoomRepository;
import com.hotel.backend.repository.VipGuestRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.*;

@Service
public class VipGuestService {

    private final HotelRepository hotelRepository;
    private final VipGuestRepository vipGuestRepository;
    private final RoomRepository roomRepository;
    private final HotelStayService hotelStayService;
    private FrontDeskRealtimeService realtimeService;

    @Autowired(required = false)
    public void setRealtimeService(FrontDeskRealtimeService realtimeService) {
        this.realtimeService = realtimeService;
    }

    public VipGuestService(
            HotelRepository hotelRepository,
            VipGuestRepository vipGuestRepository,
            RoomRepository roomRepository,
            HotelStayService hotelStayService) {
        this.hotelRepository = hotelRepository;
        this.vipGuestRepository = vipGuestRepository;
        this.roomRepository = roomRepository;
        this.hotelStayService = hotelStayService;
    }

    @Transactional(readOnly = true)
    public List<VipGuestDto> listVipGuests(String slug) {
        Hotel hotel = findHotelOrThrow(slug);
        List<VipGuest> records = vipGuestRepository.findByHotelOrderByCreatedAtDesc(hotel);
        List<Room> rooms = roomRepository.findByHotelOrderByFloorAscRoomNumberAsc(hotel);

        Map<String, Room> activeRoomByRef = new HashMap<>();
        Map<String, Room> activeRoomByNo = new HashMap<>();
        for (Room r : rooms) {
            boolean active = (r.isOccupied() || "EXPECTED".equalsIgnoreCase(r.getBadgeStatus()))
                    && r.getGuestName() != null && !r.getGuestName().isBlank();
            if (!active) continue;
            activeRoomByNo.put(r.getRoomNumber(), r);
            if (r.getBookingRef() != null && !r.getBookingRef().isBlank()) {
                activeRoomByRef.put(r.getBookingRef(), r);
            }
        }

        List<VipGuestDto> result = new ArrayList<>();
        Set<String> matchedRefs = new HashSet<>();
        Set<String> matchedRooms = new HashSet<>();
        LocalDateTime checkoutCutoff = LocalDateTime.now().minusDays(30);
        for (VipGuest vg : records) {
            boolean isCheckedOut = "CHECKED_OUT".equalsIgnoreCase(vg.getStatus());
            if (isCheckedOut) {
                LocalDateTime lastChange = vg.getUpdatedAt() != null ? vg.getUpdatedAt() : vg.getCreatedAt();
                if (lastChange != null && lastChange.isBefore(checkoutCutoff)) {
                    continue;
                }
            }
            Room liveRoom = null;
            if (!isCheckedOut) {
                if (vg.getStayRef() != null) {
                    liveRoom = activeRoomByRef.get(vg.getStayRef());
                }
                if (liveRoom == null && vg.getRoomNumber() != null) {
                    Room candidate = activeRoomByNo.get(vg.getRoomNumber());
                    if (candidate != null && candidate.isVip()) {
                        liveRoom = candidate;
                    }
                }
            }
            if (liveRoom != null) {
                matchedRooms.add(liveRoom.getRoomNumber());
                if (liveRoom.getBookingRef() != null) matchedRefs.add(liveRoom.getBookingRef());
            }
            result.add(VipGuestDto.fromEntity(vg, liveRoom));
        }

        // Also include any active Room marked vip=true not yet stored in vip_guests
        for (Room r : rooms) {
            boolean active = (r.isOccupied() || "EXPECTED".equalsIgnoreCase(r.getBadgeStatus()))
                    && r.isVip()
                    && r.getGuestName() != null && !r.getGuestName().isBlank();
            if (!active) continue;
            if (matchedRooms.contains(r.getRoomNumber())) continue;
            if (r.getBookingRef() != null && matchedRefs.contains(r.getBookingRef())) continue;
            result.add(VipGuestDto.fromActiveRoom(r));
        }

        return result;
    }

    @Transactional
    public VipGuestDto registerVipGuest(String slug, RegisterVipGuestRequest req, String verifiedBy) {
        Hotel hotel = findHotelOrThrow(slug);

        UpsertStayRequest stayReq = new UpsertStayRequest();
        stayReq.setRoomNumber(req.getRoomNumber());
        stayReq.setFloor(req.getFloor());
        stayReq.setTypeTag(req.getTypeTag());
        stayReq.setTypeFull(req.getTypeFull());
        stayReq.setGuestName(req.getGuestName());
        stayReq.setGuestEmail(req.getGuestEmail());
        stayReq.setGuestPhone(req.getGuestPhone());
        stayReq.setCategory(req.getCategory() != null && !req.getCategory().isBlank() ? req.getCategory() : "in_house");
        stayReq.setReadiness(req.getReadiness());
        stayReq.setCheckInDate(req.getCheckInDate());
        stayReq.setCheckOutDate(req.getCheckOutDate());
        stayReq.setDuration(req.getDuration());
        stayReq.setNights(req.getNights());
        stayReq.setBookingRef(req.getBookingRef());
        stayReq.setIdDocType(req.getIdDocType());
        stayReq.setIdDocNumber(req.getIdDocNumber());
        stayReq.setEarlyCheckIn(req.isEarlyCheckIn());
        stayReq.setEarlyCheckInFee(req.getEarlyCheckInFee());
        stayReq.setVip(true);
        stayReq.setVipTier("VIP");

        RoomDto roomDto = hotelStayService.upsertStay(slug, stayReq);

        Room savedRoom = roomRepository.findByHotelAndRoomNumber(hotel, roomDto.getNo()).orElse(null);
        if (savedRoom != null && req.getRoomPreferences() != null && !req.getRoomPreferences().isBlank()) {
            savedRoom.setPreferences(req.getRoomPreferences().trim());
            roomRepository.save(savedRoom);
        }

        String stayRef = roomDto.getBookingRef();
        VipGuest vip = (stayRef != null && !stayRef.isBlank())
                ? vipGuestRepository.findFirstByHotelAndStayRefOrderByCreatedAtDesc(hotel, stayRef).orElse(new VipGuest())
                : new VipGuest();

        if (vip.getId() == null) {
            vip.setHotel(hotel);
            String codeSuffix = UUID.randomUUID().toString().replace("-", "").substring(0, 4).toUpperCase();
            vip.setMemberCode("VIP-" + roomDto.getNo() + "-" + codeSuffix);
        }

        vip.setGuestName(roomDto.getGuestName());
        vip.setGuestEmail(roomDto.getGuestEmail());
        vip.setGuestPhone(roomDto.getGuestPhone());
        vip.setRoomNumber(roomDto.getNo());
        vip.setTypeTag(roomDto.getTypeTag());
        vip.setTypeFull(roomDto.getTypeFull());
        vip.setStayRef(stayRef);
        vip.setVipTag("VIP");
        vip.setRoomPreferences(cleanOptional(req.getRoomPreferences()));
        vip.setFoodPreferences(cleanOptional(req.getFoodPreferences()));
        vip.setNotes(cleanOptional(req.getNotes()));
        vip.setVerifiedBy(cleanOptional(req.getVerifiedBy()) != null ? cleanOptional(req.getVerifiedBy()) : verifiedBy);
        vip.setGmProtocol("VIP Protocol Active");
        vip.setStatus("EXPECTED".equalsIgnoreCase(roomDto.getBadgeStatus()) ? "EXPECTED" : "ACTIVE");
        vip.setCheckInDate(roomDto.getCheckInDate());
        vip.setCheckOutDate(roomDto.getCheckOutDate());
        vip.setDuration(roomDto.getDuration());
        vip.setFolioBalance(roomDto.getFolioBalance());

        VipGuest savedVip = vipGuestRepository.save(vip);
        if (realtimeService != null) {
            realtimeService.publishHotelEventAfterCommit(hotel.getId(), "STAY_UPDATED", null);
        }
        return VipGuestDto.fromEntity(savedVip, savedRoom);
    }

    private Hotel findHotelOrThrow(String slug) {
        if (slug == null || slug.isBlank()) {
            throw new ResourceNotFoundException("Hotel slug is required.");
        }
        return hotelRepository.findBySlug(slug.trim().toLowerCase())
                .orElseThrow(() -> new ResourceNotFoundException("Hotel not found with slug: " + slug));
    }

    private static String cleanOptional(String s) {
        return (s != null && !s.isBlank()) ? s.trim() : null;
    }
}
