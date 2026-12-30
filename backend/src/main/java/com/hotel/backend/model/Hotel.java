package com.hotel.backend.model;

import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.persistence.*;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;

@Entity
@Table(name = "hotels", indexes = {
    @Index(name = "idx_hotel_slug", columnList = "slug", unique = true)
})
public class Hotel {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, length = 120)
    private String name;

    @Column(nullable = false, unique = true, length = 80)
    private String slug;

    @Column(nullable = false)
    private boolean active = true;

    @Column(name = "contact_email", length = 150)
    private String contactEmail;

    @Column(name = "contact_phone", length = 40)
    private String contactPhone;

    @Column(name = "address", length = 255)
    private String address;

    @Column(name = "logo_url", columnDefinition = "TEXT")
    private String logoUrl;

    @Column(name = "notification_sound_id", nullable = false, length = 80)
    private String notificationSoundId = "chime";

    @Column(name = "custom_sound_url", length = 255)
    private String customSoundUrl;

    @Column(name = "custom_sound_name", length = 160)
    private String customSoundName;

    @Column(name = "fd_categories_seeded", nullable = false)
    private boolean fdCategoriesSeeded = false;

    @Column(name = "dining_gst_percent", nullable = false, precision = 5, scale = 2)
    private BigDecimal diningGstPercent = new BigDecimal("5.00");

    @JsonIgnore
    @OneToMany(mappedBy = "hotel", cascade = CascadeType.ALL, orphanRemoval = true, fetch = FetchType.LAZY)
    private List<User> users = new ArrayList<>();

    @CreationTimestamp
    @Column(name = "created_at", updatable = false)
    private LocalDateTime createdAt;

    @UpdateTimestamp
    @Column(name = "updated_at")
    private LocalDateTime updatedAt;

    public Hotel() {
    }

    public Hotel(Long id, String name, String slug, boolean active, String contactEmail, String contactPhone, String address, List<User> users, LocalDateTime createdAt, LocalDateTime updatedAt) {
        this.id = id;
        this.name = name;
        this.slug = slug;
        this.active = active;
        this.contactEmail = contactEmail;
        this.contactPhone = contactPhone;
        this.address = address;
        this.users = users != null ? users : new ArrayList<>();
        this.createdAt = createdAt;
        this.updatedAt = updatedAt;
    }

    public static Builder builder() {
        return new Builder();
    }

    public static class Builder {
        private Long id;
        private String name;
        private String slug;
        private boolean active = true;
        private String contactEmail;
        private String contactPhone;
        private String address;
        private String logoUrl;
        private List<User> users = new ArrayList<>();
        private LocalDateTime createdAt;
        private LocalDateTime updatedAt;

        public Builder id(Long id) { this.id = id; return this; }
        public Builder name(String name) { this.name = name; return this; }
        public Builder slug(String slug) { this.slug = slug; return this; }
        public Builder active(boolean active) { this.active = active; return this; }
        public Builder contactEmail(String contactEmail) { this.contactEmail = contactEmail; return this; }
        public Builder contactPhone(String contactPhone) { this.contactPhone = contactPhone; return this; }
        public Builder address(String address) { this.address = address; return this; }
        public Builder logoUrl(String logoUrl) { this.logoUrl = logoUrl; return this; }
        public Builder users(List<User> users) { this.users = users; return this; }
        public Builder createdAt(LocalDateTime createdAt) { this.createdAt = createdAt; return this; }
        public Builder updatedAt(LocalDateTime updatedAt) { this.updatedAt = updatedAt; return this; }

        public Hotel build() {
            Hotel hotel = new Hotel(id, name, slug, active, contactEmail, contactPhone, address, users, createdAt, updatedAt);
            hotel.setLogoUrl(logoUrl);
            return hotel;
        }
    }

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }

    public String getName() { return name; }
    public void setName(String name) { this.name = name; }

    public String getSlug() { return slug; }
    public void setSlug(String slug) { this.slug = slug; }

    public boolean isActive() { return active; }
    public void setActive(boolean active) { this.active = active; }

    public String getContactEmail() { return contactEmail; }
    public void setContactEmail(String contactEmail) { this.contactEmail = contactEmail; }

    public String getContactPhone() { return contactPhone; }
    public void setContactPhone(String contactPhone) { this.contactPhone = contactPhone; }

    public String getAddress() { return address; }
    public void setAddress(String address) { this.address = address; }

    public String getLogoUrl() { return logoUrl; }
    public void setLogoUrl(String logoUrl) { this.logoUrl = logoUrl; }

    public String getNotificationSoundId() { return notificationSoundId; }
    public void setNotificationSoundId(String notificationSoundId) { this.notificationSoundId = notificationSoundId; }

    public String getCustomSoundUrl() { return customSoundUrl; }
    public void setCustomSoundUrl(String customSoundUrl) { this.customSoundUrl = customSoundUrl; }

    public String getCustomSoundName() { return customSoundName; }
    public void setCustomSoundName(String customSoundName) { this.customSoundName = customSoundName; }

    public boolean isFdCategoriesSeeded() { return fdCategoriesSeeded; }
    public void setFdCategoriesSeeded(boolean fdCategoriesSeeded) { this.fdCategoriesSeeded = fdCategoriesSeeded; }

    public BigDecimal getDiningGstPercent() { return diningGstPercent; }
    public void setDiningGstPercent(BigDecimal diningGstPercent) { this.diningGstPercent = diningGstPercent; }

    public List<User> getUsers() { return users; }
    public void setUsers(List<User> users) { this.users = users; }

    public LocalDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(LocalDateTime createdAt) { this.createdAt = createdAt; }

    public LocalDateTime getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(LocalDateTime updatedAt) { this.updatedAt = updatedAt; }
}
