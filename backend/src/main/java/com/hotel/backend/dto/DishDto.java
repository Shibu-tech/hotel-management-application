package com.hotel.backend.dto;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.hotel.backend.model.Dish;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.stream.Collectors;

/**
 * Response DTO for a hotel-scoped dining dish.
 */
public record DishDto(
        Long id,
        Long hotelId,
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
        boolean isAvailable,
        boolean supportsSpiceLevel,
        boolean supportsPortionSize,
        boolean prepNotesAllowed,
        List<DishAddonDto> availableAddons,
        Double rating,
        Integer ratingCount,
        String createdBy,
        LocalDateTime createdAt,
        LocalDateTime updatedAt
) {
    private static final ObjectMapper ADDON_MAPPER = new ObjectMapper();

    public static DishDto fromEntity(Dish dish) {
        return new DishDto(
                dish.getId(),
                dish.getHotel() != null ? dish.getHotel().getId() : null,
                dish.getDishName(),
                dish.getCategory(),
                dish.getCuisine(),
                dish.getPrice(),
                dish.getDietaryClassification(),
                dish.getDescription(),
                dish.getImageUrl(),
                splitCsv(dish.getIngredients()),
                splitCsv(dish.getAllergens()),
                splitCsv(dish.getMealTimes()),
                dish.isAvailable(),
                dish.isSupportsSpiceLevel(),
                dish.isSupportsPortionSize(),
                dish.isPrepNotesAllowed(),
                parseAddons(dish.getAvailableAddons()),
                dish.getRating(),
                dish.getRatingCount(),
                dish.getCreatedBy(),
                dish.getCreatedAt(),
                dish.getUpdatedAt()
        );
    }

    private static List<DishAddonDto> parseAddons(String raw) {
        if (raw == null || raw.isBlank()) {
            return Collections.emptyList();
        }
        try {
            List<DishAddonDto> parsed = ADDON_MAPPER.readValue(raw, new TypeReference<List<DishAddonDto>>() {});
            return parsed != null ? parsed : Collections.emptyList();
        } catch (Exception e) {
            return Collections.emptyList();
        }
    }

    private static List<String> splitCsv(String raw) {
        if (raw == null || raw.isBlank()) {
            return Collections.emptyList();
        }
        return Arrays.stream(raw.split(","))
                .map(String::trim)
                .filter(s -> !s.isEmpty())
                .collect(Collectors.toList());
    }
}
