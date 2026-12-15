package com.hotel.backend.dto;

import com.hotel.backend.model.GuestReminder;

import java.time.format.DateTimeFormatter;

public class GuestReminderDto {

    private static final DateTimeFormatter TIME_FMT = DateTimeFormatter.ofPattern("HH:mm");

    private String id;
    private String guestName;
    private String room;
    private String bookingRef;
    private String title;
    private String text;
    private String notes;
    private String specialInstructions;
    private String dueDateTime;
    private String dueDate;
    private String dueTime;
    private String status;
    private String priority;
    private String category;
    private String createdBy;
    private String assignedTo;
    private Integer leadMinutes;
    private Long requestedAtMs;
    private Long alertAtMs;
    private String caseRef;
    private String createdAt;
    private AlarmDto alarm;

    public static class AlarmDto {
        private String state;
        private Long firedAtMs;
        private Integer snoozeCount;

        public AlarmDto() {}

        public AlarmDto(String state, Long firedAtMs, Integer snoozeCount) {
            this.state = state;
            this.firedAtMs = firedAtMs;
            this.snoozeCount = snoozeCount;
        }

        public String getState() { return state; }
        public void setState(String state) { this.state = state; }

        public Long getFiredAtMs() { return firedAtMs; }
        public void setFiredAtMs(Long firedAtMs) { this.firedAtMs = firedAtMs; }

        public Integer getSnoozeCount() { return snoozeCount; }
        public void setSnoozeCount(Integer snoozeCount) { this.snoozeCount = snoozeCount; }
    }

    public GuestReminderDto() {}

    public static GuestReminderDto fromEntity(GuestReminder entity) {
        GuestReminderDto dto = new GuestReminderDto();
        dto.setId(entity.getId() != null ? String.valueOf(entity.getId()) : null);
        dto.setGuestName(entity.getGuestName());
        dto.setRoom(entity.getRoomNumber());
        dto.setBookingRef(entity.getBookingRef());
        dto.setTitle(entity.getTitle());
        dto.setText(entity.getDescription());
        dto.setNotes(entity.getSpecialInstructions());
        dto.setSpecialInstructions(entity.getSpecialInstructions());
        dto.setDueDateTime(entity.getDueDateTime());
        dto.setDueDate(entity.getDueDate());
        dto.setDueTime(entity.getDueTime());
        dto.setStatus(entity.getStatus() != null ? entity.getStatus() : "pending");
        dto.setPriority(entity.getPriority() != null ? entity.getPriority() : "normal");
        dto.setCategory(entity.getCategory());
        dto.setCreatedBy(entity.getCreatedBy());
        dto.setAssignedTo(entity.getAssignedTo());
        dto.setLeadMinutes(entity.getLeadMinutes());
        dto.setRequestedAtMs(entity.getRequestedAtMs());
        dto.setAlertAtMs(entity.getAlertAtMs());
        dto.setCaseRef(entity.getCaseRef());
        dto.setCreatedAt(entity.getCreatedAt() != null ? entity.getCreatedAt().format(TIME_FMT) : "");
        dto.setAlarm(new AlarmDto(
                entity.getAlarmState() != null ? entity.getAlarmState() : "unscheduled",
                entity.getAlarmFiredAtMs(),
                entity.getSnoozeCount() != null ? entity.getSnoozeCount() : 0
        ));
        return dto;
    }

    public String getId() { return id; }
    public void setId(String id) { this.id = id; }

    public String getGuestName() { return guestName; }
    public void setGuestName(String guestName) { this.guestName = guestName; }

    public String getRoom() { return room; }
    public void setRoom(String room) { this.room = room; }

    public String getBookingRef() { return bookingRef; }
    public void setBookingRef(String bookingRef) { this.bookingRef = bookingRef; }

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

    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }

    public String getPriority() { return priority; }
    public void setPriority(String priority) { this.priority = priority; }

    public String getCategory() { return category; }
    public void setCategory(String category) { this.category = category; }

    public String getCreatedBy() { return createdBy; }
    public void setCreatedBy(String createdBy) { this.createdBy = createdBy; }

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

    public String getCreatedAt() { return createdAt; }
    public void setCreatedAt(String createdAt) { this.createdAt = createdAt; }

    public AlarmDto getAlarm() { return alarm; }
    public void setAlarm(AlarmDto alarm) { this.alarm = alarm; }
}
