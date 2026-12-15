package com.hotel.backend.dto;

import jakarta.validation.constraints.Size;

public class UpdateGuestReminderRequest {

    @Size(max = 160)
    private String title;

    @Size(max = 1000)
    private String text;

    @Size(max = 40)
    private String room;

    @Size(max = 120)
    private String guestName;

    @Size(max = 120)
    private String assignedTo;

    @Size(max = 60)
    private String dueTime;

    @Size(max = 60)
    private String dueDate;

    @Size(max = 120)
    private String dueDateTime;

    private String priority;
    private String status;
    private Integer leadMinutes;
    private Long requestedAtMs;
    private Long alertAtMs;

    @Size(max = 1000)
    private String specialInstructions;

    private String alarmState;
    private Long alarmFiredAtMs;
    private Integer snoozeCount;

    public UpdateGuestReminderRequest() {}

    public String getTitle() { return title; }
    public void setTitle(String title) { this.title = title; }

    public String getText() { return text; }
    public void setText(String text) { this.text = text; }

    public String getRoom() { return room; }
    public void setRoom(String room) { this.room = room; }

    public String getGuestName() { return guestName; }
    public void setGuestName(String guestName) { this.guestName = guestName; }

    public String getAssignedTo() { return assignedTo; }
    public void setAssignedTo(String assignedTo) { this.assignedTo = assignedTo; }

    public String getDueTime() { return dueTime; }
    public void setDueTime(String dueTime) { this.dueTime = dueTime; }

    public String getDueDate() { return dueDate; }
    public void setDueDate(String dueDate) { this.dueDate = dueDate; }

    public String getDueDateTime() { return dueDateTime; }
    public void setDueDateTime(String dueDateTime) { this.dueDateTime = dueDateTime; }

    public String getPriority() { return priority; }
    public void setPriority(String priority) { this.priority = priority; }

    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }

    public Integer getLeadMinutes() { return leadMinutes; }
    public void setLeadMinutes(Integer leadMinutes) { this.leadMinutes = leadMinutes; }

    public Long getRequestedAtMs() { return requestedAtMs; }
    public void setRequestedAtMs(Long requestedAtMs) { this.requestedAtMs = requestedAtMs; }

    public Long getAlertAtMs() { return alertAtMs; }
    public void setAlertAtMs(Long alertAtMs) { this.alertAtMs = alertAtMs; }

    public String getSpecialInstructions() { return specialInstructions; }
    public void setSpecialInstructions(String specialInstructions) { this.specialInstructions = specialInstructions; }

    public String getAlarmState() { return alarmState; }
    public void setAlarmState(String alarmState) { this.alarmState = alarmState; }

    public Long getAlarmFiredAtMs() { return alarmFiredAtMs; }
    public void setAlarmFiredAtMs(Long alarmFiredAtMs) { this.alarmFiredAtMs = alarmFiredAtMs; }

    public Integer getSnoozeCount() { return snoozeCount; }
    public void setSnoozeCount(Integer snoozeCount) { this.snoozeCount = snoozeCount; }
}
