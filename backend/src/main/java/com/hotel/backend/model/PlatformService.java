package com.hotel.backend.model;

import jakarta.persistence.*;
import org.hibernate.annotations.UpdateTimestamp;

import java.time.LocalDateTime;

@Entity
@Table(name = "platform_services")
public class PlatformService {

    @Id
    @Column(name = "service_key", length = 64, nullable = false)
    private String serviceKey;

    @Column(name = "display_name", length = 120, nullable = false)
    private String displayName;

    @Column(name = "description", length = 500)
    private String description;

    @Column(name = "category", length = 60, nullable = false)
    private String category = "Operations";

    @Column(name = "sort_order", nullable = false)
    private int sortOrder = 0;

    @Column(name = "globally_enabled", nullable = false)
    private boolean globallyEnabled = true;

    @Column(name = "updated_by", length = 150)
    private String updatedBy;

    @UpdateTimestamp
    @Column(name = "updated_at")
    private LocalDateTime updatedAt;

    public PlatformService() {}

    public PlatformService(
            String serviceKey,
            String displayName,
            String description,
            String category,
            int sortOrder,
            boolean globallyEnabled) {
        this.serviceKey = serviceKey;
        this.displayName = displayName;
        this.description = description;
        this.category = category;
        this.sortOrder = sortOrder;
        this.globallyEnabled = globallyEnabled;
    }

    public String getServiceKey() { return serviceKey; }
    public void setServiceKey(String serviceKey) { this.serviceKey = serviceKey; }

    public String getDisplayName() { return displayName; }
    public void setDisplayName(String displayName) { this.displayName = displayName; }

    public String getDescription() { return description; }
    public void setDescription(String description) { this.description = description; }

    public String getCategory() { return category; }
    public void setCategory(String category) { this.category = category; }

    public int getSortOrder() { return sortOrder; }
    public void setSortOrder(int sortOrder) { this.sortOrder = sortOrder; }

    public boolean isGloballyEnabled() { return globallyEnabled; }
    public void setGloballyEnabled(boolean globallyEnabled) { this.globallyEnabled = globallyEnabled; }

    public String getUpdatedBy() { return updatedBy; }
    public void setUpdatedBy(String updatedBy) { this.updatedBy = updatedBy; }

    public LocalDateTime getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(LocalDateTime updatedAt) { this.updatedAt = updatedAt; }
}
