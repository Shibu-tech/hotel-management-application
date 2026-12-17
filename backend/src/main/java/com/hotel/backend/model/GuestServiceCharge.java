package com.hotel.backend.model;

import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.persistence.*;
import org.hibernate.annotations.CreationTimestamp;

import java.math.BigDecimal;
import java.time.LocalDateTime;

@Entity
@Table(
    name = "guest_service_charges",
    indexes = {
        @Index(name = "idx_guest_svc_charges_stay", columnList = "hotel_id, room_number, stay_ref")
    }
)
public class GuestServiceCharge {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @JsonIgnore
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "hotel_id", nullable = false)
    private Hotel hotel;

    @Column(name = "room_number", nullable = false, length = 40)
    private String roomNumber;

    @Column(name = "stay_ref", length = 80)
    private String stayRef;

    @Column(name = "reference", length = 60)
    private String reference;

    @Column(nullable = false, length = 240)
    private String label;

    @Column(nullable = false, precision = 12, scale = 2)
    private BigDecimal amount = BigDecimal.ZERO;

    @CreationTimestamp
    @Column(name = "created_at", updatable = false)
    private LocalDateTime createdAt;

    public GuestServiceCharge() {}

    public GuestServiceCharge(Hotel hotel, String roomNumber, String stayRef, String reference, String label, BigDecimal amount) {
        this.hotel = hotel;
        this.roomNumber = roomNumber;
        this.stayRef = stayRef;
        this.reference = reference;
        this.label = label;
        this.amount = amount != null ? amount : BigDecimal.ZERO;
    }

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }

    public Hotel getHotel() { return hotel; }
    public void setHotel(Hotel hotel) { this.hotel = hotel; }

    public String getRoomNumber() { return roomNumber; }
    public void setRoomNumber(String roomNumber) { this.roomNumber = roomNumber; }

    public String getStayRef() { return stayRef; }
    public void setStayRef(String stayRef) { this.stayRef = stayRef; }

    public String getReference() { return reference; }
    public void setReference(String reference) { this.reference = reference; }

    public String getLabel() { return label; }
    public void setLabel(String label) { this.label = label; }

    public BigDecimal getAmount() { return amount; }
    public void setAmount(BigDecimal amount) { this.amount = amount; }

    public LocalDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(LocalDateTime createdAt) { this.createdAt = createdAt; }
}
