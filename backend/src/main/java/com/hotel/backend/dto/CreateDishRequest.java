package com.hotel.backend.dto;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.util.List;

/**
 * Request payload for creating a new dining dish.
 */
public record CreateDishRequest(
        @NotBlank(message = "Dish name is required")
        @Size(max = 150, message = "Dish name must not exceed 150 characters")
        String dishName,

        @NotBlank(message = "Category is required")
        @Size(max = 80, message = "Category must not exceed 80 characters")
        String category,

        @Size(max = 80, message = "Cuisine must not exceed 80 characters")
        String cuisine,

        @NotNull(message = "Price is required")
        @DecimalMin(value = "0.0", inclusive = true, message = "Price must be zero or positive")
        BigDecimal price,

        @NotBlank(message = "Dietary classification is required")
        String dietaryClassification,

        @Size(max = 1000, message = "Description must not exceed 1000 characters")
        String description,

        @Size(max = 500, message = "Image URL must not exceed 500 characters")
        String imageUrl,

        List<String> ingredients,
        List<String> allergens,
        List<String> mealTimes,
        Boolean isAvailable,
        Boolean supportsSpiceLevel,
        Boolean supportsPortionSize,
        Boolean prepNotesAllowed,
        List<DishAddonDto> availableAddons
) {
    public CreateDishRequest(
            String dishName,
            String category,
            String cuisine,
            BigDecimal price,
            String dietaryClassification,
            String description,
            String imageUrl,
            List<String> ingredients,
            List<String> allergens,
            List<String> mealTimes,
            Boolean isAvailable,
            Boolean supportsSpiceLevel,
            Boolean supportsPortionSize,
            Boolean prepNotesAllowed
    ) {
        this(dishName, category, cuisine, price, dietaryClassification, description, imageUrl,
                ingredients, allergens, mealTimes, isAvailable, supportsSpiceLevel, supportsPortionSize,
                prepNotesAllowed, null);
    }
}
