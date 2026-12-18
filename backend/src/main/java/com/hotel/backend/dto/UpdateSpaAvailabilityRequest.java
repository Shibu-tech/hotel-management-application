package com.hotel.backend.dto;

import jakarta.validation.constraints.NotNull;

public class UpdateSpaAvailabilityRequest {

    @NotNull(message = "Available flag is required")
    private Boolean available;

    public UpdateSpaAvailabilityRequest() {}

    public Boolean getAvailable() { return available; }
    public void setAvailable(Boolean available) { this.available = available; }
}
