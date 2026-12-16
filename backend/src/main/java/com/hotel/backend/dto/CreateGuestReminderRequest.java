package com.hotel.backend.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public class CreateGuestReminderRequest {

    private String room;
    private String guestName;

    @NotBlank(message = "Reminder title is required.")
    @Size(max = 160, message = "Reminder title cannot exceed 160 characters.")
    private String title;

    @Size(max = 1000, message = "Description cannot exceed 1000 characters.")
    private String text;

    @Size(max = 1000, message = "Notes cannot exceed 1000 characters.")
    private String notes;

    @Size(max = 1000, message = "Special instructions cannot exceed 1000 characters.")
    private String specialInstructions;

    @Size(max = 120)
    private String dueDateTime;

    @Size(max = 60)
    private String dueDate;

    @Size(max = 60)
    private String dueTime;

    private String priority;
    private String category;
    private String assignedTo;
    private Integer leadMinutes;
    private Long requestedAtMs;
    private Long alertAtMs;
    private String caseRef;

    public CreateGuestReminderRequest() {}

    public String getRoom() { return room; }
    public void setRoom(String room) { this.room = room; }

    public String getGuestName() { return guestName; }
    public void setGuestName(String guestName) { this.guestName = guestName; }

    public String getTitle() { return title; }
    public void setTitle(String title) { this.title = title; }

    public String getText() { return text; }
    public void setText(String text) { this.text = text; }

    public String getNotes() { return notes; }
    public void setNotes(String notes) { this.notes = notes; }

    public String getSpecialInstructions() { return specialInstructions; }
    public void setSpecialInstructions(String specialInstructions) { this.specialInstructions = specialInstructions; }

    public String getDueDateTime() { return dueDateTime; }
    public void setDueDateTime(String dueDateTime) { this.dueDateTime = dueDateTime; }

    public String getDueDate() { return dueDate; }
    public void setDueDate(String dueDate) { this.dueDate = dueDate; }

    public String getDueTime() { return dueTime; }
    public void setDueTime(String dueTime) { this.dueTime = dueTime; }

    public String getPriority() { return priority; }
    public void setPriority(String priority) { this.priority = priority; }

    public String getCategory() { return category; }
    public void setCategory(String category) { this.category = category; }

    public String getAssignedTo() { return assignedTo; }
    public void setAssignedTo(String assignedTo) { this.assignedTo = assignedTo; }

    public Integer getLeadMinutes() { return leadMinutes; }
    public void setLeadMinutes(Integer leadMinutes) { this.leadMinutes = leadMinutes; }

    public Long getRequestedAtMs() { return requestedAtMs; }
    public void setRequestedAtMs(Long requestedAtMs) { this.requestedAtMs = requestedAtMs; }

    public Long getAlertAtMs() { return alertAtMs; }
    public void setAlertAtMs(Long alertAtMs) { this.alertAtMs = alertAtMs; }

    public String getCaseRef() { return caseRef; }
    public void setCaseRef(String caseRef) { this.caseRef = caseRef; }
}
