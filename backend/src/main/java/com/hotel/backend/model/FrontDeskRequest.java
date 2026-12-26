package com.hotel.backend.model;

import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.persistence.*;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;

import java.time.LocalDateTime;

@Entity
@Table(
    name = "front_desk_requests",
    indexes = {
        @Index(name = "idx_fd_req_hotel_created", columnList = "hotel_id, created_at"),
        @Index(name = "idx_fd_req_stay", columnList = "hotel_id, room_number, stay_ref"),
        @Index(name = "idx_fd_req_ref", columnList = "hotel_id, request_ref")
    }
)
public class FrontDeskRequest {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @JsonIgnore
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "hotel_id", nullable = false)
    private Hotel hotel;

    @Column(name = "request_ref", nullable = false, length = 40)
    private String requestRef;

    @Column(name = "room_number", length = 40)
    private String roomNumber;

    @Column(name = "stay_ref", length = 80)
    private String stayRef;

    @Column(name = "guest_name", nullable = false, length = 120)
    private String guestName;

    @Column(name = "guest_phone", length = 60)
    private String guestPhone;

    @Column(name = "guest_email", length = 160)
    private String guestEmail;

    @Column(name = "source", nullable = false, length = 32)
    private String source = "GUEST_PORTAL";

    @Column(name = "category", nullable = false, length = 100)
    private String category;

    @Column(name = "preferred_date_time", length = 120)
    private String preferredDateTime;

    @Column(name = "description", nullable = false, length = 4000)
    private String description;

    @Column(name = "additional_instructions", length = 1000)
    private String additionalInstructions;

    @Column(name = "attachments_json", columnDefinition = "TEXT")
    private String attachmentsJson;

    @Column(name = "status", nullable = false, length = 32)
    private String status = "Submitted";

    @Column(name = "routed_to", length = 100)
    private String routedTo;

    @Column(name = "assignee_name", length = 120)
    private String assigneeName;

    @Column(name = "sla_window", length = 80)
    private String slaWindow;

    @Column(name = "routing_instructions", length = 1000)
    private String routingInstructions;

    @Column(name = "resolution_notes", length = 2000)
    private String resolutionNotes;

    @Column(name = "escalation_reason", length = 1000)
    private String escalationReason;

    @Column(name = "history_json", columnDefinition = "TEXT")
    private String historyJson;

    @Column(name = "replies_json", columnDefinition = "TEXT")
    private String repliesJson;

    @Column(name = "last_reply_sender", length = 24)
    private String lastReplySender;

    @Column(name = "fd_unread", nullable = false)
    private boolean fdUnread = true;

    @Column(name = "guest_unread", nullable = false)
    private boolean guestUnread = false;

    @Column(name = "is_vip", nullable = false)
    private boolean vip = false;

    @Column(name = "priority", nullable = false, length = 16)
    private String priority = "NORMAL";

    @Column(name = "is_seen", nullable = false)
    private boolean seen = false;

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

    public FrontDeskRequest() {}

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }

    public Hotel getHotel() { return hotel; }
    public void setHotel(Hotel hotel) { this.hotel = hotel; }

    public String getRequestRef() { return requestRef; }
    public void setRequestRef(String requestRef) { this.requestRef = requestRef; }

    public String getRoomNumber() { return roomNumber; }
    public void setRoomNumber(String roomNumber) { this.roomNumber = roomNumber; }

    public String getStayRef() { return stayRef; }
    public void setStayRef(String stayRef) { this.stayRef = stayRef; }

    public String getGuestName() { return guestName; }
    public void setGuestName(String guestName) { this.guestName = guestName; }

    public String getGuestPhone() { return guestPhone; }
    public void setGuestPhone(String guestPhone) { this.guestPhone = guestPhone; }

    public String getGuestEmail() { return guestEmail; }
    public void setGuestEmail(String guestEmail) { this.guestEmail = guestEmail; }

    public String getSource() { return source; }
    public void setSource(String source) { this.source = source; }

    public String getCategory() { return category; }
    public void setCategory(String category) { this.category = category; }

    public String getPreferredDateTime() { return preferredDateTime; }
    public void setPreferredDateTime(String preferredDateTime) { this.preferredDateTime = preferredDateTime; }

    public String getDescription() { return description; }
    public void setDescription(String description) { this.description = description; }

    public String getAdditionalInstructions() { return additionalInstructions; }
    public void setAdditionalInstructions(String additionalInstructions) { this.additionalInstructions = additionalInstructions; }

    public String getAttachmentsJson() { return attachmentsJson; }
    public void setAttachmentsJson(String attachmentsJson) { this.attachmentsJson = attachmentsJson; }

    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }

    public String getRoutedTo() { return routedTo; }
    public void setRoutedTo(String routedTo) { this.routedTo = routedTo; }

    public String getAssigneeName() { return assigneeName; }
    public void setAssigneeName(String assigneeName) { this.assigneeName = assigneeName; }

    public String getSlaWindow() { return slaWindow; }
    public void setSlaWindow(String slaWindow) { this.slaWindow = slaWindow; }

    public String getRoutingInstructions() { return routingInstructions; }
    public void setRoutingInstructions(String routingInstructions) { this.routingInstructions = routingInstructions; }

    public String getResolutionNotes() { return resolutionNotes; }
    public void setResolutionNotes(String resolutionNotes) { this.resolutionNotes = resolutionNotes; }

    public String getEscalationReason() { return escalationReason; }
    public void setEscalationReason(String escalationReason) { this.escalationReason = escalationReason; }

    public String getHistoryJson() { return historyJson; }
    public void setHistoryJson(String historyJson) { this.historyJson = historyJson; }

    public String getRepliesJson() { return repliesJson; }
    public void setRepliesJson(String repliesJson) { this.repliesJson = repliesJson; }

    public String getLastReplySender() { return lastReplySender; }
    public void setLastReplySender(String lastReplySender) { this.lastReplySender = lastReplySender; }

    public boolean isFdUnread() { return fdUnread; }
    public void setFdUnread(boolean fdUnread) { this.fdUnread = fdUnread; }

    public boolean isGuestUnread() { return guestUnread; }
    public void setGuestUnread(boolean guestUnread) { this.guestUnread = guestUnread; }

    public boolean isVip() { return vip; }
    public void setVip(boolean vip) { this.vip = vip; }

    public String getPriority() { return priority; }
    public void setPriority(String priority) { this.priority = priority; }

    public boolean isSeen() { return seen; }
    public void setSeen(boolean seen) { this.seen = seen; }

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
    public LocalDateTime getUpdatedAt() { return updatedAt; }
}
