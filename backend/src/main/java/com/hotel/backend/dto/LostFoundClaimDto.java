package com.hotel.backend.dto;

import com.hotel.backend.model.LostFoundClaim;

public class LostFoundClaimDto {
    private String id;
    private String itemId;
    private String itemName;
    private String guestName;
    private String room;
    private String claimRef;
    private String claimMessage;
    private String claimedDate;
    private String status;
    private String idType;

    public static LostFoundClaimDto fromEntity(LostFoundClaim entity) {
        LostFoundClaimDto dto = new LostFoundClaimDto();
        dto.setId(String.valueOf(entity.getId()));
        dto.setItemId(entity.getItem() != null ? String.valueOf(entity.getItem().getId()) : null);
        dto.setItemName(entity.getItemName());
        dto.setGuestName(entity.getGuestName());
        dto.setRoom(entity.getRoomNumber());
        dto.setClaimRef(entity.getClaimRef());
        dto.setClaimMessage(entity.getClaimMessage());
        dto.setClaimedDate(entity.getClaimedDate());
        dto.setStatus(entity.getStatus());
        dto.setIdType(entity.getIdType());
        return dto;
    }

    public String getId() { return id; }
    public void setId(String id) { this.id = id; }

    public String getItemId() { return itemId; }
    public void setItemId(String itemId) { this.itemId = itemId; }

    public String getItemName() { return itemName; }
    public void setItemName(String itemName) { this.itemName = itemName; }

    public String getGuestName() { return guestName; }
    public void setGuestName(String guestName) { this.guestName = guestName; }

    public String getRoom() { return room; }
    public void setRoom(String room) { this.room = room; }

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
}
