package com.hotel.backend.service;

import com.hotel.backend.dto.FrontDeskNotificationDtos.NotificationDto;
import com.hotel.backend.exception.ResourceNotFoundException;
import com.hotel.backend.model.FrontDeskNotification;
import com.hotel.backend.model.FrontDeskRequest;
import com.hotel.backend.model.Hotel;
import com.hotel.backend.repository.FrontDeskNotificationRepository;
import com.hotel.backend.repository.FrontDeskRequestRepository;
import com.hotel.backend.repository.HotelRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Locale;

@Service
public class FrontDeskNotificationService {

    /** Strict 2-day (48-hour) retention window for unseen notifications. */
    private static final long RETENTION_HOURS = 48L;

    private final FrontDeskNotificationRepository notificationRepository;
    private final FrontDeskRequestRepository requestRepository;
    private final HotelRepository hotelRepository;
    private final FrontDeskRealtimeService realtimeService;

    public FrontDeskNotificationService(
            FrontDeskNotificationRepository notificationRepository,
            FrontDeskRequestRepository requestRepository,
            HotelRepository hotelRepository,
            FrontDeskRealtimeService realtimeService) {
        this.notificationRepository = notificationRepository;
        this.requestRepository = requestRepository;
        this.hotelRepository = hotelRepository;
        this.realtimeService = realtimeService;
    }

    @Transactional(readOnly = true)
    public List<NotificationDto> listUnreadForHotel(String slug) {
        Hotel hotel = findHotelOrThrow(slug);
        LocalDateTime cutoff = LocalDateTime.now().minusHours(RETENTION_HOURS);
        return notificationRepository
                .findByHotelIdAndIsReadFalseAndCreatedAtAfterOrderByCreatedAtDesc(hotel.getId(), cutoff)
                .stream()
                .map(NotificationDto::fromEntity)
                .toList();
    }

    @Transactional
    public NotificationDto createNotification(
            Hotel hotel,
            Long requestId,
            String category,
            String title,
            String message,
            String roomNumber,
            String guestName,
            String actionTab) {
        FrontDeskNotification notif = new FrontDeskNotification();
        notif.setHotel(hotel);
        notif.setRequestId(requestId);
        notif.setCategory(truncate(category, 48, "GENERAL"));
        notif.setTitle(truncate(title, 200, "Front Desk Notification"));
        notif.setMessage(truncate(message, 2000, ""));
        notif.setRoomNumber(roomNumber != null && !roomNumber.isBlank() ? truncate(roomNumber.trim(), 40, null) : null);
        notif.setGuestName(guestName != null && !guestName.isBlank() ? truncate(guestName.trim(), 120, null) : null);
        notif.setActionTab(truncate(actionTab, 40, "requests"));
        notif.setRead(false);
        FrontDeskNotification saved = notificationRepository.save(notif);
        try {
            notificationRepository.deleteByCreatedAtBefore(LocalDateTime.now().minusHours(RETENTION_HOURS));
        } catch (Exception ignored) {
            // Best-effort cleanup of expired (>48h) notifications
        }
        realtimeService.publishHotelEventAfterCommit(hotel.getId(), "NOTIFICATIONS_UPDATED", requestId);
        return NotificationDto.fromEntity(saved);
    }

    @Transactional
    public void markSectionRead(String slug, String actionTab) {
        if (actionTab == null || actionTab.isBlank()) return;
        Hotel hotel = findHotelOrThrow(slug);
        String cleanTab = actionTab.trim().toLowerCase(Locale.ROOT);
        List<FrontDeskNotification> unread =
                notificationRepository.findByHotelIdAndActionTabIgnoreCaseAndIsReadFalse(hotel.getId(), cleanTab);
        if (unread.isEmpty()) return;
        for (FrontDeskNotification n : unread) {
            n.setRead(true);
        }
        notificationRepository.saveAll(unread);
        realtimeService.publishHotelEventAfterCommit(hotel.getId(), "NOTIFICATIONS_UPDATED", null);
    }

    @Transactional
    public void markRead(String slug, Long notificationId) {
        Hotel hotel = findHotelOrThrow(slug);
        FrontDeskNotification notif = notificationRepository.findByIdAndHotelId(notificationId, hotel.getId())
                .orElseThrow(() -> new ResourceNotFoundException("Notification not found."));
        if (!notif.isRead()) {
            notif.setRead(true);
            notificationRepository.save(notif);
        }
        if (notif.getRequestId() != null) {
            markRequestReadInternal(hotel.getId(), notif.getRequestId());
            realtimeService.publishHotelEventAfterCommit(hotel.getId(), "REQUEST_MARK_READ", notif.getRequestId());
        }
        realtimeService.publishHotelEventAfterCommit(hotel.getId(), "NOTIFICATIONS_UPDATED", notif.getRequestId());
    }

    @Transactional
    public void markAllRead(String slug) {
        Hotel hotel = findHotelOrThrow(slug);
        List<FrontDeskNotification> unread = notificationRepository.findByHotelIdAndIsReadFalseOrderByCreatedAtDesc(hotel.getId());
        if (!unread.isEmpty()) {
            for (FrontDeskNotification n : unread) {
                n.setRead(true);
            }
            notificationRepository.saveAll(unread);
        }
        List<FrontDeskRequest> requests = requestRepository.findByHotelIdOrderByCreatedAtDesc(hotel.getId());
        boolean requestsChanged = false;
        for (FrontDeskRequest req : requests) {
            if (req.isFdUnread() || !req.isSeen()) {
                req.setFdUnread(false);
                req.setSeen(true);
                requestRepository.save(req);
                requestsChanged = true;
            }
        }
        realtimeService.publishHotelEventAfterCommit(hotel.getId(), "NOTIFICATIONS_UPDATED", null);
        if (requestsChanged) realtimeService.publishHotelEventAfterCommit(hotel.getId(), "REQUEST_MARK_READ", null);
    }

    @Transactional
    public void markRequestNotificationsRead(Long hotelId, Long requestId) {
        if (hotelId == null || requestId == null) {
            return;
        }
        List<FrontDeskNotification> unread = notificationRepository.findByHotelIdAndRequestIdAndIsReadFalse(hotelId, requestId);
        if (!unread.isEmpty()) {
            for (FrontDeskNotification n : unread) {
                n.setRead(true);
            }
            notificationRepository.saveAll(unread);
        }
    }

    private void markRequestReadInternal(Long hotelId, Long requestId) {
        requestRepository.findByIdAndHotelId(requestId, hotelId).ifPresent(req -> {
            if (req.isFdUnread() || !req.isSeen()) {
                req.setFdUnread(false);
                req.setSeen(true);
                requestRepository.save(req);
            }
        });
        markRequestNotificationsRead(hotelId, requestId);
    }

    private Hotel findHotelOrThrow(String slug) {
        if (slug == null || slug.isBlank()) {
            throw new ResourceNotFoundException("Hotel slug is required.");
        }
        return hotelRepository.findBySlug(slug.trim().toLowerCase(Locale.ROOT))
                .orElseThrow(() -> new ResourceNotFoundException("Hotel not found with slug: " + slug));
    }

    private String truncate(String val, int max, String fallback) {
        if (val == null || val.isBlank()) {
            return fallback;
        }
        String trimmed = val.trim();
        return trimmed.length() > max ? trimmed.substring(0, max) : trimmed;
    }
}
