package com.hotel.backend.service;

import org.junit.jupiter.api.Test;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.util.ArrayList;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class FrontDeskRealtimeServiceTest {
    private static class RecordingService extends FrontDeskRealtimeService {
        final List<String> events = new ArrayList<>();

        @Override
        public void publishHotelEvent(Long hotelId, String eventType, Long requestId) {
            events.add(eventType);
        }
    }

    @Test
    void publishesAfterCommitWhenTransactionIsActive() {
        RecordingService service = new RecordingService();
        TransactionSynchronizationManager.initSynchronization();
        try {
            service.publishHotelEventAfterCommit(1L, "ROOM_UPDATED", null);
            assertTrue(service.events.isEmpty());
            TransactionSynchronizationManager.getSynchronizations().forEach(sync -> sync.afterCommit());
            assertEquals(List.of("ROOM_UPDATED"), service.events);
        } finally {
            TransactionSynchronizationManager.clearSynchronization();
        }
    }

    @Test
    void publishesImmediatelyWithoutTransaction() {
        RecordingService service = new RecordingService();
        service.publishHotelEventAfterCommit(1L, "ORDER_UPDATED", null);
        assertEquals(List.of("ORDER_UPDATED"), service.events);
    }
}
