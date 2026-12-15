package com.hotel.backend.dto;

import com.hotel.backend.model.LostFoundItem;

public class LostFoundItemDto {
    private String id;
    private String name;
    private String category;
    private String foundLocation;
    private String foundDate;
    private boolean sensitive;
    private String photo;
    private String loggedBy;
    private String lifecycleStatus;
    private boolean claimed;
    private String claimedRoom;
    private String claimedByName;

    public static LostFoundItemDto fromEntity(LostFoundItem entity, boolean maskSensitive) {
        LostFoundItemDto dto = new LostFoundItemDto();
        dto.setId(String.valueOf(entity.getId()));
        dto.setName(entity.getName());
        dto.setCategory(entity.getCategory());
        dto.setFoundLocation(entity.getFoundLocation());
        dto.setFoundDate(entity.getFoundDate());
        dto.setSensitive(entity.isSensitive());
        dto.setPhoto((maskSensitive && entity.isSensitive()) ? null : entity.getPhoto());
        dto.setLoggedBy(entity.getLoggedBy());
        dto.setLifecycleStatus(entity.getLifecycleStatus());
        dto.setClaimed(entity.isClaimed());
        dto.setClaimedRoom(entity.getClaimedRoom());
        dto.setClaimedByName(entity.getClaimedByName());
        return dto;
    }

    public String getId() { return id; }
    public void setId(String id) { this.id = id; }

    public String getName() { return name; }
    public void setName(String name) { this.name = name; }

    public String getCategory() { return category; }
    public void setCategory(String category) { this.category = category; }

    public String getFoundLocation() { return foundLocation; }
    public void setFoundLocation(String foundLocation) { this.foundLocation = foundLocation; }

    public String getFoundDate() { return foundDate; }
    public void setFoundDate(String foundDate) { this.foundDate = foundDate; }

    public boolean isSensitive() { return sensitive; }
    public void setSensitive(boolean sensitive) { this.sensitive = sensitive; }

    public String getPhoto() { return photo; }
    public void setPhoto(String photo) { this.photo = photo; }

    public String getLoggedBy() { return loggedBy; }
    public void setLoggedBy(String loggedBy) { this.loggedBy = loggedBy; }

    public String getLifecycleStatus() { return lifecycleStatus; }
    public void setLifecycleStatus(String lifecycleStatus) { this.lifecycleStatus = lifecycleStatus; }

    public boolean isClaimed() { return claimed; }
    public void setClaimed(boolean claimed) { this.claimed = claimed; }

    public String getClaimedRoom() { return claimedRoom; }
    public void setClaimedRoom(String claimedRoom) { this.claimedRoom = claimedRoom; }

    public String getClaimedByName() { return claimedByName; }
    public void setClaimedByName(String claimedByName) { this.claimedByName = claimedByName; }
}
