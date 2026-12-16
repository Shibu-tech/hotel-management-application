package com.hotel.backend.dto;

public record HotelRoleOptionDto(
        String value,
        String label,
        boolean needsDept,
        boolean enabled
) {}
