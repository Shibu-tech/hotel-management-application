package com.hotel.backend.dto;

import com.hotel.backend.model.GuestIdType;

public record GuestIdTypeDto(Long id, String name) {
    public static GuestIdTypeDto fromEntity(GuestIdType entity) {
        return new GuestIdTypeDto(entity.getId(), entity.getName());
    }
}
