package com.hotel.backend.model;

import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.persistence.*;
import org.hibernate.annotations.CreationTimestamp;

import java.time.LocalDateTime;

/**
 * Hotel-scoped Front Desk request category (managed by Front Desk; displayed dynamically in Guest Portal).
 */
@Entity
@Table(
    name = "front_desk_request_categories",
    uniqueConstraints = {
        @UniqueConstraint(name = "uk_fd_req_cat_hotel_name", columnNames = {"hotel_id", "name"})
    },
    indexes = {
        @Index(name = "idx_fd_req_cat_hotel", columnList = "hotel_id")
    }
)
public class FrontDeskRequestCategory {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @JsonIgnore
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "hotel_id", nullable = false)
    private Hotel hotel;

    @Column(nullable = false, length = 100)
    private String name;

    @CreationTimestamp
    @Column(name = "created_at", updatable = false)
    private LocalDateTime createdAt;

    public FrontDeskRequestCategory() {}

    public FrontDeskRequestCategory(Hotel hotel, String name) {
        this.hotel = hotel;
        this.name = name;
    }

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }

    public Hotel getHotel() { return hotel; }
    public void setHotel(Hotel hotel) { this.hotel = hotel; }

    public String getName() { return name; }
    public void setName(String name) { this.name = name; }

    public LocalDateTime getCreatedAt() { return createdAt; }
}
