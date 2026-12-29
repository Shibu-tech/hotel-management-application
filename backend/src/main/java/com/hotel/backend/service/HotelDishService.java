package com.hotel.backend.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.hotel.backend.dto.CreateDishRequest;
import com.hotel.backend.dto.DishAddonDto;
import com.hotel.backend.dto.DishDto;
import com.hotel.backend.dto.UpdateDishRequest;
import com.hotel.backend.exception.ResourceNotFoundException;
import com.hotel.backend.model.Dish;
import com.hotel.backend.model.Hotel;
import com.hotel.backend.repository.DishRepository;
import com.hotel.backend.repository.HotelRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.stream.Collectors;

@Service
public class HotelDishService {

    private static final Set<String> VALID_DIETARY = Set.of("veg", "non_veg", "vegan");
    private static final String DEFAULT_DISH_IMAGE =
            "https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&w=600&q=80";

    private final HotelRepository hotelRepository;
    private final DishRepository dishRepository;
    private final ObjectMapper objectMapper = new ObjectMapper();
    private FrontDeskRealtimeService realtimeService;

    @Autowired(required = false)
    public void setRealtimeService(FrontDeskRealtimeService realtimeService) {
        this.realtimeService = realtimeService;
    }

    private void publishDishUpdate(Long hotelId) {
        if (realtimeService != null && hotelId != null) {
            realtimeService.publishHotelEventAfterCommit(hotelId, "DISH_UPDATED", null);
        }
    }

    public HotelDishService(HotelRepository hotelRepository, DishRepository dishRepository) {
        this.hotelRepository = hotelRepository;
        this.dishRepository = dishRepository;
    }

    @Transactional(readOnly = true)
    public BigDecimal getDiningGstPercent(String slug) {
        Hotel hotel = resolveHotel(slug);
        return hotel.getDiningGstPercent() != null
                ? hotel.getDiningGstPercent()
                : new BigDecimal("5.00");
    }

    @Transactional
    public BigDecimal updateDiningGstPercent(String slug, BigDecimal gstPercent) {
        if (gstPercent == null
                || gstPercent.compareTo(BigDecimal.ZERO) < 0
                || gstPercent.compareTo(new BigDecimal("100")) > 0) {
            throw new IllegalArgumentException("Dining GST percentage must be between 0 and 100.");
        }
        Hotel hotel = resolveHotel(slug);
        BigDecimal normalized = gstPercent.setScale(2, RoundingMode.HALF_UP);
        hotel.setDiningGstPercent(normalized);
        hotelRepository.save(hotel);
        publishDishUpdate(hotel.getId());
        return normalized;
    }

    @Transactional(readOnly = true)
    public List<DishDto> listDishes(String slug, boolean availableOnly) {
        Hotel hotel = resolveHotel(slug);
        List<Dish> dishes = availableOnly
                ? dishRepository.findByHotelIdAndAvailableTrueOrderByCreatedAtDesc(hotel.getId())
                : dishRepository.findByHotelIdOrderByCreatedAtDesc(hotel.getId());
        return dishes.stream()
                .map(DishDto::fromEntity)
                .collect(Collectors.toList());
    }

    @Transactional
    public DishDto createDish(String slug, CreateDishRequest request, String createdBy) {
        Hotel hotel = resolveHotel(slug);

        Dish dish = new Dish();
        dish.setHotel(hotel);
        dish.setDishName(request.dishName().trim());
        dish.setCategory(request.category().trim());
        dish.setCuisine(trimOrNull(request.cuisine()));
        dish.setPrice(request.price());
        dish.setDietaryClassification(normalizeDietary(request.dietaryClassification()));
        dish.setDescription(trimOrNull(request.description()));
        String img = trimOrNull(request.imageUrl());
        dish.setImageUrl(img != null ? img : DEFAULT_DISH_IMAGE);
        dish.setIngredients(joinCsv(request.ingredients()));
        dish.setAllergens(joinCsv(request.allergens()));
        dish.setMealTimes(joinCsv(request.mealTimes()));
        dish.setAvailable(request.isAvailable() == null || request.isAvailable());
        dish.setSupportsSpiceLevel(Boolean.TRUE.equals(request.supportsSpiceLevel()));
        dish.setSupportsPortionSize(Boolean.TRUE.equals(request.supportsPortionSize()));
        dish.setPrepNotesAllowed(request.prepNotesAllowed() == null || request.prepNotesAllowed());
        dish.setAvailableAddons(serializeAddons(request.availableAddons()));
        dish.setRating(4.8);
        dish.setRatingCount(1);
        dish.setCreatedBy(trimOrNull(createdBy));

        Dish saved = dishRepository.save(dish);
        publishDishUpdate(hotel.getId());
        return DishDto.fromEntity(saved);
    }

