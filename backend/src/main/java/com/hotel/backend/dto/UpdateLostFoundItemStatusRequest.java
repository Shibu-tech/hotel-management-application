package com.hotel.backend.dto;

import jakarta.validation.constraints.NotBlank;

public class UpdateLostFoundItemStatusRequest {

    @NotBlank(message = "Lifecycle status is required")
    private String lifecycleStatus;

    public String getLifecycleStatus() { return lifecycleStatus; }
    public void setLifecycleStatus(String lifecycleStatus) { this.lifecycleStatus = lifecycleStatus; }
}
