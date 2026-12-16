package com.hotel.backend.dto;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.hotel.backend.model.GuestLostReport;

import java.util.ArrayList;
import java.util.List;

public class GuestLostReportDto {
    private static final ObjectMapper MAPPER = new ObjectMapper();

    private String id;
    private String ref;
    private String room;
    private String guestName;
    private String guestPhone;
    private String itemName;
    private String category;
    private String description;
    private String dateLost;
    private String timeLost;
    private String lastLocation;
    private String photoUrl;
    private String additionalInfo;
    private String status;
    private String submittedAt;
    private String staffNotes;
    private String matchedFoundItemId;
    private List<HistoryEntry> history = new ArrayList<>();

    public static class HistoryEntry {
        private String at;
        private String status;
        private String note;

        public HistoryEntry() {}

        public HistoryEntry(String at, String status, String note) {
            this.at = at;
            this.status = status;
            this.note = note;
        }

        public String getAt() { return at; }
        public void setAt(String at) { this.at = at; }

        public String getStatus() { return status; }
        public void setStatus(String status) { this.status = status; }

        public String getNote() { return note; }
        public void setNote(String note) { this.note = note; }
    }

    public static GuestLostReportDto fromEntity(GuestLostReport entity) {
        GuestLostReportDto dto = new GuestLostReportDto();
        dto.setId(String.valueOf(entity.getId()));
        dto.setRef(entity.getRef());
        dto.setRoom(entity.getRoomNumber());
        dto.setGuestName(entity.getGuestName());
        dto.setGuestPhone(entity.getGuestPhone());
        dto.setItemName(entity.getItemName());
        dto.setCategory(entity.getCategory());
        dto.setDescription(entity.getDescription());
        dto.setDateLost(entity.getDateLost());
        dto.setTimeLost(entity.getTimeLost());
        dto.setLastLocation(entity.getLastLocation());
        dto.setPhotoUrl(entity.getPhotoUrl());
        dto.setAdditionalInfo(entity.getAdditionalInfo());
        dto.setStatus(entity.getStatus());
        dto.setSubmittedAt(entity.getSubmittedAt());
        dto.setStaffNotes(entity.getStaffNotes());
        dto.setMatchedFoundItemId(entity.getMatchedFoundItemId() != null ? String.valueOf(entity.getMatchedFoundItemId()) : null);
        if (entity.getHistoryJson() != null && !entity.getHistoryJson().isBlank()) {
            try {
                dto.setHistory(MAPPER.readValue(entity.getHistoryJson(), new TypeReference<List<HistoryEntry>>() {}));
            } catch (Exception ignored) {
                dto.setHistory(new ArrayList<>());
            }
        }
        return dto;
    }

    public String getId() { return id; }
    public void setId(String id) { this.id = id; }

    public String getRef() { return ref; }
    public void setRef(String ref) { this.ref = ref; }

    public String getRoom() { return room; }
    public void setRoom(String room) { this.room = room; }

    public String getGuestName() { return guestName; }
    public void setGuestName(String guestName) { this.guestName = guestName; }

    public String getGuestPhone() { return guestPhone; }
    public void setGuestPhone(String guestPhone) { this.guestPhone = guestPhone; }

    public String getItemName() { return itemName; }
    public void setItemName(String itemName) { this.itemName = itemName; }

    public String getCategory() { return category; }
    public void setCategory(String category) { this.category = category; }

    public String getDescription() { return description; }
    public void setDescription(String description) { this.description = description; }

    public String getDateLost() { return dateLost; }
    public void setDateLost(String dateLost) { this.dateLost = dateLost; }

    public String getTimeLost() { return timeLost; }
    public void setTimeLost(String timeLost) { this.timeLost = timeLost; }

    public String getLastLocation() { return lastLocation; }
    public void setLastLocation(String lastLocation) { this.lastLocation = lastLocation; }

    public String getPhotoUrl() { return photoUrl; }
    public void setPhotoUrl(String photoUrl) { this.photoUrl = photoUrl; }

    public String getAdditionalInfo() { return additionalInfo; }
    public void setAdditionalInfo(String additionalInfo) { this.additionalInfo = additionalInfo; }

    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }

    public String getSubmittedAt() { return submittedAt; }
    public void setSubmittedAt(String submittedAt) { this.submittedAt = submittedAt; }

    public String getStaffNotes() { return staffNotes; }
    public void setStaffNotes(String staffNotes) { this.staffNotes = staffNotes; }

    public String getMatchedFoundItemId() { return matchedFoundItemId; }
    public void setMatchedFoundItemId(String matchedFoundItemId) { this.matchedFoundItemId = matchedFoundItemId; }

    public List<HistoryEntry> getHistory() { return history; }
    public void setHistory(List<HistoryEntry> history) { this.history = history; }
}
