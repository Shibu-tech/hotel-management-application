package com.hotel.backend.dto;

import java.math.BigDecimal;

public class CreateRoomTypeRequest {
    private String name;
    private String tag;
    private BigDecimal price;
    private Integer maxGuests;

    public CreateRoomTypeRequest() {}

    public String getName() { return name; }
    public void setName(String name) { this.name = name; }

    public String getTag() { return tag; }
    public void setTag(String tag) { this.tag = tag; }

    public BigDecimal getPrice() { return price; }
    public void setPrice(BigDecimal price) { this.price = price; }

    public Integer getMaxGuests() { return maxGuests; }
    public void setMaxGuests(Integer maxGuests) { this.maxGuests = maxGuests; }
}
