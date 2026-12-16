package com.hotel.backend.model;

import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.persistence.*;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.OnDelete;
import org.hibernate.annotations.OnDeleteAction;
import org.hibernate.annotations.UpdateTimestamp;

import java.time.LocalDateTime;

@Entity
@Table(
    name = "lost_found_claims",
    indexes = {
        @Index(name = "idx_lf_claims_hotel", columnList = "hotel_id"),
        @Index(name = "idx_lf_claims_item", columnList = "item_id")
    }
)
public class LostFoundClaim {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @JsonIgnore
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "hotel_id", nullable = false)
    @OnDelete(action = OnDeleteAction.CASCADE)
    private Hotel hotel;

    @JsonIgnore
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "item_id", nullable = false)
    @OnDelete(action = OnDeleteAction.CASCADE)
    private LostFoundItem item;

    @Column(name = "item_name", nullable = false, length = 200)
    private String itemName;

    @Column(name = "guest_name", nullable = false, length = 120)
    private String guestName;

    @Column(name = "room_number", nullable = false, length = 40)
    private String roomNumber;

    @Column(name = "booking_ref", length = 80)
    private String bookingRef;

    @Column(name = "claim_ref", length = 60)
    private String claimRef;

    @Column(name = "claim_message", length = 1000)
    private String claimMessage;

    @Column(name = "claimed_date", nullable = false, length = 80)
    private String claimedDate;

    @Column(nullable = false, length = 40)
    private String status = "pending_verification";

    @Column(name = "id_type", length = 120)
    private String idType = "Room Key & Photo ID Verification";

    @CreationTimestamp
    @Column(name = "created_at", updatable = false)
    private LocalDateTime createdAt;

    @UpdateTimestamp
    @Column(name = "updated_at")
    private LocalDateTime updatedAt;

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }

    public Hotel getHotel() { return hotel; }
    public void setHotel(Hotel hotel) { this.hotel = hotel; }

    public LostFoundItem getItem() { return item; }
    public void setItem(LostFoundItem item) { this.item = item; }

    public String getItemName() { return itemName; }
    public void setItemName(String itemName) { this.itemName = itemName; }

    public String getGuestName() { return guestName; }
    public void setGuestName(String guestName) { this.guestName = guestName; }

    public String getRoomNumber() { return roomNumber; }
    public void setRoomNumber(String roomNumber) { this.roomNumber = roomNumber; }

    public String getBookingRef() { return bookingRef; }
    public void setBookingRef(String bookingRef) { this.bookingRef = bookingRef; }

    public String getClaimRef() { return claimRef; }
    public void setClaimRef(String claimRef) { this.claimRef = claimRef; }

    public String getClaimMessage() { return claimMessage; }
    public void setClaimMessage(String claimMessage) { this.claimMessage = claimMessage; }

    public String getClaimedDate() { return claimedDate; }
    public void setClaimedDate(String claimedDate) { this.claimedDate = claimedDate; }

    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }

    public String getIdType() { return idType; }
    public void setIdType(String idType) { this.idType = idType; }

    public LocalDateTime getCreatedAt() { return createdAt; }
    public LocalDateTime getUpdatedAt() { return updatedAt; }
}
