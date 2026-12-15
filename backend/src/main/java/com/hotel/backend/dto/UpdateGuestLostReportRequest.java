package com.hotel.backend.dto;

import jakarta.validation.constraints.Size;

public class UpdateGuestLostReportRequest {

    @Size(max = 40)
    private String status;

    @Size(max = 1000)
    private String staffNotes;

    private Long matchedFoundItemId;

    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }

    public String getStaffNotes() { return staffNotes; }
    public void setStaffNotes(String staffNotes) { this.staffNotes = staffNotes; }

    public Long getMatchedFoundItemId() { return matchedFoundItemId; }
    public void setMatchedFoundItemId(Long matchedFoundItemId) { this.matchedFoundItemId = matchedFoundItemId; }
}
