package com.hotel.backend.dto;

import jakarta.validation.constraints.NotBlank;

import java.math.BigDecimal;

public class RegisterVipGuestRequest {

    @NotBlank(message = "Guest name is required")
    private String guestName;

    private String guestEmail;
    private String guestPhone;

    @NotBlank(message = "Assigned room number is required")
    private String roomNumber;

    private Integer floor;
    private String typeTag;
    private String typeFull;
    private String category = "in_house"; // in_house | arriving
    private String readiness = "ready";
    private String checkInDate;
    private String checkOutDate;
    private String duration;
    private Integer nights;
    private String bookingRef;
    private String idDocType;
    private String idDocNumber;
    private boolean earlyCheckIn;
    private BigDecimal earlyCheckInFee;
    private String roomPreferences;
    private String foodPreferences;
    private String notes;
    private String verifiedBy;

    public String getGuestName() { return guestName; }
    public void setGuestName(String guestName) { this.guestName = guestName; }

    public String getGuestEmail() { return guestEmail; }
    public void setGuestEmail(String guestEmail) { this.guestEmail = guestEmail; }

    public String getGuestPhone() { return guestPhone; }
    public void setGuestPhone(String guestPhone) { this.guestPhone = guestPhone; }

    public String getRoomNumber() { return roomNumber; }
    public void setRoomNumber(String roomNumber) { this.roomNumber = roomNumber; }

    public Integer getFloor() { return floor; }
    public void setFloor(Integer floor) { this.floor = floor; }

    public String getTypeTag() { return typeTag; }
    public void setTypeTag(String typeTag) { this.typeTag = typeTag; }

    public String getTypeFull() { return typeFull; }
    public void setTypeFull(String typeFull) { this.typeFull = typeFull; }

    public String getCategory() { return category; }
    public void setCategory(String category) { this.category = category; }

    public String getReadiness() { return readiness; }
    public void setReadiness(String readiness) { this.readiness = readiness; }

    public String getCheckInDate() { return checkInDate; }
    public void setCheckInDate(String checkInDate) { this.checkInDate = checkInDate; }

    public String getCheckOutDate() { return checkOutDate; }
    public void setCheckOutDate(String checkOutDate) { this.checkOutDate = checkOutDate; }

    public String getDuration() { return duration; }
    public void setDuration(String duration) { this.duration = duration; }

    public Integer getNights() { return nights; }
    public void setNights(Integer nights) { this.nights = nights; }

    public String getBookingRef() { return bookingRef; }
    public void setBookingRef(String bookingRef) { this.bookingRef = bookingRef; }

    public String getIdDocType() { return idDocType; }
    public void setIdDocType(String idDocType) { this.idDocType = idDocType; }

    public String getIdDocNumber() { return idDocNumber; }
    public void setIdDocNumber(String idDocNumber) { this.idDocNumber = idDocNumber; }

    public boolean isEarlyCheckIn() { return earlyCheckIn; }
    public void setEarlyCheckIn(boolean earlyCheckIn) { this.earlyCheckIn = earlyCheckIn; }

    public BigDecimal getEarlyCheckInFee() { return earlyCheckInFee; }
    public void setEarlyCheckInFee(BigDecimal earlyCheckInFee) { this.earlyCheckInFee = earlyCheckInFee; }

    public String getRoomPreferences() { return roomPreferences; }
    public void setRoomPreferences(String roomPreferences) { this.roomPreferences = roomPreferences; }

    public String getFoodPreferences() { return foodPreferences; }
    public void setFoodPreferences(String foodPreferences) { this.foodPreferences = foodPreferences; }

    public String getNotes() { return notes; }
    public void setNotes(String notes) { this.notes = notes; }

    public String getVerifiedBy() { return verifiedBy; }
    public void setVerifiedBy(String verifiedBy) { this.verifiedBy = verifiedBy; }
}
