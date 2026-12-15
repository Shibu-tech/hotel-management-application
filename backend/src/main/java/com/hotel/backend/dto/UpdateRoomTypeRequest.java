package com.hotel.backend.dto;

import java.math.BigDecimal;

public class UpdateRoomTypeRequest {
    private BigDecimal price;

    public UpdateRoomTypeRequest() {}

    public BigDecimal getPrice() { return price; }
    public void setPrice(BigDecimal price) { this.price = price; }
}
