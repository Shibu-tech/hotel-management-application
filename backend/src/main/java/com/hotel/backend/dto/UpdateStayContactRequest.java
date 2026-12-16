package com.hotel.backend.dto;

public class UpdateStayContactRequest {

    private String guestEmail;
    private String guestPhone;

    public UpdateStayContactRequest() {}

    public String getGuestEmail() { return guestEmail; }
    public void setGuestEmail(String guestEmail) { this.guestEmail = guestEmail; }

    public String getGuestPhone() { return guestPhone; }
    public void setGuestPhone(String guestPhone) { this.guestPhone = guestPhone; }
}
