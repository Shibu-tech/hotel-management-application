package com.hotel.backend.model;

import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.persistence.*;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.OnDelete;
import org.hibernate.annotations.OnDeleteAction;
import org.hibernate.annotations.UpdateTimestamp;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;

@Entity
@Table(
    name = "spa_services",
    uniqueConstraints = {
        @UniqueConstraint(name = "uk_spa_service_hotel_source", columnNames = {"hotel_id", "source_key"})
    },
    indexes = {
        @Index(name = "idx_spa_services_hotel", columnList = "hotel_id"),
        @Index(name = "idx_spa_services_hotel_avail", columnList = "hotel_id, available")
    }
)
public class SpaService {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @JsonIgnore
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "hotel_id", nullable = false)
    @OnDelete(action = OnDeleteAction.CASCADE)
    private Hotel hotel;

    @Column(name = "source_key", length = 64)
    private String sourceKey;

    @Column(nullable = false, length = 150)
    private String name;

    @Column(nullable = false, length = 80)
    private String category;

    @Column(name = "duration_label", nullable = false, length = 40)
    private String durationLabel;

    @Column(name = "duration_mins", nullable = false)
    private Integer durationMins = 60;

    @Column(length = 1000)
    private String description;

    @Column(name = "image_url", columnDefinition = "TEXT")
    private String imageUrl;

    @Enumerated(EnumType.STRING)
    @Column(name = "pricing_mode", nullable = false, length = 32)
    private SpaPricingMode pricingMode = SpaPricingMode.UNIFORM;

    @Column(name = "uniform_price", nullable = false, precision = 12, scale = 2)
    private BigDecimal uniformPrice = BigDecimal.ZERO;

    @Column(name = "uniform_couple_price", nullable = false, precision = 12, scale = 2)
    private BigDecimal uniformCouplePrice = BigDecimal.ZERO;

    @Column(name = "supports_couple", nullable = false)
    private boolean supportsCouple = true;

    @Column(nullable = false)
    private boolean available = true;

    @OneToMany(mappedBy = "spaService", cascade = CascadeType.ALL, orphanRemoval = true, fetch = FetchType.EAGER)
    @OrderBy("roomType ASC")
    private List<SpaServiceRoomPrice> roomPrices = new ArrayList<>();

    @CreationTimestamp
    @Column(name = "created_at", updatable = false)
    private LocalDateTime createdAt;

    @UpdateTimestamp
    @Column(name = "updated_at")
    private LocalDateTime updatedAt;

    public SpaService() {}

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }

    public Hotel getHotel() { return hotel; }
    public void setHotel(Hotel hotel) { this.hotel = hotel; }

    public String getSourceKey() { return sourceKey; }
    public void setSourceKey(String sourceKey) { this.sourceKey = sourceKey; }

    public String getName() { return name; }
    public void setName(String name) { this.name = name; }

    public String getCategory() { return category; }
    public void setCategory(String category) { this.category = category; }

    public String getDurationLabel() { return durationLabel; }
    public void setDurationLabel(String durationLabel) { this.durationLabel = durationLabel; }

    public Integer getDurationMins() { return durationMins; }
    public void setDurationMins(Integer durationMins) { this.durationMins = durationMins; }

    public String getDescription() { return description; }
    public void setDescription(String description) { this.description = description; }

    public String getImageUrl() { return imageUrl; }
    public void setImageUrl(String imageUrl) { this.imageUrl = imageUrl; }

    public SpaPricingMode getPricingMode() { return pricingMode; }
    public void setPricingMode(SpaPricingMode pricingMode) { this.pricingMode = pricingMode; }

    public BigDecimal getUniformPrice() { return uniformPrice; }
    public void setUniformPrice(BigDecimal uniformPrice) { this.uniformPrice = uniformPrice; }

    public BigDecimal getUniformCouplePrice() { return uniformCouplePrice; }
    public void setUniformCouplePrice(BigDecimal uniformCouplePrice) { this.uniformCouplePrice = uniformCouplePrice; }

    public boolean isSupportsCouple() { return supportsCouple; }
    public void setSupportsCouple(boolean supportsCouple) { this.supportsCouple = supportsCouple; }

    public boolean isAvailable() { return available; }
    public void setAvailable(boolean available) { this.available = available; }

    public List<SpaServiceRoomPrice> getRoomPrices() { return roomPrices; }
    public void setRoomPrices(List<SpaServiceRoomPrice> roomPrices) {
        this.roomPrices = roomPrices != null ? roomPrices : new ArrayList<>();
    }

    public LocalDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(LocalDateTime createdAt) { this.createdAt = createdAt; }

    public LocalDateTime getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(LocalDateTime updatedAt) { this.updatedAt = updatedAt; }
}
