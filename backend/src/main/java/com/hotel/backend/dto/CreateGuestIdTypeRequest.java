package com.hotel.backend.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public class CreateGuestIdTypeRequest {
    @NotBlank(message = "ID type name is required.")
    @Size(min = 2, max = 80, message = "ID type name must be between 2 and 80 characters.")
    private String name;

    public CreateGuestIdTypeRequest() {}

    public String getName() { return name; }
    public void setName(String name) { this.name = name; }
}
