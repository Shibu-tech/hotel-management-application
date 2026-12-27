package com.hotel.backend.model;

import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.persistence.*;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;

import java.math.BigDecimal;
import java.time.LocalDateTime;

@Entity
@Table(
    name = "dishes",
    indexes = {
        @Index(name = "idx_dishes_hotel_id", columnList = "hotel_id"),
        @Index(name = "idx_dishes_hotel_category", columnList = "hotel_id, category"),
        @Index(name = "idx_dishes_hotel_available", columnList = "hotel_id, is_available")
    }
)
public class Dish {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @JsonIgnore
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "hotel_id", nullable = false)
    private Hotel hotel;

    @Column(name = "dish_name", nullable = false, length = 150)
    private String dishName;

    @Column(name = "category", nullable = false, length = 80)
    private String category;

    @Column(name = "cuisine", length = 80)
    private String cuisine;

    @Column(name = "price", nullable = false, precision = 10, scale = 2)
    private BigDecimal price;

    @Column(name = "dietary_classification", nullable = false, length = 32)
    private String dietaryClassification = "veg";

    @Column(name = "description", length = 1000)
    private String description;

    @Column(name = "image_url", length = 500)
    private String imageUrl;

    @Column(name = "ingredients", length = 1000)
    private String ingredients;

    @Column(name = "allergens", length = 500)
    private String allergens;

    @Column(name = "meal_times", length = 200)
    private String mealTimes;

    @Column(name = "is_available", nullable = false)
    private boolean available = true;

    @Column(name = "supports_spice_level", nullable = false)
    private boolean supportsSpiceLevel = false;

    @Column(name = "supports_portion_size", nullable = false)
    private boolean supportsPortionSize = false;

    @Column(name = "prep_notes_allowed", nullable = false)
    private boolean prepNotesAllowed = true;

    @Column(name = "available_addons", columnDefinition = "TEXT")
    private String availableAddons;

    @Column(name = "rating")
    private Double rating = 4.8;

    @Column(name = "rating_count")
    private Integer ratingCount = 1;

    @Column(name = "created_by", length = 150)
    private String createdBy;

    @CreationTimestamp
    @Column(name = "created_at", updatable = false)
    private LocalDateTime createdAt;

    @UpdateTimestamp
    @Column(name = "updated_at")
    private LocalDateTime updatedAt;

    public Dish() {}

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }

    public Hotel getHotel() { return hotel; }
    public void setHotel(Hotel hotel) { this.hotel = hotel; }

    public String getDishName() { return dishName; }
    public void setDishName(String dishName) { this.dishName = dishName; }

    public String getCategory() { return category; }
    public void setCategory(String category) { this.category = category; }

    public String getCuisine() { return cuisine; }
    public void setCuisine(String cuisine) { this.cuisine = cuisine; }

    public BigDecimal getPrice() { return price; }
    public void setPrice(BigDecimal price) { this.price = price; }

    public String getDietaryClassification() { return dietaryClassification; }
    public void setDietaryClassification(String dietaryClassification) { this.dietaryClassification = dietaryClassification; }

    public String getDescription() { return description; }
    public void setDescription(String description) { this.description = description; }

    public String getImageUrl() { return imageUrl; }
    public void setImageUrl(String imageUrl) { this.imageUrl = imageUrl; }

    public String getIngredients() { return ingredients; }
    public void setIngredients(String ingredients) { this.ingredients = ingredients; }

    public String getAllergens() { return allergens; }
    public void setAllergens(String allergens) { this.allergens = allergens; }

    public String getMealTimes() { return mealTimes; }
    public void setMealTimes(String mealTimes) { this.mealTimes = mealTimes; }

    public boolean isAvailable() { return available; }
    public void setAvailable(boolean available) { this.available = available; }

    public boolean isSupportsSpiceLevel() { return supportsSpiceLevel; }
    public void setSupportsSpiceLevel(boolean supportsSpiceLevel) { this.supportsSpiceLevel = supportsSpiceLevel; }

    public boolean isSupportsPortionSize() { return supportsPortionSize; }
    public void setSupportsPortionSize(boolean supportsPortionSize) { this.supportsPortionSize = supportsPortionSize; }

    public boolean isPrepNotesAllowed() { return prepNotesAllowed; }
    public void setPrepNotesAllowed(boolean prepNotesAllowed) { this.prepNotesAllowed = prepNotesAllowed; }

    public String getAvailableAddons() { return availableAddons; }
    public void setAvailableAddons(String availableAddons) { this.availableAddons = availableAddons; }

    public Double getRating() { return rating; }
    public void setRating(Double rating) { this.rating = rating; }

    public Integer getRatingCount() { return ratingCount; }
    public void setRatingCount(Integer ratingCount) { this.ratingCount = ratingCount; }

    public String getCreatedBy() { return createdBy; }
    public void setCreatedBy(String createdBy) { this.createdBy = createdBy; }

    public LocalDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(LocalDateTime createdAt) { this.createdAt = createdAt; }

    public LocalDateTime getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(LocalDateTime updatedAt) { this.updatedAt = updatedAt; }
}
