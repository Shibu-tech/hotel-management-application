package com.hotel.backend.service;

import com.hotel.backend.dto.CreateRoomTypeRequest;
import com.hotel.backend.dto.RoomTypeDto;
import com.hotel.backend.dto.UpdateRoomTypeRequest;
import com.hotel.backend.exception.ResourceNotFoundException;
import com.hotel.backend.model.Hotel;
import com.hotel.backend.model.Room;
import com.hotel.backend.model.RoomType;
import com.hotel.backend.repository.HotelRepository;
import com.hotel.backend.repository.RoomRepository;
import com.hotel.backend.repository.RoomTypeRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.List;
import java.util.Locale;
import java.util.regex.Pattern;

/**
 * Hotel-scoped room types, each with one fixed nightly price.
 * Rooms reference a type by its tag (rooms.type_tag); stays take their folio price from the type.
 */
@Service
public class HotelRoomTypeService {

    private static final Pattern TAG_PATTERN = Pattern.compile("^[A-Z0-9]{2,10}$");
    private static final BigDecimal MAX_PRICE = new BigDecimal("10000000");
    private static final int MAX_OCCUPANCY_LIMIT = 100;

    private final HotelRepository hotelRepository;
    private final RoomTypeRepository roomTypeRepository;
    private final RoomRepository roomRepository;
    private FrontDeskRealtimeService realtimeService;

    @Autowired(required = false)
    public void setRealtimeService(FrontDeskRealtimeService realtimeService) {
        this.realtimeService = realtimeService;
    }

    private void publishRoomTypeUpdate(Hotel hotel) {
        if (realtimeService != null && hotel != null && hotel.getId() != null) {
            realtimeService.publishHotelEventAfterCommit(hotel.getId(), "ROOM_TYPE_UPDATED", null);
        }
    }

    public HotelRoomTypeService(
            HotelRepository hotelRepository,
            RoomTypeRepository roomTypeRepository,
            RoomRepository roomRepository,
            FrontDeskRealtimeService realtimeService) {
        this.hotelRepository = hotelRepository;
        this.roomTypeRepository = roomTypeRepository;
        this.roomRepository = roomRepository;
        this.realtimeService = realtimeService;
    }

    @Transactional(readOnly = true)
    public List<RoomTypeDto> list(String slug) {
        Hotel hotel = findHotelOrThrow(slug);
        List<Room> rooms = roomRepository.findByHotelOrderByFloorAscRoomNumberAsc(hotel);
        return RoomTypeDto.fromEntities(roomTypeRepository.findByHotelOrderByNameAsc(hotel), rooms);
    }

    @Transactional
    public RoomTypeDto add(String slug, CreateRoomTypeRequest req) {
        Hotel hotel = findHotelOrThrow(slug);

        String name = req.getName() != null ? req.getName().trim() : "";
        if (name.length() < 2 || name.length() > 100) {
            throw new IllegalArgumentException("Room type name must be between 2 and 100 characters.");
        }

        String tag = req.getTag() != null ? req.getTag().trim().toUpperCase(Locale.ROOT) : "";
        if (!TAG_PATTERN.matcher(tag).matches()) {
            throw new IllegalArgumentException("Room type code must be 2-10 letters or digits (e.g. KNG).");
        }

        BigDecimal price = normalizePrice(req.getPrice());
        Integer maxGuests = normalizeMaxGuests(req.getMaxGuests());

        if (roomTypeRepository.existsByHotelAndTagIgnoreCase(hotel, tag)) {
            throw new IllegalStateException("Room type code '" + tag + "' already exists.");
        }
        if (roomTypeRepository.existsByHotelAndNameIgnoreCase(hotel, name)) {
            throw new IllegalStateException("Room type '" + name + "' already exists.");
        }

        RoomType saved = roomTypeRepository.save(new RoomType(hotel, tag, name, price));
        publishRoomTypeUpdate(hotel);
        return RoomTypeDto.fromEntity(saved, 0);
    }

    @Transactional
    public RoomTypeDto updatePrice(String slug, String tag, UpdateRoomTypeRequest req) {
        Hotel hotel = findHotelOrThrow(slug);
        RoomType type = roomTypeRepository.findByHotelAndTagIgnoreCase(hotel, cleanTag(tag))
                .orElseThrow(() -> new ResourceNotFoundException("Room type '" + tag + "' not found."));
        if (req.getPrice() != null) {
            type.setPrice(normalizePrice(req.getPrice()));
        }
        if (Boolean.TRUE.equals(req.getClearMaxGuests())) {
            type.setMaxGuests(null);
        } else if (req.getMaxGuests() != null) {
            type.setMaxGuests(normalizeMaxGuests(req.getMaxGuests()));
        }
        RoomType saved = roomTypeRepository.save(type);
        publishRoomTypeUpdate(hotel);
        int count = (int) roomRepository.countByHotelAndTypeTagIgnoreCase(hotel, saved.getTag());
        return RoomTypeDto.fromEntity(saved, count);
    }

    @Transactional
    public void delete(String slug, String tag) {
        Hotel hotel = findHotelOrThrow(slug);
        RoomType type = roomTypeRepository.findByHotelAndTagIgnoreCase(hotel, cleanTag(tag))
                .orElseThrow(() -> new ResourceNotFoundException("Room type '" + tag + "' not found."));

        long inUse = roomRepository.countByHotelAndTypeTagIgnoreCase(hotel, type.getTag());
        if (inUse > 0) {
            throw new IllegalStateException(
                    "Cannot delete '" + type.getName() + "': " + inUse + " room" + (inUse == 1 ? "" : "s")
                            + " still use this type. Delete those rooms first.");
        }
        roomTypeRepository.delete(type);
        publishRoomTypeUpdate(hotel);
    }

    private static BigDecimal normalizePrice(BigDecimal price) {
        if (price == null || price.signum() <= 0) {
            throw new IllegalArgumentException("Price must be greater than 0.");
        }
        if (price.compareTo(MAX_PRICE) > 0) {
            throw new IllegalArgumentException("Price is too large.");
        }
        return price.setScale(2, RoundingMode.HALF_UP);
    }

    private static Integer normalizeMaxGuests(Integer maxGuests) {
        if (maxGuests == null) {
            return null;
        }
        if (maxGuests < 1 || maxGuests > MAX_OCCUPANCY_LIMIT) {
            throw new IllegalArgumentException(
                    "Max number of persons must be between 1 and " + MAX_OCCUPANCY_LIMIT + " (or leave blank for unlimited).");
        }
        return maxGuests;
    }

    private static String cleanTag(String tag) {
        return tag != null ? tag.trim() : "";
    }

    private Hotel findHotelOrThrow(String slug) {
        if (slug == null || slug.isBlank()) {
            throw new ResourceNotFoundException("Hotel slug is required.");
        }
        return hotelRepository.findBySlug(slug.trim().toLowerCase())
                .orElseThrow(() -> new ResourceNotFoundException("Hotel not found with slug: " + slug));
    }
}
