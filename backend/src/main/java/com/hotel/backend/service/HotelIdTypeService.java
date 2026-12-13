package com.hotel.backend.service;

import com.hotel.backend.dto.CreateGuestIdTypeRequest;
import com.hotel.backend.dto.GuestIdTypeDto;
import com.hotel.backend.exception.ResourceNotFoundException;
import com.hotel.backend.model.GuestIdType;
import com.hotel.backend.model.Hotel;
import com.hotel.backend.repository.GuestIdTypeRepository;
import com.hotel.backend.repository.HotelRepository;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.stream.Collectors;

@Service
public class HotelIdTypeService {

    public static final List<String> DEFAULT_ID_TYPES =
            List.of("Aadhaar Card", "Passport", "Driving License", "Voter ID");

    private final HotelRepository hotelRepository;
    private final GuestIdTypeRepository guestIdTypeRepository;

    public HotelIdTypeService(
            HotelRepository hotelRepository,
            GuestIdTypeRepository guestIdTypeRepository) {
        this.hotelRepository = hotelRepository;
        this.guestIdTypeRepository = guestIdTypeRepository;
    }

    @Transactional
    public List<GuestIdTypeDto> list(String slug) {
        Hotel hotel = findHotelOrThrow(slug);
        ensureDefaultsIfEmpty(hotel);
        return guestIdTypeRepository.findByHotelOrderByNameAsc(hotel).stream()
                .map(GuestIdTypeDto::fromEntity)
                .collect(Collectors.toList());
    }

    @Transactional
    public GuestIdTypeDto add(String slug, CreateGuestIdTypeRequest req) {
        Hotel hotel = findHotelOrThrow(slug);
        ensureDefaultsIfEmpty(hotel);

        String name = req.getName() != null ? req.getName().trim() : "";
        if (name.length() < 2 || name.length() > 80) {
            throw new IllegalArgumentException("ID type name must be between 2 and 80 characters.");
        }
        if (guestIdTypeRepository.existsByHotelAndNameIgnoreCase(hotel, name)) {
            throw new IllegalStateException("ID type '" + name + "' already exists.");
        }

        GuestIdType saved = guestIdTypeRepository.save(new GuestIdType(hotel, name));
        return GuestIdTypeDto.fromEntity(saved);
    }

    @Transactional
    public void delete(String slug, Long id) {
        Hotel hotel = findHotelOrThrow(slug);
        GuestIdType existing = guestIdTypeRepository.findByIdAndHotelId(id, hotel.getId())
                .orElseThrow(() -> new ResourceNotFoundException("ID type not found for this hotel."));
        guestIdTypeRepository.delete(existing);
    }

    private void ensureDefaultsIfEmpty(Hotel hotel) {
        if (guestIdTypeRepository.countByHotel(hotel) > 0) {
            return;
        }
        synchronized (("id-types-seed-" + hotel.getId()).intern()) {
            if (guestIdTypeRepository.countByHotel(hotel) == 0) {
                for (String defaultName : DEFAULT_ID_TYPES) {
                    if (!guestIdTypeRepository.existsByHotelAndNameIgnoreCase(hotel, defaultName)) {
                        try {
                            guestIdTypeRepository.saveAndFlush(new GuestIdType(hotel, defaultName));
                        } catch (DataIntegrityViolationException ignored) {
                            // Concurrent insert already seeded this default ID type
                        }
                    }
                }
            }
        }
    }

    private Hotel findHotelOrThrow(String slug) {
        if (slug == null || slug.isBlank()) {
            throw new ResourceNotFoundException("Hotel slug is required.");
        }
        return hotelRepository.findBySlug(slug.trim().toLowerCase())
                .orElseThrow(() -> new ResourceNotFoundException("Hotel not found with slug: " + slug));
    }
}
