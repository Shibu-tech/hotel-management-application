package com.hotel.backend.model;

import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.persistence.*;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;

import java.time.LocalDateTime;

@Entity
@Table(
    name = "maintenance_issues",
    indexes = {
        @Index(name = "idx_maint_issues_hotel_room", columnList = "hotel_id, room_number"),
        @Index(name = "idx_maint_issues_stay_active", columnList = "hotel_id, room_number, stay_ref, active_for_guest"),
        @Index(name = "idx_maint_issues_assignee", columnList = "hotel_id, assignee_id"),
        @Index(name = "idx_maint_issues_ref", columnList = "hotel_id, issue_ref")
    }
)
public class MaintenanceIssue {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @JsonIgnore
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "hotel_id", nullable = false)
    private Hotel hotel;

    @Column(name = "room_number", nullable = false, length = 40)
    private String roomNumber;

    @Column(name = "stay_ref", length = 80)
    private String stayRef;

    @Column(name = "guest_name", length = 120)
    private String guestName;

    @Column(name = "guest_email", length = 160)
    private String guestEmail;

    @Column(name = "guest_phone", length = 60)
    private String guestPhone;

    @Column(name = "issue_ref", nullable = false, length = 60)
    private String issueRef;

    @Column(name = "category", nullable = false, length = 100)
    private String category;

    @Column(name = "subcategory", length = 120)
    private String subcategory;

    @Column(name = "title", nullable = false, length = 240)
    private String title;

    @Column(name = "description", nullable = false, length = 2000)
    private String description;

    @Column(name = "priority", nullable = false, length = 20)
    private String priority = "normal";

    @Column(name = "photo_url", columnDefinition = "TEXT")
    private String photoUrl;

    @Column(name = "status", nullable = false, length = 40)
    private String status = "Unassigned";

    @Column(name = "assignee_id")
    private Long assigneeId;

    @Column(name = "assignee_employee_code", length = 40)
    private String assigneeEmployeeCode;

    @Column(name = "assignee_name", length = 120)
    private String assigneeName;

    @Column(name = "timeline_json", columnDefinition = "TEXT")
    private String timelineJson;

    @Column(name = "active_for_guest", nullable = false)
    private boolean activeForGuest = true;

    @Column(name = "completion_message", length = 1000)
    private String completionMessage;

    @Column(name = "completion_photo_url", columnDefinition = "TEXT")
    private String completionPhotoUrl;

    @Column(name = "blocker_reason", length = 1000)
    private String blockerReason;

    @Column(name = "blocker_decision", length = 24)
    private String blockerDecision;

    @Column(name = "reassign_requested", nullable = false)
    private boolean reassignRequested = false;

    @Column(name = "reassign_reason", length = 1000)
    private String reassignReason;

    @Column(name = "reassigned_from_id")
    private Long reassignedFromId;

    @Column(name = "reassigned_from_name", length = 120)
    private String reassignedFromName;

    @Column(name = "acknowledged_at")
    private LocalDateTime acknowledgedAt;

    @Column(name = "delivered_at")
    private LocalDateTime deliveredAt;

    @CreationTimestamp
    @Column(name = "created_at", updatable = false)
    private LocalDateTime createdAt;

    @UpdateTimestamp
    @Column(name = "updated_at")
    private LocalDateTime updatedAt;

    public MaintenanceIssue() {}

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }

    public Hotel getHotel() { return hotel; }
    public void setHotel(Hotel hotel) { this.hotel = hotel; }

    public String getRoomNumber() { return roomNumber; }
    public void setRoomNumber(String roomNumber) { this.roomNumber = roomNumber; }

    public String getStayRef() { return stayRef; }
    public void setStayRef(String stayRef) { this.stayRef = stayRef; }

    public String getGuestName() { return guestName; }
    public void setGuestName(String guestName) { this.guestName = guestName; }

    public String getGuestEmail() { return guestEmail; }
    public void setGuestEmail(String guestEmail) { this.guestEmail = guestEmail; }

    public String getGuestPhone() { return guestPhone; }
    public void setGuestPhone(String guestPhone) { this.guestPhone = guestPhone; }

    public String getIssueRef() { return issueRef; }
    public void setIssueRef(String issueRef) { this.issueRef = issueRef; }

    public String getCategory() { return category; }
    public void setCategory(String category) { this.category = category; }

    public String getSubcategory() { return subcategory; }
    public void setSubcategory(String subcategory) { this.subcategory = subcategory; }

    public String getTitle() { return title; }
    public void setTitle(String title) { this.title = title; }

    public String getDescription() { return description; }
    public void setDescription(String description) { this.description = description; }

    public String getPriority() { return priority; }
    public void setPriority(String priority) { this.priority = priority; }

    public String getPhotoUrl() { return photoUrl; }
    public void setPhotoUrl(String photoUrl) { this.photoUrl = photoUrl; }

    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }

    public Long getAssigneeId() { return assigneeId; }
    public void setAssigneeId(Long assigneeId) { this.assigneeId = assigneeId; }

    public String getAssigneeEmployeeCode() { return assigneeEmployeeCode; }
    public void setAssigneeEmployeeCode(String assigneeEmployeeCode) { this.assigneeEmployeeCode = assigneeEmployeeCode; }

    public String getAssigneeName() { return assigneeName; }
    public void setAssigneeName(String assigneeName) { this.assigneeName = assigneeName; }

    public String getTimelineJson() { return timelineJson; }
    public void setTimelineJson(String timelineJson) { this.timelineJson = timelineJson; }

    public boolean isActiveForGuest() { return activeForGuest; }
    public void setActiveForGuest(boolean activeForGuest) { this.activeForGuest = activeForGuest; }

    public String getCompletionMessage() { return completionMessage; }
    public void setCompletionMessage(String completionMessage) { this.completionMessage = completionMessage; }

    public String getCompletionPhotoUrl() { return completionPhotoUrl; }
    public void setCompletionPhotoUrl(String completionPhotoUrl) { this.completionPhotoUrl = completionPhotoUrl; }

    public String getBlockerReason() { return blockerReason; }
    public void setBlockerReason(String blockerReason) { this.blockerReason = blockerReason; }

    public String getBlockerDecision() { return blockerDecision; }
    public void setBlockerDecision(String blockerDecision) { this.blockerDecision = blockerDecision; }

    public boolean isReassignRequested() { return reassignRequested; }
    public void setReassignRequested(boolean reassignRequested) { this.reassignRequested = reassignRequested; }

    public String getReassignReason() { return reassignReason; }
    public void setReassignReason(String reassignReason) { this.reassignReason = reassignReason; }

    public Long getReassignedFromId() { return reassignedFromId; }
    public void setReassignedFromId(Long reassignedFromId) { this.reassignedFromId = reassignedFromId; }

    public String getReassignedFromName() { return reassignedFromName; }
    public void setReassignedFromName(String reassignedFromName) { this.reassignedFromName = reassignedFromName; }

    public LocalDateTime getAcknowledgedAt() { return acknowledgedAt; }
    public void setAcknowledgedAt(LocalDateTime acknowledgedAt) { this.acknowledgedAt = acknowledgedAt; }
    public void markAcknowledged(LocalDateTime at) {
        if (this.acknowledgedAt == null && at != null) {
            this.acknowledgedAt = at;
        }
    }

    public LocalDateTime getDeliveredAt() { return deliveredAt; }
    public void setDeliveredAt(LocalDateTime deliveredAt) { this.deliveredAt = deliveredAt; }
    public void markDelivered(LocalDateTime at) {
        if (this.deliveredAt == null && at != null) {
            this.deliveredAt = at;
        }
    }

    public LocalDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(LocalDateTime createdAt) { this.createdAt = createdAt; }

    public LocalDateTime getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(LocalDateTime updatedAt) { this.updatedAt = updatedAt; }
}
