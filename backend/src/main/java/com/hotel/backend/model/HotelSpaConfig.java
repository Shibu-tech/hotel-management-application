package com.hotel.backend.model;

import jakarta.persistence.*;
import org.hibernate.annotations.OnDelete;
import org.hibernate.annotations.OnDeleteAction;
import org.hibernate.annotations.UpdateTimestamp;

import java.time.LocalDateTime;

@Entity
@Table(name = "hotel_spa_configs")
public class HotelSpaConfig {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @OneToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "hotel_id", nullable = false, unique = true)
    @OnDelete(action = OnDeleteAction.CASCADE)
    private Hotel hotel;

    @Column(name = "catalog_seeded", nullable = false)
    private boolean catalogSeeded = false;

    @Column(name = "catalog_version", nullable = false)
    private long catalogVersion = 1L;

    @Column(name = "categories_json", columnDefinition = "TEXT")
    private String categoriesJson;

    @UpdateTimestamp
    @Column(name = "updated_at")
    private LocalDateTime updatedAt;

    public HotelSpaConfig() {}

    public HotelSpaConfig(Hotel hotel, boolean catalogSeeded, long catalogVersion) {
        this.hotel = hotel;
        this.catalogSeeded = catalogSeeded;
        this.catalogVersion = catalogVersion;
    }

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }

    public Hotel getHotel() { return hotel; }
    public void setHotel(Hotel hotel) { this.hotel = hotel; }

    public boolean isCatalogSeeded() { return catalogSeeded; }
    public void setCatalogSeeded(boolean catalogSeeded) { this.catalogSeeded = catalogSeeded; }

    public long getCatalogVersion() { return catalogVersion; }
    public void setCatalogVersion(long catalogVersion) { this.catalogVersion = catalogVersion; }

    public String getCategoriesJson() { return categoriesJson; }
    public void setCategoriesJson(String categoriesJson) { this.categoriesJson = categoriesJson; }

    public void bumpVersion() { this.catalogVersion += 1L; }

    public LocalDateTime getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(LocalDateTime updatedAt) { this.updatedAt = updatedAt; }
}
