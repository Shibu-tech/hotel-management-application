package com.hotel.backend.model;

import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.persistence.*;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;

import java.time.LocalDateTime;

@Entity
@Table(
    name = "vip_guests",
    indexes = {
        @Index(name = "idx_vip_guests_hotel_status", columnList = "hotel_id, status"),
        @Index(name = "idx_vip_guests_hotel_room", columnList = "hotel_id, room_number"),
        @Index(name = "idx_vip_guests_stay_ref", columnList = "hotel_id, stay_ref")
    }
)
public class VipGuest {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @JsonIgnore
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "hotel_id", nullable = false)
    private Hotel hotel;

    @Column(name = "member_code", nullable = false, length = 40)
    private String memberCode;

    @Column(name = "guest_name", nullable = false, length = 120)
    private String guestName;

    @Column(name = "guest_email", length = 160)
    private String guestEmail;

    @Column(name = "guest_phone", length = 60)
    private String guestPhone;

    @Column(name = "room_number", length = 40)
    private String roomNumber;

    @Column(name = "type_tag", length = 40)
    private String typeTag;

    @Column(name = "type_full", length = 100)
    private String typeFull;

    @Column(name = "stay_ref", length = 80)
    private String stayRef;

    @Column(name = "vip_tag", nullable = false, length = 60)
    private String vipTag = "VIP";

    @Column(name = "room_preferences", length = 1000)
    private String roomPreferences;

    @Column(name = "food_preferences", length = 1000)
    private String foodPreferences;

    @Column(name = "notes", length = 2000)
    private String notes;

    @Column(name = "verified_by", length = 120)
    private String verifiedBy;

    @Column(name = "gm_protocol", length = 255)
    private String gmProtocol;

    @Column(name = "status", nullable = false, length = 32)
    private String status = "ACTIVE";

    @Column(name = "check_in_date", length = 60)
    private String checkInDate;

    @Column(name = "check_out_date", length = 60)
    private String checkOutDate;

    @Column(name = "duration", length = 60)
    private String duration;

    @Column(name = "folio_balance", length = 60)
    private String folioBalance;

    @CreationTimestamp
    @Column(name = "created_at", updatable = false)
    private LocalDateTime createdAt;

    @UpdateTimestamp
    @Column(name = "updated_at")
    private LocalDateTime updatedAt;

    public VipGuest() {}

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }

    public Hotel getHotel() { return hotel; }
    public void setHotel(Hotel hotel) { this.hotel = hotel; }

    public String getMemberCode() { return memberCode; }
    public void setMemberCode(String memberCode) { this.memberCode = memberCode; }

    public String getGuestName() { return guestName; }
    public void setGuestName(String guestName) { this.guestName = guestName; }

    public String getGuestEmail() { return guestEmail; }
    public void setGuestEmail(String guestEmail) { this.guestEmail = guestEmail; }

    public String getGuestPhone() { return guestPhone; }
    public void setGuestPhone(String guestPhone) { this.guestPhone = guestPhone; }

    public String getRoomNumber() { return roomNumber; }
    public void setRoomNumber(String roomNumber) { this.roomNumber = roomNumber; }

    public String getTypeTag() { return typeTag; }
    public void setTypeTag(String typeTag) { this.typeTag = typeTag; }

    public String getTypeFull() { return typeFull; }
    public void setTypeFull(String typeFull) { this.typeFull = typeFull; }

    public String getStayRef() { return stayRef; }
    public void setStayRef(String stayRef) { this.stayRef = stayRef; }

    public String getVipTag() { return vipTag; }
    public void setVipTag(String vipTag) { this.vipTag = vipTag; }

    public String getRoomPreferences() { return roomPreferences; }
    public void setRoomPreferences(String roomPreferences) { this.roomPreferences = roomPreferences; }

    public String getFoodPreferences() { return foodPreferences; }
    public void setFoodPreferences(String foodPreferences) { this.foodPreferences = foodPreferences; }

    public String getNotes() { return notes; }
    public void setNotes(String notes) { this.notes = notes; }

    public String getVerifiedBy() { return verifiedBy; }
    public void setVerifiedBy(String verifiedBy) { this.verifiedBy = verifiedBy; }

    public String getGmProtocol() { return gmProtocol; }
    public void setGmProtocol(String gmProtocol) { this.gmProtocol = gmProtocol; }

    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }

    public String getCheckInDate() { return checkInDate; }
    public void setCheckInDate(String checkInDate) { this.checkInDate = checkInDate; }

    public String getCheckOutDate() { return checkOutDate; }
    public void setCheckOutDate(String checkOutDate) { this.checkOutDate = checkOutDate; }

    public String getDuration() { return duration; }
    public void setDuration(String duration) { this.duration = duration; }

    public String getFolioBalance() { return folioBalance; }
    public void setFolioBalance(String folioBalance) { this.folioBalance = folioBalance; }

    public LocalDateTime getCreatedAt() { return createdAt; }
    public LocalDateTime getUpdatedAt() { return updatedAt; }
}
