package com.hotel.backend.service;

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
        SseEmitter emitter = new SseEmitter(180_000L);
        CopyOnWriteArrayList<SseEmitter> list =
                hotelEmitters.computeIfAbsent(hotelId, k -> new CopyOnWriteArrayList<>());
        list.add(emitter);

        Runnable cleanup = () -> {
            CopyOnWriteArrayList<SseEmitter> current = hotelEmitters.get(hotelId);
            if (current != null) {
                current.remove(emitter);
            }
        };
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
            list.removeAll(dead);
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
}
