package com.hotel.backend.model;

import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.persistence.*;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.OnDelete;
import org.hibernate.annotations.OnDeleteAction;
import org.hibernate.annotations.UpdateTimestamp;

import java.time.LocalDateTime;

@Entity
@Table(
    name = "guest_reminders",
    indexes = {
        @Index(name = "idx_guest_reminder_hotel", columnList = "hotel_id"),
        @Index(name = "idx_guest_reminder_hotel_room", columnList = "hotel_id, room_number"),
        @Index(name = "idx_guest_reminder_status", columnList = "hotel_id, status")
    }
)
public class GuestReminder {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @JsonIgnore
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "hotel_id", nullable = false)
    @OnDelete(action = OnDeleteAction.CASCADE)
    private Hotel hotel;

    @Column(name = "room_number", nullable = false, length = 40)
    private String roomNumber;

    @Column(name = "guest_name", nullable = false, length = 120)
    private String guestName;

    @Column(name = "booking_ref", length = 80)
    private String bookingRef;

    @Column(nullable = false, length = 160)
    private String title;

    @Column(length = 1000)
    private String description;

    @Column(name = "special_instructions", length = 1000)
    private String specialInstructions;

    @Column(name = "due_date", length = 60)
    private String dueDate;

    @Column(name = "due_time", length = 60)
    private String dueTime;

    @Column(name = "due_date_time", length = 120)
    private String dueDateTime;

    @Column(nullable = false, length = 30)
    private String status = "pending";

    @Column(nullable = false, length = 30)
    private String priority = "normal";

    @Column(length = 60)
    private String category;

    @Column(name = "created_by", length = 120)
    private String createdBy;

    @Column(name = "assigned_to", length = 120)
    private String assignedTo;

    @Column(name = "lead_minutes")
    private Integer leadMinutes = 15;

    @Column(name = "requested_at_ms")
    private Long requestedAtMs;

    @Column(name = "alert_at_ms")
    private Long alertAtMs;

    @Column(name = "case_ref", length = 60)
    private String caseRef;

    @Column(name = "alarm_state", length = 30)
    private String alarmState = "scheduled";

    @Column(name = "alarm_fired_at_ms")
    private Long alarmFiredAtMs;

    @Column(name = "snooze_count")
    private Integer snoozeCount = 0;

    @CreationTimestamp
    @Column(name = "created_at", updatable = false)
    private LocalDateTime createdAt;

    @UpdateTimestamp
    @Column(name = "updated_at")
    private LocalDateTime updatedAt;

    public GuestReminder() {}

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }

    public Hotel getHotel() { return hotel; }
    public void setHotel(Hotel hotel) { this.hotel = hotel; }

    public String getRoomNumber() { return roomNumber; }
    public void setRoomNumber(String roomNumber) { this.roomNumber = roomNumber; }

    public String getGuestName() { return guestName; }
    public void setGuestName(String guestName) { this.guestName = guestName; }

    public String getBookingRef() { return bookingRef; }
    public void setBookingRef(String bookingRef) { this.bookingRef = bookingRef; }

    public String getTitle() { return title; }
    public void setTitle(String title) { this.title = title; }

    public String getDescription() { return description; }
    public void setDescription(String description) { this.description = description; }

    public String getSpecialInstructions() { return specialInstructions; }
    public void setSpecialInstructions(String specialInstructions) { this.specialInstructions = specialInstructions; }

    public String getDueDate() { return dueDate; }
    public void setDueDate(String dueDate) { this.dueDate = dueDate; }

    public String getDueTime() { return dueTime; }
    public void setDueTime(String dueTime) { this.dueTime = dueTime; }

    public String getDueDateTime() { return dueDateTime; }
    public void setDueDateTime(String dueDateTime) { this.dueDateTime = dueDateTime; }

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

    public String getAlarmState() { return alarmState; }
    public void setAlarmState(String alarmState) { this.alarmState = alarmState; }

    public Long getAlarmFiredAtMs() { return alarmFiredAtMs; }
    public void setAlarmFiredAtMs(Long alarmFiredAtMs) { this.alarmFiredAtMs = alarmFiredAtMs; }

    public Integer getSnoozeCount() { return snoozeCount; }
    public void setSnoozeCount(Integer snoozeCount) { this.snoozeCount = snoozeCount; }

    public LocalDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(LocalDateTime createdAt) { this.createdAt = createdAt; }

    public LocalDateTime getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(LocalDateTime updatedAt) { this.updatedAt = updatedAt; }
}
