package com.hotel.backend.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * Payload used by Front Desk staff to log a missing/lost item report on behalf of a guest.
 * Detailed description is optional for quick walk-up intake.
 */
public class CreateHotelLostReportRequest {

    @NotBlank(message = "Room number is required")
    @Size(max = 40)
    private String roomNumber;

    @NotBlank(message = "Guest name is required")
    @Size(max = 120)
    private String guestName;

    @Size(max = 80)
    private String bookingRef;

    @Size(max = 60)
    private String guestPhone;

    @NotBlank(message = "Item name is required")
    @Size(max = 200)
    private String itemName;

    @Size(max = 80)
    private String category;

    @Size(max = 1200)
    private String description;

    @Size(max = 80)
    private String dateLost;

    @Size(max = 60)
    private String timeLost;

    @Size(max = 200)
    private String lastLocation;

    private String photoUrl;

    public String getRoomNumber() { return roomNumber; }
    public void setRoomNumber(String roomNumber) { this.roomNumber = roomNumber; }

    public String getGuestName() { return guestName; }
    public void setGuestName(String guestName) { this.guestName = guestName; }

    public String getBookingRef() { return bookingRef; }
    public void setBookingRef(String bookingRef) { this.bookingRef = bookingRef; }

    public String getGuestPhone() { return guestPhone; }
    public void setGuestPhone(String guestPhone) { this.guestPhone = guestPhone; }

    public String getItemName() { return itemName; }
    public void setItemName(String itemName) { this.itemName = itemName; }

    public String getCategory() { return category; }
    public void setCategory(String category) { this.category = category; }

    public String getDescription() { return description; }
    public void setDescription(String description) { this.description = description; }

    public String getDateLost() { return dateLost; }
    public void setDateLost(String dateLost) { this.dateLost = dateLost; }

    public String getTimeLost() { return timeLost; }
    public void setTimeLost(String timeLost) { this.timeLost = timeLost; }

    public String getLastLocation() { return lastLocation; }
    public void setLastLocation(String lastLocation) { this.lastLocation = lastLocation; }

    public String getPhotoUrl() { return photoUrl; }
    public void setPhotoUrl(String photoUrl) { this.photoUrl = photoUrl; }
}
