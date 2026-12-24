package com.hotel.backend.dto;

import com.hotel.backend.model.Room;
import com.hotel.backend.model.VipGuest;

import java.math.BigDecimal;
import java.time.LocalDateTime;

public class VipGuestDto {

    private Long id;
    private String memberCode;
    private String guestName;
    private String guestEmail;
    private String guestPhone;
    private String roomNumber;
    private String typeTag;
    private String typeFull;
    private String stayRef;
    private String vipTag;
    private String roomPreferences;
    private String foodPreferences;
    private String notes;
    private String verifiedBy;
    private String gmProtocol;
    private String status;
    private String checkInDate;
    private String checkOutDate;
    private String duration;
    private String folioBalance;
    private String idDocType;
    private String idDocNumber;
    private boolean idVerified;
    private boolean earlyCheckIn;
    private BigDecimal earlyCheckInFee;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;

    public static VipGuestDto fromEntity(VipGuest entity, Room activeRoom) {
        VipGuestDto dto = new VipGuestDto();
        dto.id = entity.getId();
        dto.memberCode = entity.getMemberCode();
        dto.guestName = entity.getGuestName();
        dto.guestEmail = activeRoom != null && activeRoom.getGuestEmail() != null
                ? activeRoom.getGuestEmail()
                : entity.getGuestEmail();
        dto.guestPhone = activeRoom != null && activeRoom.getGuestPhone() != null
                ? activeRoom.getGuestPhone()
                : entity.getGuestPhone();
        dto.roomNumber = activeRoom != null ? activeRoom.getRoomNumber() : entity.getRoomNumber();
        dto.typeTag = activeRoom != null ? activeRoom.getTypeTag() : entity.getTypeTag();
        dto.typeFull = activeRoom != null ? activeRoom.getTypeFull() : entity.getTypeFull();
        dto.stayRef = activeRoom != null && activeRoom.getBookingRef() != null
                ? activeRoom.getBookingRef()
                : entity.getStayRef();
        dto.vipTag = entity.getVipTag() != null ? entity.getVipTag() : "VIP";
        dto.roomPreferences = entity.getRoomPreferences();
        dto.foodPreferences = entity.getFoodPreferences();
        dto.notes = entity.getNotes();
        dto.verifiedBy = entity.getVerifiedBy();
        dto.gmProtocol = entity.getGmProtocol();
        if (activeRoom != null) {
            dto.status = activeRoom.isOccupied() ? "ACTIVE" : "EXPECTED";
            dto.checkInDate = activeRoom.getCheckInDate() != null ? activeRoom.getCheckInDate() : entity.getCheckInDate();
            dto.checkOutDate = activeRoom.getCheckOutDate() != null ? activeRoom.getCheckOutDate() : entity.getCheckOutDate();
            dto.duration = activeRoom.getDuration() != null ? activeRoom.getDuration() : entity.getDuration();
            dto.folioBalance = activeRoom.getFolioBalance() != null ? activeRoom.getFolioBalance() : entity.getFolioBalance();
            dto.idDocType = activeRoom.getIdDocType();
            dto.idDocNumber = activeRoom.getIdDocNumber();
            dto.idVerified = activeRoom.isIdVerified();
            dto.earlyCheckIn = activeRoom.isEarlyCheckIn();
            dto.earlyCheckInFee = activeRoom.getEarlyCheckInFee();
        } else {
            dto.status = entity.getStatus();
            dto.checkInDate = entity.getCheckInDate();
            dto.checkOutDate = entity.getCheckOutDate();
            dto.duration = entity.getDuration();
            dto.folioBalance = entity.getFolioBalance();
            dto.earlyCheckInFee = BigDecimal.ZERO;
        }
        dto.createdAt = entity.getCreatedAt();
        dto.updatedAt = entity.getUpdatedAt();
        return dto;
    }

    public static VipGuestDto fromActiveRoom(Room room) {
        VipGuestDto dto = new VipGuestDto();
        dto.memberCode = room.getBookingRef() != null ? "VIP-" + room.getRoomNumber() : "VIP-" + room.getRoomNumber();
        dto.guestName = room.getGuestName();
        dto.guestEmail = room.getGuestEmail();
        dto.guestPhone = room.getGuestPhone();
        dto.roomNumber = room.getRoomNumber();
        dto.typeTag = room.getTypeTag();
        dto.typeFull = room.getTypeFull();
        dto.stayRef = room.getBookingRef();
        dto.vipTag = "VIP";
        dto.roomPreferences = room.getPreferences();
        dto.status = room.isOccupied() ? "ACTIVE" : "EXPECTED";
        dto.checkInDate = room.getCheckInDate();
        dto.checkOutDate = room.getCheckOutDate();
        dto.duration = room.getDuration();
        dto.folioBalance = room.getFolioBalance();
        dto.idDocType = room.getIdDocType();
        dto.idDocNumber = room.getIdDocNumber();
        dto.idVerified = room.isIdVerified();
        dto.earlyCheckIn = room.isEarlyCheckIn();
        dto.earlyCheckInFee = room.getEarlyCheckInFee();
        dto.createdAt = room.getCreatedAt();
        dto.updatedAt = room.getUpdatedAt();
        return dto;
    }

    public Long getId() { return id; }
    public String getMemberCode() { return memberCode; }
    public String getGuestName() { return guestName; }
    public String getGuestEmail() { return guestEmail; }
    public String getGuestPhone() { return guestPhone; }
    public String getRoomNumber() { return roomNumber; }
    public String getTypeTag() { return typeTag; }
    public String getTypeFull() { return typeFull; }
    public String getStayRef() { return stayRef; }
    public String getVipTag() { return vipTag; }
    public String getRoomPreferences() { return roomPreferences; }
    public String getFoodPreferences() { return foodPreferences; }
    public String getNotes() { return notes; }
    public String getVerifiedBy() { return verifiedBy; }
    public String getGmProtocol() { return gmProtocol; }
    public String getStatus() { return status; }
    public String getCheckInDate() { return checkInDate; }
    public String getCheckOutDate() { return checkOutDate; }
    public String getDuration() { return duration; }
    public String getFolioBalance() { return folioBalance; }
    public String getIdDocType() { return idDocType; }
    public String getIdDocNumber() { return idDocNumber; }
    public boolean isIdVerified() { return idVerified; }
    public boolean isEarlyCheckIn() { return earlyCheckIn; }
    public BigDecimal getEarlyCheckInFee() { return earlyCheckInFee; }
    public LocalDateTime getCreatedAt() { return createdAt; }
    public LocalDateTime getUpdatedAt() { return updatedAt; }
}
