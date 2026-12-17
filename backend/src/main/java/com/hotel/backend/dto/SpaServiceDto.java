package com.hotel.backend.dto;

import com.hotel.backend.model.SpaPricingMode;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;

public class SpaServiceDto {

    private Long id;
    private String sourceKey;
    private String name;
    private String category;
    private String duration;
    private Integer durationMins;
    private String desc;
    private String image;
    private SpaPricingMode pricingMode;
    private BigDecimal uniformPrice;
    private BigDecimal uniformCouplePrice;
    private BigDecimal effectivePrice;
    private BigDecimal effectiveCouplePrice;
    private String appliedRoomType;
    private boolean hasCustomRoomPrice;
    private boolean supportsCouple;
    private boolean available;
    private List<SpaRoomTypePriceDto> roomTypePrices = new ArrayList<>();

    public SpaServiceDto() {}

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }

    public String getSourceKey() { return sourceKey; }
    public void setSourceKey(String sourceKey) { this.sourceKey = sourceKey; }

    public String getName() { return name; }
    public void setName(String name) { this.name = name; }

    public String getCategory() { return category; }
    public void setCategory(String category) { this.category = category; }

    public String getDuration() { return duration; }
    public void setDuration(String duration) { this.duration = duration; }

    public Integer getDurationMins() { return durationMins; }
    public void setDurationMins(Integer durationMins) { this.durationMins = durationMins; }

    public String getDesc() { return desc; }
    public void setDesc(String desc) { this.desc = desc; }

    public String getImage() { return image; }
    public void setImage(String image) { this.image = image; }

    public SpaPricingMode getPricingMode() { return pricingMode; }
    public void setPricingMode(SpaPricingMode pricingMode) { this.pricingMode = pricingMode; }

    public BigDecimal getUniformPrice() { return uniformPrice; }
    public void setUniformPrice(BigDecimal uniformPrice) { this.uniformPrice = uniformPrice; }

    public BigDecimal getUniformCouplePrice() { return uniformCouplePrice; }
    public void setUniformCouplePrice(BigDecimal uniformCouplePrice) { this.uniformCouplePrice = uniformCouplePrice; }

    public BigDecimal getEffectivePrice() { return effectivePrice; }
    public void setEffectivePrice(BigDecimal effectivePrice) { this.effectivePrice = effectivePrice; }

    public BigDecimal getEffectiveCouplePrice() { return effectiveCouplePrice; }
    public void setEffectiveCouplePrice(BigDecimal effectiveCouplePrice) { this.effectiveCouplePrice = effectiveCouplePrice; }

    public String getAppliedRoomType() { return appliedRoomType; }
    public void setAppliedRoomType(String appliedRoomType) { this.appliedRoomType = appliedRoomType; }

    public boolean isHasCustomRoomPrice() { return hasCustomRoomPrice; }
    public void setHasCustomRoomPrice(boolean hasCustomRoomPrice) { this.hasCustomRoomPrice = hasCustomRoomPrice; }

    public boolean isSupportsCouple() { return supportsCouple; }
    public void setSupportsCouple(boolean supportsCouple) { this.supportsCouple = supportsCouple; }

    public boolean isAvailable() { return available; }
    public void setAvailable(boolean available) { this.available = available; }

    public List<SpaRoomTypePriceDto> getRoomTypePrices() { return roomTypePrices; }
    public void setRoomTypePrices(List<SpaRoomTypePriceDto> roomTypePrices) {
        this.roomTypePrices = roomTypePrices != null ? roomTypePrices : new ArrayList<>();
    }
}
