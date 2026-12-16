package com.hotel.backend.dto;

import jakarta.validation.constraints.Size;

public class ClaimLostFoundItemRequest {

    @Size(max = 1000)
    private String message;

    public String getMessage() { return message; }
    public void setMessage(String message) { this.message = message; }
}
