package com.hotel.backend.dto;

import java.math.BigDecimal;

public class UpdateRoomTypeRequest {
    private BigDecimal price;
    private Integer maxGuests;
    private Boolean clearMaxGuests;

    public UpdateRoomTypeRequest() {}

    public BigDecimal getPrice() { return price; }
    public void setPrice(BigDecimal price) { this.price = price; }

    public Integer getMaxGuests() { return maxGuests; }
    public void setMaxGuests(Integer maxGuests) { this.maxGuests = maxGuests; }

    public Boolean getClearMaxGuests() { return clearMaxGuests; }
    public void setClearMaxGuests(Boolean clearMaxGuests) { this.clearMaxGuests = clearMaxGuests; }
}
