package com.hotel.backend.model;

import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.persistence.*;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;

import java.math.BigDecimal;
import java.time.LocalDateTime;

/**
 * A hotel-defined room type (e.g. KNG / "Grand Deluxe Ocean King") with ONE fixed nightly price.
 * Every room of that type gets this price on its guest folio when a stay is added.
 */
@Entity
@Table(
    name = "room_types",
    uniqueConstraints = {
        @UniqueConstraint(name = "uk_room_type_hotel_tag", columnNames = {"hotel_id", "tag"})
    },
    indexes = {
        @Index(name = "idx_room_type_hotel", columnList = "hotel_id")
    }
)
public class RoomType {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @JsonIgnore
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "hotel_id", nullable = false)
    private Hotel hotel;

    /** Short code, upper-case, e.g. KNG, STE. Stored on rooms as rooms.type_tag. */
    @Column(nullable = false, length = 20)
    private String tag;

    /** Display name, e.g. "Grand Deluxe Ocean King". Stored on rooms as rooms.type_full. */
    @Column(nullable = false, length = 100)
    private String name;

    /** Fixed price per night in INR. */
    @Column(nullable = false, precision = 12, scale = 2)
    private BigDecimal price = BigDecimal.ZERO;

    /** Optional max occupancy (persons) per room of this type. NULL = Unlimited capacity. */
    @Column(name = "max_guests")
    private Integer maxGuests;

    @CreationTimestamp
    @Column(name = "created_at", updatable = false)
    private LocalDateTime createdAt;

    @UpdateTimestamp
    @Column(name = "updated_at")
    private LocalDateTime updatedAt;

    public RoomType() {}

    public RoomType(Hotel hotel, String tag, String name, BigDecimal price) {
        this(hotel, tag, name, price, null);
    }

    public RoomType(Hotel hotel, String tag, String name, BigDecimal price, Integer maxGuests) {
        this.hotel = hotel;
        this.tag = tag;
        this.name = name;
        this.price = price;
        this.maxGuests = maxGuests;
    }

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }

    public Hotel getHotel() { return hotel; }
    public void setHotel(Hotel hotel) { this.hotel = hotel; }

    public String getTag() { return tag; }
    public void setTag(String tag) { this.tag = tag; }

    public String getName() { return name; }
    public void setName(String name) { this.name = name; }

    public BigDecimal getPrice() { return price; }
    public void setPrice(BigDecimal price) { this.price = price; }

    public Integer getMaxGuests() { return maxGuests; }
    public void setMaxGuests(Integer maxGuests) { this.maxGuests = maxGuests; }

    public LocalDateTime getCreatedAt() { return createdAt; }
    public LocalDateTime getUpdatedAt() { return updatedAt; }
}
