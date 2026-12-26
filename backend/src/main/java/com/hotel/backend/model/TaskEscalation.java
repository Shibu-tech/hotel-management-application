package com.hotel.backend.model;

import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.persistence.*;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;

import java.time.LocalDateTime;

@Entity
@Table(
    name = "task_escalations",
    indexes = {
        @Index(name = "idx_task_esc_hotel_status", columnList = "hotel_id, status"),
        @Index(name = "idx_task_esc_source", columnList = "hotel_id, source_type, source_id")
    }
)
public class TaskEscalation {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @JsonIgnore
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "hotel_id", nullable = false)
    @org.hibernate.annotations.OnDelete(action = org.hibernate.annotations.OnDeleteAction.CASCADE)
    private Hotel hotel;

    @Column(name = "source_type", nullable = false, length = 32)
    private String sourceType = "GENERAL"; // MAINTENANCE | ROOM_SERVICE | GENERAL

    @Column(name = "source_id", nullable = false, length = 80)
    private String sourceId;

    @Column(name = "task_ref", nullable = false, length = 80)
    private String taskRef;

    @Column(name = "department", nullable = false, length = 120)
    private String department;

    @Column(name = "room_number", length = 40)
    private String roomNumber;

    @Column(name = "title", nullable = false, length = 240)
    private String title;

    @Column(name = "priority", nullable = false, length = 24)
    private String priority = "normal";

    @Column(name = "fulfiller_id")
    private Long fulfillerId;

    @Column(name = "fulfiller_name", length = 120)
    private String fulfillerName;

    @Column(name = "blocker_reason", nullable = false, length = 1000)
    private String blockerReason;

    @Column(name = "supervisor_note", length = 1000)
    private String supervisorNote;

    @Column(name = "gm_note", length = 1000)
    private String gmNote;

    @Column(name = "escalated_by", length = 120)
    private String escalatedBy;

    @Column(name = "resolved_by", length = 120)
    private String resolvedBy;

    @Column(name = "photo_url", columnDefinition = "TEXT")
    private String photoUrl;

    @Column(name = "status", nullable = false, length = 32)
    private String status = "PENDING"; // PENDING | RESOLVED | ESCALATED | GM_RESOLVED

    @Column(name = "reassign_decision", nullable = false, length = 24)
    private String reassignDecision = "PENDING"; // PENDING | ACCEPTED | REJECTED

    @CreationTimestamp
    @Column(name = "created_at", updatable = false)
    private LocalDateTime createdAt;

    @UpdateTimestamp
    @Column(name = "updated_at")
    private LocalDateTime updatedAt;

    @Column(name = "resolved_at")
    private LocalDateTime resolvedAt;

    @Column(name = "escalated_at")
    private LocalDateTime escalatedAt;

    public TaskEscalation() {}

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }

    public Hotel getHotel() { return hotel; }
    public void setHotel(Hotel hotel) { this.hotel = hotel; }

    public String getSourceType() { return sourceType; }
    public void setSourceType(String sourceType) { this.sourceType = sourceType; }

    public String getSourceId() { return sourceId; }
    public void setSourceId(String sourceId) { this.sourceId = sourceId; }

    public String getTaskRef() { return taskRef; }
    public void setTaskRef(String taskRef) { this.taskRef = taskRef; }

    public String getDepartment() { return department; }
    public void setDepartment(String department) { this.department = department; }

    public String getRoomNumber() { return roomNumber; }
    public void setRoomNumber(String roomNumber) { this.roomNumber = roomNumber; }

    public String getTitle() { return title; }
    public void setTitle(String title) { this.title = title; }

    public String getPriority() { return priority; }
    public void setPriority(String priority) { this.priority = priority; }

    public Long getFulfillerId() { return fulfillerId; }
    public void setFulfillerId(Long fulfillerId) { this.fulfillerId = fulfillerId; }

    public String getFulfillerName() { return fulfillerName; }
    public void setFulfillerName(String fulfillerName) { this.fulfillerName = fulfillerName; }

    public String getBlockerReason() { return blockerReason; }
    public void setBlockerReason(String blockerReason) { this.blockerReason = blockerReason; }

    public String getSupervisorNote() { return supervisorNote; }
    public void setSupervisorNote(String supervisorNote) { this.supervisorNote = supervisorNote; }

    public String getGmNote() { return gmNote; }
    public void setGmNote(String gmNote) { this.gmNote = gmNote; }

    public String getEscalatedBy() { return escalatedBy; }
    public void setEscalatedBy(String escalatedBy) { this.escalatedBy = escalatedBy; }

    public String getResolvedBy() { return resolvedBy; }
    public void setResolvedBy(String resolvedBy) { this.resolvedBy = resolvedBy; }

    public String getPhotoUrl() { return photoUrl; }
    public void setPhotoUrl(String photoUrl) { this.photoUrl = photoUrl; }

    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }

    public String getReassignDecision() { return reassignDecision; }
    public void setReassignDecision(String reassignDecision) { this.reassignDecision = reassignDecision; }

    public LocalDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(LocalDateTime createdAt) { this.createdAt = createdAt; }

    public LocalDateTime getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(LocalDateTime updatedAt) { this.updatedAt = updatedAt; }

    public LocalDateTime getResolvedAt() { return resolvedAt; }
    public void setResolvedAt(LocalDateTime resolvedAt) { this.resolvedAt = resolvedAt; }

    public LocalDateTime getEscalatedAt() { return escalatedAt; }
    public void setEscalatedAt(LocalDateTime escalatedAt) { this.escalatedAt = escalatedAt; }
}
