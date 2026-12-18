package com.hotel.backend.dto;

import com.hotel.backend.model.SpaServiceRoomPrice;

import java.math.BigDecimal;

public class SpaRoomTypePriceDto {

    private Long id;
    private String roomType;
    private BigDecimal singlePrice;
    private BigDecimal couplePrice;
    private boolean active = true;

    public SpaRoomTypePriceDto() {}

    public SpaRoomTypePriceDto(Long id, String roomType, BigDecimal singlePrice, BigDecimal couplePrice, boolean active) {
        this.id = id;
        this.roomType = roomType;
        this.singlePrice = singlePrice;
        this.couplePrice = couplePrice;
        this.active = active;
    }

    public static SpaRoomTypePriceDto fromEntity(SpaServiceRoomPrice entity) {
        return new SpaRoomTypePriceDto(
                entity.getId(),
                entity.getRoomType(),
                entity.getSinglePrice(),
                entity.getCouplePrice(),
                entity.isActive()
        );
    }

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }

    public String getRoomType() { return roomType; }
    public void setRoomType(String roomType) { this.roomType = roomType; }

    public BigDecimal getSinglePrice() { return singlePrice; }
    public void setSinglePrice(BigDecimal singlePrice) { this.singlePrice = singlePrice; }

    public BigDecimal getCouplePrice() { return couplePrice; }
    public void setCouplePrice(BigDecimal couplePrice) { this.couplePrice = couplePrice; }

    public boolean isActive() { return active; }
    public void setActive(boolean active) { this.active = active; }
}
