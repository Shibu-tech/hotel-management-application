package com.hotel.backend.dto;

import jakarta.validation.constraints.NotBlank;

public class UpdateReminderStatusRequest {

    @NotBlank(message = "Status is required.")
    private String status;

    public UpdateReminderStatusRequest() {}

    public UpdateReminderStatusRequest(String status) {
        this.status = status;
    }

    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
}
