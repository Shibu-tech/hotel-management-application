package com.hotel.backend.dto;

import java.math.BigDecimal;

/**
 * Add-on option configured for a dining dish.
 */
public record DishAddonDto(
        String id,
        String name,
        BigDecimal price
) {}
