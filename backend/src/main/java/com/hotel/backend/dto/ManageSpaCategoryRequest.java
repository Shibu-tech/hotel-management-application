package com.hotel.backend.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public class ManageSpaCategoryRequest {

    @NotBlank(message = "Category name is required.")
    @Size(max = 80, message = "Category name must be 80 characters or fewer.")
    private String name;

    public ManageSpaCategoryRequest() {}

    public ManageSpaCategoryRequest(String name) {
        this.name = name;
    }

    public String getName() {
        return name;
    }

    public void setName(String name) {
        this.name = name;
    }
}
