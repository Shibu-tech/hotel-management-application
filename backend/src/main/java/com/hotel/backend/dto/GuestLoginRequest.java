package com.hotel.backend.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public class GuestLoginRequest {

    @NotNull(message = "Hotel ID is required.")
    private Long hotelId;

    @NotBlank(message = "Please enter your email address or phone number.")
    private String identifier;

    @Size(max = 40, message = "Room number is too long.")
    private String roomNumber;

    public GuestLoginRequest() {}

    public GuestLoginRequest(Long hotelId, String identifier) {
        this.hotelId = hotelId;
        this.identifier = identifier;
    }

    public GuestLoginRequest(Long hotelId, String identifier, String roomNumber) {
        this.hotelId = hotelId;
        this.identifier = identifier;
        this.roomNumber = roomNumber;
    }

    public Long getHotelId() { return hotelId; }
    public void setHotelId(Long hotelId) { this.hotelId = hotelId; }

    public String getIdentifier() { return identifier; }
    public void setIdentifier(String identifier) { this.identifier = identifier; }

    public String getRoomNumber() { return roomNumber; }
    public void setRoomNumber(String roomNumber) { this.roomNumber = roomNumber; }
}