    @Transactional
    public DishDto updateDish(String slug, Long dishId, UpdateDishRequest request) {
        Hotel hotel = resolveHotel(slug);
        Dish dish = dishRepository.findByIdAndHotelId(dishId, hotel.getId())
                .orElseThrow(() -> new ResourceNotFoundException("Dish not found with ID: " + dishId));

        if (request.dishName() != null && !request.dishName().isBlank()) {
            dish.setDishName(request.dishName().trim());
        }
        if (request.category() != null && !request.category().isBlank()) {
            dish.setCategory(request.category().trim());
        }
        if (request.cuisine() != null) {
            dish.setCuisine(trimOrNull(request.cuisine()));
        }
        if (request.price() != null) {
            dish.setPrice(request.price());
        }
        if (request.dietaryClassification() != null && !request.dietaryClassification().isBlank()) {
            dish.setDietaryClassification(normalizeDietary(request.dietaryClassification()));
        }
        if (request.description() != null) {
            dish.setDescription(trimOrNull(request.description()));
        }
        if (request.imageUrl() != null) {
            String img = trimOrNull(request.imageUrl());
            dish.setImageUrl(img != null ? img : DEFAULT_DISH_IMAGE);
        }
        if (request.ingredients() != null) {
            dish.setIngredients(joinCsv(request.ingredients()));
        }
        if (request.allergens() != null) {
            dish.setAllergens(joinCsv(request.allergens()));
        }
        if (request.mealTimes() != null) {
            dish.setMealTimes(joinCsv(request.mealTimes()));
        }
        if (request.isAvailable() != null) {
            dish.setAvailable(request.isAvailable());
        }
        if (request.supportsSpiceLevel() != null) {
            dish.setSupportsSpiceLevel(request.supportsSpiceLevel());
        }
        if (request.supportsPortionSize() != null) {
            dish.setSupportsPortionSize(request.supportsPortionSize());
        }
        if (request.prepNotesAllowed() != null) {
            dish.setPrepNotesAllowed(request.prepNotesAllowed());
        }
        if (request.availableAddons() != null) {
            dish.setAvailableAddons(serializeAddons(request.availableAddons()));
        }

        Dish saved = dishRepository.save(dish);
        publishDishUpdate(hotel.getId());
        return DishDto.fromEntity(saved);
    }

    @Transactional
    public DishDto toggleAvailability(String slug, Long dishId) {
        Hotel hotel = resolveHotel(slug);
        Dish dish = dishRepository.findByIdAndHotelId(dishId, hotel.getId())
                .orElseThrow(() -> new ResourceNotFoundException("Dish not found with ID: " + dishId));
        dish.setAvailable(!dish.isAvailable());
        Dish saved = dishRepository.save(dish);
        publishDishUpdate(hotel.getId());
        return DishDto.fromEntity(saved);
    }

    @Transactional
    public void deleteDish(String slug, Long dishId) {
        Hotel hotel = resolveHotel(slug);
        Dish dish = dishRepository.findByIdAndHotelId(dishId, hotel.getId())
                .orElseThrow(() -> new ResourceNotFoundException("Dish not found with ID: " + dishId));
        dishRepository.delete(dish);
        publishDishUpdate(hotel.getId());
    }

    private Hotel resolveHotel(String slug) {
        String normalizedSlug = slug != null ? slug.trim().toLowerCase(Locale.ROOT) : "";
        return hotelRepository.findBySlug(normalizedSlug)
                .orElseThrow(() -> new ResourceNotFoundException("Hotel not found for slug: " + slug));
    }

    private String normalizeDietary(String raw) {
        if (raw == null || raw.isBlank()) {
            return "veg";
        }
        String normalized = raw.trim().toLowerCase(Locale.ROOT).replace('-', '_').replace(' ', '_');
        if (!VALID_DIETARY.contains(normalized)) {
            throw new IllegalArgumentException(
                    "Invalid dietary classification '" + raw + "'. Allowed values: veg, non_veg, vegan.");
        }
        return normalized;
    }

    private String trimOrNull(String value) {
        if (value == null) {
            return null;
        }
        String trimmed = value.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }

    private String joinCsv(List<String> items) {
        if (items == null || items.isEmpty()) {
            return null;
        }
        String joined = items.stream()
                .filter(s -> s != null && !s.isBlank())
                .map(String::trim)
                .collect(Collectors.joining(", "));
        return joined.isEmpty() ? null : joined;
    }

    private String serializeAddons(List<DishAddonDto> addons) {
        if (addons == null || addons.isEmpty()) {
            return null;
        }
        List<DishAddonDto> clean = addons.stream()
                .filter(a -> a != null && a.name() != null && !a.name().isBlank())
                .map(a -> new DishAddonDto(
                        a.id() != null && !a.id().isBlank() ? a.id().trim() : ("addon-" + System.currentTimeMillis()),
                        a.name().trim(),
                        a.price() != null ? a.price() : java.math.BigDecimal.ZERO
                ))
                .toList();
        if (clean.isEmpty()) {
            return null;
        }
        try {
            return objectMapper.writeValueAsString(clean);
        } catch (JsonProcessingException e) {
            return null;
        }
    }
}
