package com.hotel.backend.service;

import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Component
@EnableScheduling
public class RoomDndExpiryJob {
    private final RoomDndService roomDndService;

    public RoomDndExpiryJob(RoomDndService roomDndService) {
        this.roomDndService = roomDndService;
    }

    @Scheduled(fixedDelayString = "${app.dnd.expiry-poll-ms:1000}")
    public void expireScheduledDnd() {
        roomDndService.expireScheduledDnd();
    }
}
