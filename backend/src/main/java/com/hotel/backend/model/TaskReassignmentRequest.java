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
    name = "task_reassignment_requests",
    indexes = {
        @Index(name = "idx_task_reassign_hotel_status", columnList = "hotel_id, status"),
        @Index(name = "idx_task_reassign_source", columnList = "hotel_id, source_type, source_id")
    }
)
public class TaskReassignmentRequest {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @JsonIgnore
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "hotel_id", nullable = false)
    @OnDelete(action = OnDeleteAction.CASCADE)
    private Hotel hotel;

    @Column(name = "source_type", nullable = false, length = 32)
    private String sourceType = "GENERAL"; // MAINTENANCE | ROOM_SERVICE | GENERAL

    @Column(name = "source_id", nullable = false, length = 80)
    private String sourceId;

    @Column(name = "task_ref", nullable = false, length = 80)
    private String taskRef;

    @Column(name = "task_title", nullable = false, length = 240)
    private String taskTitle;

    @Column(name = "category", length = 80)
    private String category;

    @Column(name = "department", nullable = false, length = 120)
    private String department;

    @Column(name = "room_number", length = 40)
    private String roomNumber;

    @Column(name = "floor_label", length = 40)
    private String floorLabel;

    @Column(name = "priority", nullable = false, length = 24)
    private String priority = "normal";

    @Column(name = "requester_id")
    private Long requesterId;

    @Column(name = "requester_employee_code", length = 40)
    private String requesterEmployeeCode;

    @Column(name = "requester_name", nullable = false, length = 120)
    private String requesterName;

    @Column(name = "reason", nullable = false, length = 1000)
    private String reason;

    @Column(name = "status", nullable = false, length = 24)
    private String status = "PENDING"; // PENDING | REASSIGNED | REJECTED

    @Column(name = "new_assignee_id")
    private Long newAssigneeId;

    @Column(name = "new_assignee_code", length = 40)
    private String newAssigneeCode;

    @Column(name = "new_assignee_name", length = 120)
    private String newAssigneeName;

    @Column(name = "supervisor_note", length = 1000)
    private String supervisorNote;

    @Column(name = "reviewed_by", length = 120)
    private String reviewedBy;

    @CreationTimestamp
    @Column(name = "created_at", updatable = false)
    private LocalDateTime createdAt;

    @UpdateTimestamp
    @Column(name = "updated_at")
    private LocalDateTime updatedAt;

    @Column(name = "reviewed_at")
    private LocalDateTime reviewedAt;

    public TaskReassignmentRequest() {}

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

    public String getTaskTitle() { return taskTitle; }
    public void setTaskTitle(String taskTitle) { this.taskTitle = taskTitle; }

    public String getCategory() { return category; }
    public void setCategory(String category) { this.category = category; }

    public String getDepartment() { return department; }
    public void setDepartment(String department) { this.department = department; }

    public String getRoomNumber() { return roomNumber; }
    public void setRoomNumber(String roomNumber) { this.roomNumber = roomNumber; }

    public String getFloorLabel() { return floorLabel; }
    public void setFloorLabel(String floorLabel) { this.floorLabel = floorLabel; }

    public String getPriority() { return priority; }
    public void setPriority(String priority) { this.priority = priority; }

    public Long getRequesterId() { return requesterId; }
    public void setRequesterId(Long requesterId) { this.requesterId = requesterId; }

    public String getRequesterEmployeeCode() { return requesterEmployeeCode; }
    public void setRequesterEmployeeCode(String requesterEmployeeCode) { this.requesterEmployeeCode = requesterEmployeeCode; }

    public String getRequesterName() { return requesterName; }
    public void setRequesterName(String requesterName) { this.requesterName = requesterName; }

    public String getReason() { return reason; }
    public void setReason(String reason) { this.reason = reason; }

    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }

    public Long getNewAssigneeId() { return newAssigneeId; }
    public void setNewAssigneeId(Long newAssigneeId) { this.newAssigneeId = newAssigneeId; }

    public String getNewAssigneeCode() { return newAssigneeCode; }
    public void setNewAssigneeCode(String newAssigneeCode) { this.newAssigneeCode = newAssigneeCode; }

    public String getNewAssigneeName() { return newAssigneeName; }
    public void setNewAssigneeName(String newAssigneeName) { this.newAssigneeName = newAssigneeName; }

    public String getSupervisorNote() { return supervisorNote; }
    public void setSupervisorNote(String supervisorNote) { this.supervisorNote = supervisorNote; }

    public String getReviewedBy() { return reviewedBy; }
    public void setReviewedBy(String reviewedBy) { this.reviewedBy = reviewedBy; }

    public LocalDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(LocalDateTime createdAt) { this.createdAt = createdAt; }

    public LocalDateTime getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(LocalDateTime updatedAt) { this.updatedAt = updatedAt; }

    public LocalDateTime getReviewedAt() { return reviewedAt; }
    public void setReviewedAt(LocalDateTime reviewedAt) { this.reviewedAt = reviewedAt; }
}
