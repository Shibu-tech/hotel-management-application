package com.hotel.backend.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public final class HotelNotificationSoundDtos {

    private HotelNotificationSoundDtos() {}

    public record NotificationSoundResponse(
            Long hotelId,
            String hotelSlug,
            String soundId,
            String customSoundUrl,
            String customSoundName
    ) {}

    public record UpdateNotificationSoundRequest(
            @NotBlank(message = "Sound ID is required.")
            @Size(max = 80, message = "Sound ID is too long.")
            String soundId
    ) {}
}
