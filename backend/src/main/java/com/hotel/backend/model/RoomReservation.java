package com.hotel.backend.model;

import jakarta.persistence.*;
import java.time.LocalDateTime;

@Entity
@Table(
    name = "room_reservations",
    uniqueConstraints = {
        @UniqueConstraint(name = "uk_room_reservations_hotel_ref", columnNames = {"hotel_id", "booking_ref"})
    }
)
public class RoomReservation {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "hotel_id", nullable = false)
    private Hotel hotel;

    @Column(name = "room_number", nullable = false, length = 40)
    private String roomNumber;

    @Column(name = "booking_ref", nullable = false, length = 80)
    private String bookingRef;

    @Column(name = "guest_name", nullable = false, length = 120)
    private String guestName;

    @Column(name = "guest_email", length = 160)
    private String guestEmail;

    @Column(name = "guest_phone", length = 60)
    private String guestPhone;

    @Column(name = "type_tag", length = 40)
    private String typeTag;

    @Column(name = "type_full", length = 100)
    private String typeFull;

    @Column(name = "check_in_date", nullable = false, length = 60)
    private String checkInDate;

    @Column(name = "check_out_date", nullable = false, length = 60)
    private String checkOutDate;

    @Column(name = "nights", nullable = false)
    private int nights = 1;

    @Column(name = "duration", length = 60)
    private String duration;

    @Column(name = "folio_balance", length = 60)
    private String folioBalance;

    @Column(name = "id_doc_type", length = 80)
    private String idDocType;

    @Column(name = "id_doc_number", length = 100)
    private String idDocNumber;

    @Column(name = "id_verified", nullable = false)
    private boolean idVerified = false;

    @Column(name = "vip", nullable = false)
    private boolean vip = false;

    @Column(name = "vip_tier", length = 60)
    private String vipTier;

    @Column(name = "status", nullable = false, length = 32)
    private String status = "EXPECTED";

    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt = LocalDateTime.now();

    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt = LocalDateTime.now();

    @PrePersist
    protected void onCreate() {
        LocalDateTime now = LocalDateTime.now();
        if (createdAt == null) createdAt = now;
        updatedAt = now;
    }

    @PreUpdate
    protected void onUpdate() {
        updatedAt = LocalDateTime.now();
    }

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }

    public Hotel getHotel() { return hotel; }
    public void setHotel(Hotel hotel) { this.hotel = hotel; }

    public String getRoomNumber() { return roomNumber; }
    public void setRoomNumber(String roomNumber) { this.roomNumber = roomNumber; }

    public String getBookingRef() { return bookingRef; }
    public void setBookingRef(String bookingRef) { this.bookingRef = bookingRef; }

    public String getGuestName() { return guestName; }
    public void setGuestName(String guestName) { this.guestName = guestName; }

    public String getGuestEmail() { return guestEmail; }
    public void setGuestEmail(String guestEmail) { this.guestEmail = guestEmail; }

    public String getGuestPhone() { return guestPhone; }
    public void setGuestPhone(String guestPhone) { this.guestPhone = guestPhone; }

    public String getTypeTag() { return typeTag; }
    public void setTypeTag(String typeTag) { this.typeTag = typeTag; }

    public String getTypeFull() { return typeFull; }
    public void setTypeFull(String typeFull) { this.typeFull = typeFull; }

    public String getCheckInDate() { return checkInDate; }
    public void setCheckInDate(String checkInDate) { this.checkInDate = checkInDate; }

    public String getCheckOutDate() { return checkOutDate; }
    public void setCheckOutDate(String checkOutDate) { this.checkOutDate = checkOutDate; }

    public int getNights() { return nights; }
    public void setNights(int nights) { this.nights = nights; }

    public String getDuration() { return duration; }
    public void setDuration(String duration) { this.duration = duration; }

    public String getFolioBalance() { return folioBalance; }
    public void setFolioBalance(String folioBalance) { this.folioBalance = folioBalance; }

    public String getIdDocType() { return idDocType; }
    public void setIdDocType(String idDocType) { this.idDocType = idDocType; }

    public String getIdDocNumber() { return idDocNumber; }
    public void setIdDocNumber(String idDocNumber) { this.idDocNumber = idDocNumber; }

    public boolean isIdVerified() { return idVerified; }
    public void setIdVerified(boolean idVerified) { this.idVerified = idVerified; }

    public boolean isVip() { return vip; }
    public void setVip(boolean vip) { this.vip = vip; }

    public String getVipTier() { return vipTier; }
    public void setVipTier(String vipTier) { this.vipTier = vipTier; }

    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }

    public LocalDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(LocalDateTime createdAt) { this.createdAt = createdAt; }

    public LocalDateTime getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(LocalDateTime updatedAt) { this.updatedAt = updatedAt; }
}
