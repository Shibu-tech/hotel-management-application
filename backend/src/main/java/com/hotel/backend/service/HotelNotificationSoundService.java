package com.hotel.backend.service;

import com.hotel.backend.dto.HotelNotificationSoundDtos.NotificationSoundResponse;
import com.hotel.backend.dto.ImageUploadResponse;
import com.hotel.backend.exception.ResourceNotFoundException;
import com.hotel.backend.model.Hotel;
import com.hotel.backend.repository.HotelRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.util.Locale;
import java.util.Set;

@Service
public class HotelNotificationSoundService {

    public static final String DEFAULT_SOUND_ID = "chime";
    private static final Set<String> BUILT_IN_SOUNDS = Set.of("chime", "bell", "urgent", "gentle");

    private final HotelRepository hotelRepository;
    private final GridFsAudioService gridFsAudioService;
    private FrontDeskRealtimeService realtimeService;

    @Autowired(required = false)
    public void setRealtimeService(FrontDeskRealtimeService realtimeService) {
        this.realtimeService = realtimeService;
    }

    public HotelNotificationSoundService(
            HotelRepository hotelRepository,
            GridFsAudioService gridFsAudioService) {
        this.hotelRepository = hotelRepository;
        this.gridFsAudioService = gridFsAudioService;
    }

    @Transactional(readOnly = true)
    public NotificationSoundResponse getForAdmin(Long hotelId) {
        Hotel hotel = findByIdOrThrow(hotelId);
        return toResponse(hotel);
    }

    @Transactional(readOnly = true)
    public NotificationSoundResponse getForHotelSlug(String slug) {
        Hotel hotel = findBySlugOrThrow(slug);
        return toResponse(hotel);
    }

    @Transactional
    public NotificationSoundResponse updateSoundSelection(Long hotelId, String rawSoundId) {
        Hotel hotel = findByIdOrThrow(hotelId);
        String normalized = normalizeSoundId(rawSoundId);

        if ("custom".equals(normalized) && (hotel.getCustomSoundUrl() == null || hotel.getCustomSoundUrl().isBlank())) {
            throw new IllegalArgumentException("Upload a custom MP3 or WAV sound before selecting 'custom'.");
        }

        hotel.setNotificationSoundId(normalized);
        Hotel saved = hotelRepository.save(hotel);
        publishSoundUpdate(saved.getId());
        return toResponse(saved);
    }

    @Transactional
    public NotificationSoundResponse uploadCustomSound(Long hotelId, MultipartFile file, String uploadedBy)
            throws IOException {
        Hotel hotel = findByIdOrThrow(hotelId);
        String previousUrl = hotel.getCustomSoundUrl();

        ImageUploadResponse uploaded = gridFsAudioService.storeNotificationAudio(
                file,
                hotel.getId(),
                hotel.getSlug(),
                uploadedBy
        );

        hotel.setNotificationSoundId("custom");
        hotel.setCustomSoundUrl(uploaded.url());
        hotel.setCustomSoundName(uploaded.filename());
        Hotel saved = hotelRepository.save(hotel);

        if (previousUrl != null && !previousUrl.equals(uploaded.url())) {
            try {
                gridFsAudioService.deleteAudioByUrl(previousUrl, hotel.getId());
            } catch (Exception ignored) {
                // Best-effort cleanup of replaced audio asset
            }
        }

        publishSoundUpdate(saved.getId());
        return toResponse(saved);
    }

    @Transactional
    public NotificationSoundResponse restoreDefault(Long hotelId) {
        Hotel hotel = findByIdOrThrow(hotelId);
        String previousUrl = hotel.getCustomSoundUrl();

        hotel.setNotificationSoundId(DEFAULT_SOUND_ID);
        hotel.setCustomSoundUrl(null);
        hotel.setCustomSoundName(null);
        Hotel saved = hotelRepository.save(hotel);

        if (previousUrl != null) {
            try {
                gridFsAudioService.deleteAudioByUrl(previousUrl, hotel.getId());
            } catch (Exception ignored) {
                // Best-effort cleanup
            }
        }

        publishSoundUpdate(saved.getId());
        return toResponse(saved);
    }

    @Transactional
    public NotificationSoundResponse updateSoundSelectionBySlug(String slug, String rawSoundId) {
        Hotel hotel = findBySlugOrThrow(slug);
        return updateSoundSelection(hotel.getId(), rawSoundId);
    }

    @Transactional
    public NotificationSoundResponse uploadCustomSoundBySlug(String slug, MultipartFile file, String uploadedBy)
            throws IOException {
        Hotel hotel = findBySlugOrThrow(slug);
        return uploadCustomSound(hotel.getId(), file, uploadedBy);
    }

    @Transactional
    public NotificationSoundResponse restoreDefaultBySlug(String slug) {
        Hotel hotel = findBySlugOrThrow(slug);
        return restoreDefault(hotel.getId());
    }

    public Hotel findBySlugOrThrow(String slug) {
        if (slug == null || slug.isBlank()) {
            throw new ResourceNotFoundException("Hotel slug is required.");
        }
        return hotelRepository.findBySlug(slug.trim())
                .orElseThrow(() -> new ResourceNotFoundException("Hotel not found: " + slug));
    }

    private Hotel findByIdOrThrow(Long hotelId) {
        return hotelRepository.findById(hotelId)
                .orElseThrow(() -> new ResourceNotFoundException("Hotel not found with id: " + hotelId));
    }

    private String normalizeSoundId(String raw) {
        String clean = raw == null ? "" : raw.trim().toLowerCase(Locale.ROOT);
        if ("custom".equals(clean) || BUILT_IN_SOUNDS.contains(clean)) {
            return clean;
        }
        throw new IllegalArgumentException(
                "Unsupported notification sound. Allowed: chime, bell, urgent, gentle, or custom."
        );
    }

    private void publishSoundUpdate(Long hotelId) {
        if (realtimeService != null && hotelId != null) {
            realtimeService.publishHotelEventAfterCommit(hotelId, "NOTIFICATION_SOUND_UPDATED", null);
        }
    }

    private NotificationSoundResponse toResponse(Hotel hotel) {
        String soundId = hotel.getNotificationSoundId();
        if (soundId == null || soundId.isBlank()) {
            soundId = DEFAULT_SOUND_ID;
        }
        return new NotificationSoundResponse(
                hotel.getId(),
                hotel.getSlug(),
                soundId,
                hotel.getCustomSoundUrl(),
                hotel.getCustomSoundName()
        );
    }
}
