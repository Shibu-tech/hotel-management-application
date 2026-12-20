package com.hotel.backend.service;

import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.io.IOException;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;

@Service
public class FrontDeskRealtimeService {

    private final Map<Long, CopyOnWriteArrayList<SseEmitter>> hotelEmitters = new ConcurrentHashMap<>();

    public SseEmitter subscribeHotel(Long hotelId) {
        // Heartbeats keep the stream active without forcing a reconnect every three minutes.
        SseEmitter emitter = new SseEmitter(0L);
        hotelEmitters.compute(hotelId, (id, current) -> {
            if (current == null) current = new CopyOnWriteArrayList<>();
            current.add(emitter);
            return current;
        });

        Runnable cleanup = () -> hotelEmitters.computeIfPresent(hotelId, (id, current) -> {
            current.remove(emitter);
            return current.isEmpty() ? null : current;
        });
        emitter.onCompletion(cleanup);
        emitter.onTimeout(cleanup);
        emitter.onError(ex -> cleanup.run());

        try {
            emitter.send(SseEmitter.event()
                    .name("connected")
                    .data(Map.of("hotelId", hotelId, "status", "ok")));
        } catch (IOException ex) {
            cleanup.run();
        }
        return emitter;
    }

    public void publishHotelEvent(Long hotelId, String eventType, Long requestId) {
        if (hotelId == null) {
            return;
        }
        CopyOnWriteArrayList<SseEmitter> list = hotelEmitters.get(hotelId);
        if (list == null || list.isEmpty()) {
            return;
        }
        Map<String, Object> payload = requestId != null
                ? Map.of("type", eventType, "hotelId", hotelId, "requestId", requestId)
                : Map.of("type", eventType, "hotelId", hotelId);

        List<SseEmitter> dead = new java.util.ArrayList<>();
        for (SseEmitter emitter : list) {
            try {
                emitter.send(SseEmitter.event()
                        .name("front-desk-update")
                        .data(payload));
            } catch (Exception ex) {
                dead.add(emitter);
            }
        }
        if (!dead.isEmpty()) {
            hotelEmitters.computeIfPresent(hotelId, (id, current) -> {
                current.removeAll(dead);
                return current.isEmpty() ? null : current;
            });
        }
    }

    public void publishHotelEventAfterCommit(Long hotelId, String eventType, Long requestId) {
        if (!TransactionSynchronizationManager.isSynchronizationActive()) {
            publishHotelEvent(hotelId, eventType, requestId);
            return;
        }
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCommit() {
                publishHotelEvent(hotelId, eventType, requestId);
            }
        });
    }

    /**
     * Lightweight SSE heartbeat comment sent only to currently connected clients (zero DB queries).
     * Prevents reverse proxies (Nginx, Render, ALB) from dropping idle real-time streams.
     */
    @Scheduled(fixedDelay = 25_000L)
    public void sendKeepAlive() {
        for (Map.Entry<Long, CopyOnWriteArrayList<SseEmitter>> entry : hotelEmitters.entrySet()) {
            Long hotelId = entry.getKey();
            CopyOnWriteArrayList<SseEmitter> list = entry.getValue();
            if (list.isEmpty()) {
                continue;
            }
            List<SseEmitter> dead = new java.util.ArrayList<>();
            for (SseEmitter emitter : list) {
                try {
                    emitter.send(SseEmitter.event().comment("keepalive"));
                } catch (Exception ex) {
                    dead.add(emitter);
                }
            }
            if (!dead.isEmpty()) {
                hotelEmitters.computeIfPresent(hotelId, (id, current) -> {
                    current.removeAll(dead);
                    return current.isEmpty() ? null : current;
                });
            }
        }
    }
}
