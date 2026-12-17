package com.hotel.backend.model;

import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.persistence.*;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.OnDelete;
import org.hibernate.annotations.OnDeleteAction;
import org.hibernate.annotations.UpdateTimestamp;

import java.math.BigDecimal;
import java.time.LocalDateTime;

@Entity
@Table(
    name = "spa_service_room_prices",
    uniqueConstraints = {
        @UniqueConstraint(name = "uk_spa_room_price_type", columnNames = {"spa_service_id", "normalized_room_type"})
    },
    indexes = {
        @Index(name = "idx_spa_room_prices_service", columnList = "spa_service_id")
    }
)
public class SpaServiceRoomPrice {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @JsonIgnore
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "spa_service_id", nullable = false)
    @OnDelete(action = OnDeleteAction.CASCADE)
    private SpaService spaService;

    @Column(name = "room_type", nullable = false, length = 100)
    private String roomType;

    @Column(name = "normalized_room_type", nullable = false, length = 100)
    private String normalizedRoomType;

    @Column(name = "single_price", nullable = false, precision = 12, scale = 2)
    private BigDecimal singlePrice = BigDecimal.ZERO;

    @Column(name = "couple_price", nullable = false, precision = 12, scale = 2)
    private BigDecimal couplePrice = BigDecimal.ZERO;

    @Column(nullable = false)
    private boolean active = true;

    @CreationTimestamp
    @Column(name = "created_at", updatable = false)
    private LocalDateTime createdAt;

    @UpdateTimestamp
    @Column(name = "updated_at")
    private LocalDateTime updatedAt;

    public SpaServiceRoomPrice() {}

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }

    public SpaService getSpaService() { return spaService; }
    public void setSpaService(SpaService spaService) { this.spaService = spaService; }

    public String getRoomType() { return roomType; }
    public void setRoomType(String roomType) { this.roomType = roomType; }

    public String getNormalizedRoomType() { return normalizedRoomType; }
    public void setNormalizedRoomType(String normalizedRoomType) { this.normalizedRoomType = normalizedRoomType; }

    public BigDecimal getSinglePrice() { return singlePrice; }
    public void setSinglePrice(BigDecimal singlePrice) { this.singlePrice = singlePrice; }

    public BigDecimal getCouplePrice() { return couplePrice; }
    public void setCouplePrice(BigDecimal couplePrice) { this.couplePrice = couplePrice; }

    public boolean isActive() { return active; }
    public void setActive(boolean active) { this.active = active; }

    public LocalDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(LocalDateTime createdAt) { this.createdAt = createdAt; }

    public LocalDateTime getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(LocalDateTime updatedAt) { this.updatedAt = updatedAt; }
}
