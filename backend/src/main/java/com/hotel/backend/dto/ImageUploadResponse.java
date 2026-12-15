package com.hotel.backend.dto;

public record ImageUploadResponse(
        String id,
        String url,
        String filename,
        String contentType,
        long size
) {}
