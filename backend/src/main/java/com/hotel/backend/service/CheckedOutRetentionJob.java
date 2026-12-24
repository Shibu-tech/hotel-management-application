package com.hotel.backend.service;

import com.hotel.backend.repository.RoomReservationRepository;
import com.hotel.backend.repository.VipGuestRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;

/**
 * Silently purges completed Check-Out history records older than 30 days without emitting reminders.
 * Runs infrequently (every 6 hours) to keep database load negligible.
 */
@Component
public class CheckedOutRetentionJob {

    private static final Logger log = LoggerFactory.getLogger(CheckedOutRetentionJob.class);
    private static final long RETENTION_DAYS = 30L;

    private final VipGuestRepository vipGuestRepository;
    private final RoomReservationRepository roomReservationRepository;

    public CheckedOutRetentionJob(
            VipGuestRepository vipGuestRepository,
            RoomReservationRepository roomReservationRepository) {
        this.vipGuestRepository = vipGuestRepository;
        this.roomReservationRepository = roomReservationRepository;
    }

    @Scheduled(initialDelay = 60_000L, fixedDelay = 21_600_000L)
    @Transactional
    public void purgeExpiredCheckedOutHistory() {
        LocalDateTime cutoff = LocalDateTime.now().minusDays(RETENTION_DAYS);
        try {
            int vipDeleted = vipGuestRepository.deleteByStatusIgnoreCaseAndUpdatedAtBefore("CHECKED_OUT", cutoff);
            int resDeleted = roomReservationRepository.deleteByStatusIgnoreCaseAndUpdatedAtBefore("CHECKED_OUT", cutoff);
            if (vipDeleted > 0 || resDeleted > 0) {
                log.info("Purged expired checked-out history older than {} days (vip={}, reservations={})",
                        RETENTION_DAYS, vipDeleted, resDeleted);
            }
        } catch (RuntimeException ex) {
            log.warn("Failed to purge expired checked-out history", ex);
        }
    }
}
