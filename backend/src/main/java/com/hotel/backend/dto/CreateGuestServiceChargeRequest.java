package com.hotel.backend.dto;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;

public record CreateGuestServiceChargeRequest(
        @Size(max = 60) String reference,
        @NotBlank @Size(max = 240) String label,
        @NotNull @DecimalMin("0.01") BigDecimal amount
) {}
