package com.hotel.backend.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;

import java.math.BigDecimal;
import java.util.List;

public record CreateGuestOrderRequest(
        String roomNumber,
        String orderRef,

        @NotEmpty(message = "Order must contain at least one item")
        @Valid
        List<OrderItemInput> items,

        @DecimalMin(value = "0.0", inclusive = true)
        BigDecimal taxAmount,

        String notes,
        String requestedServiceAt
) {
    public record OrderItemInput(
            String dishId,

            @NotBlank(message = "Item name is required")
            String name,

            @NotNull(message = "Quantity is required")
            @Min(value = 1, message = "Quantity must be at least 1")
            Integer qty,

            @NotNull(message = "Unit price is required")
            @DecimalMin(value = "0.0", inclusive = true)
            BigDecimal price
    ) {}
}
