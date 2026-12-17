package com.hotel.backend.dto;

import com.hotel.backend.model.SpaPricingMode;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.util.List;

public class UpsertSpaServiceRequest {

    @NotBlank(message = "Service name is required")
    @Size(max = 150, message = "Service name must be at most 150 characters")
    private String name;

    @NotBlank(message = "Category is required")
    @Size(max = 80, message = "Category must be at most 80 characters")
    private String category;

    @Size(max = 40, message = "Duration label must be at most 40 characters")
    private String duration;

    @Min(value = 5, message = "Duration must be at least 5 minutes")
    private Integer durationMins;

    @Size(max = 1000, message = "Description must be at most 1000 characters")
    private String desc;

    @Size(max = 500, message = "Image URL must be at most 500 characters")
    private String image;

    @NotNull(message = "Pricing mode is required")
    private SpaPricingMode pricingMode;

    @NotNull(message = "Uniform price is required")
    @DecimalMin(value = "0.00", message = "Uniform price cannot be negative")
    private BigDecimal uniformPrice;

    @DecimalMin(value = "0.00", message = "Couple price cannot be negative")
    private BigDecimal uniformCouplePrice;

    private Boolean supportsCouple;
    private Boolean available;
    private List<SpaRoomTypePriceDto> roomTypePrices;

    public UpsertSpaServiceRequest() {}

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

    public Boolean getSupportsCouple() { return supportsCouple; }
    public void setSupportsCouple(Boolean supportsCouple) { this.supportsCouple = supportsCouple; }

    public Boolean getAvailable() { return available; }
    public void setAvailable(Boolean available) { this.available = available; }

    public List<SpaRoomTypePriceDto> getRoomTypePrices() { return roomTypePrices; }
    public void setRoomTypePrices(List<SpaRoomTypePriceDto> roomTypePrices) { this.roomTypePrices = roomTypePrices; }
}
