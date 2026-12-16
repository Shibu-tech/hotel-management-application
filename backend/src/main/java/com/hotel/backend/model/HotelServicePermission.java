package com.hotel.backend.model;

import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.persistence.*;
import org.hibernate.annotations.OnDelete;
import org.hibernate.annotations.OnDeleteAction;
import org.hibernate.annotations.UpdateTimestamp;

import java.time.LocalDateTime;

@Entity
@Table(
    name = "hotel_service_permissions",
    uniqueConstraints = {
        @UniqueConstraint(name = "uk_hsp_hotel_service", columnNames = {"hotel_id", "service_key"})
    },
    indexes = {
        @Index(name = "idx_hsp_hotel", columnList = "hotel_id"),
        @Index(name = "idx_hsp_service", columnList = "service_key")
    }
)
public class HotelServicePermission {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @JsonIgnore
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "hotel_id", nullable = false)
    @OnDelete(action = OnDeleteAction.CASCADE)
    private Hotel hotel;

    @Column(name = "service_key", nullable = false, length = 64)
    private String serviceKey;

    @Column(name = "super_admin_allowed", nullable = false)
    private boolean superAdminAllowed = true;

    @Column(name = "gm_enabled", nullable = false)
    private boolean gmEnabled = true;

    @Column(name = "updated_by", length = 150)
    private String updatedBy;

    @UpdateTimestamp
    @Column(name = "updated_at")
    private LocalDateTime updatedAt;

    public HotelServicePermission() {}

    public HotelServicePermission(Hotel hotel, String serviceKey, boolean superAdminAllowed, boolean gmEnabled, String updatedBy) {
        this.hotel = hotel;
        this.serviceKey = serviceKey;
        this.superAdminAllowed = superAdminAllowed;
        this.gmEnabled = gmEnabled;
        this.updatedBy = updatedBy;
    }

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }

    public Hotel getHotel() { return hotel; }
    public void setHotel(Hotel hotel) { this.hotel = hotel; }

    public String getServiceKey() { return serviceKey; }
    public void setServiceKey(String serviceKey) { this.serviceKey = serviceKey; }

    public boolean isSuperAdminAllowed() { return superAdminAllowed; }
    public void setSuperAdminAllowed(boolean superAdminAllowed) { this.superAdminAllowed = superAdminAllowed; }

    public boolean isGmEnabled() { return gmEnabled; }
    public void setGmEnabled(boolean gmEnabled) { this.gmEnabled = gmEnabled; }

    public String getUpdatedBy() { return updatedBy; }
    public void setUpdatedBy(String updatedBy) { this.updatedBy = updatedBy; }

    public LocalDateTime getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(LocalDateTime updatedAt) { this.updatedAt = updatedAt; }
}
