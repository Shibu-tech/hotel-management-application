package com.hotel.backend.model;

import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.persistence.*;
import org.hibernate.annotations.CreationTimestamp;

import java.time.LocalDateTime;

/**
 * Hotel-scoped guest identity document type (e.g. Aadhaar Card, Passport, Driving License, Voter ID).
 * Managed dynamically by Front Desk and General Manager.
 */
@Entity
@Table(
    name = "guest_id_types",
    uniqueConstraints = {
        @UniqueConstraint(name = "uk_guest_id_type_hotel_name", columnNames = {"hotel_id", "name"})
    },
    indexes = {
        @Index(name = "idx_guest_id_type_hotel", columnList = "hotel_id")
    }
)
public class GuestIdType {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @JsonIgnore
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "hotel_id", nullable = false)
    private Hotel hotel;

    @Column(nullable = false, length = 80)
    private String name;

    @CreationTimestamp
    @Column(name = "created_at", updatable = false)
    private LocalDateTime createdAt;

    public GuestIdType() {}

    public GuestIdType(Hotel hotel, String name) {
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
