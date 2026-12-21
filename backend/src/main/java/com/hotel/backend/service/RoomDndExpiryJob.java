package com.hotel.backend.service;

import jakarta.annotation.PreDestroy;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.time.Instant;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;

@Component
@EnableScheduling
public class RoomDndExpiryJob {
    private static final Logger log = LoggerFactory.getLogger(RoomDndExpiryJob.class);
    private final RoomDndService service;
    private final ScheduledExecutorService executor = Executors.newSingleThreadScheduledExecutor(r -> {
        Thread thread = new Thread(r, "hotel-dnd-expiry");
        thread.setDaemon(true);
        return thread;
    });
    private ScheduledFuture<?> next;
    private boolean ready;
    private boolean closed;

    public RoomDndExpiryJob(RoomDndService service) {
        this.service = service;
    }

    @EventListener(ApplicationReadyEvent.class)
    public synchronized void start() {
        service.recoverScheduledDnd();
        ready = true;
        scheduleNext(0);
    }

    @EventListener
    public synchronized void onScheduleChanged(RoomDndService.ScheduleChanged event) {
        if (ready && !closed) scheduleNext(0);
    }

    private void scheduleNext(long minimumDelayMs) {
        if (next != null) next.cancel(false);
        next = null;
        if (closed) return;
        service.nextScheduledDnd().ifPresent(at -> {
            long delay = Math.max(minimumDelayMs, Math.max(1, Duration.between(Instant.now(), at).toMillis() + 1));
            next = executor.schedule(this::expire, delay, TimeUnit.MILLISECONDS);
        });
    }

    private void expire() {
        long retryDelay = 0;
        try {
            service.expireScheduledDnd();
        } catch (RuntimeException ex) {
            log.warn("Could not expire scheduled DND, retrying", ex);
            retryDelay = 5_000;
        } finally {
            synchronized (this) {
                if (!closed) scheduleNext(retryDelay);
            }
        }
    }

    @PreDestroy
    public synchronized void stop() {
        closed = true;
        if (next != null) next.cancel(false);
        executor.shutdownNow();
    }
}
