package com.hotel.backend.model;

import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.persistence.*;
import org.hibernate.annotations.UpdateTimestamp;

import java.time.LocalDateTime;

@Entity
@Table(
    name = "sla_targets",
    uniqueConstraints = {
        @UniqueConstraint(name = "uk_sla_targets_hotel_dept", columnNames = {"hotel_id", "department_key"})
    },
    indexes = {
        @Index(name = "idx_sla_targets_hotel", columnList = "hotel_id")
    }
)
public class SlaTarget {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @JsonIgnore
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "hotel_id", nullable = false)
    private Hotel hotel;

    @Column(name = "department_key", nullable = false, length = 40)
    private String departmentKey;

    @Column(name = "display_name", nullable = false, length = 80)
    private String displayName;

    @Column(name = "response_target_seconds", nullable = false)
    private int responseTargetSeconds = 120;

    @Column(name = "fulfilment_target_seconds", nullable = false)
    private int fulfilmentTargetSeconds = 600;

    @Column(name = "goal_percent", nullable = false)
    private int goalPercent = 95;

    @UpdateTimestamp
    @Column(name = "updated_at")
    private LocalDateTime updatedAt;

    public SlaTarget() {}

    public SlaTarget(
            Hotel hotel,
            String departmentKey,
            String displayName,
            int responseTargetSeconds,
            int fulfilmentTargetSeconds,
            int goalPercent) {
        this.hotel = hotel;
        this.departmentKey = departmentKey;
        this.displayName = displayName;
        this.responseTargetSeconds = responseTargetSeconds;
        this.fulfilmentTargetSeconds = fulfilmentTargetSeconds;
        this.goalPercent = goalPercent;
    }

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }

    public Hotel getHotel() { return hotel; }
    public void setHotel(Hotel hotel) { this.hotel = hotel; }

    public String getDepartmentKey() { return departmentKey; }
    public void setDepartmentKey(String departmentKey) { this.departmentKey = departmentKey; }

    public String getDisplayName() { return displayName; }
    public void setDisplayName(String displayName) { this.displayName = displayName; }

    public int getResponseTargetSeconds() { return responseTargetSeconds; }
    public void setResponseTargetSeconds(int responseTargetSeconds) { this.responseTargetSeconds = responseTargetSeconds; }

    public int getFulfilmentTargetSeconds() { return fulfilmentTargetSeconds; }
    public void setFulfilmentTargetSeconds(int fulfilmentTargetSeconds) { this.fulfilmentTargetSeconds = fulfilmentTargetSeconds; }

    public int getGoalPercent() { return goalPercent; }
    public void setGoalPercent(int goalPercent) { this.goalPercent = goalPercent; }

    public LocalDateTime getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(LocalDateTime updatedAt) { this.updatedAt = updatedAt; }
}
