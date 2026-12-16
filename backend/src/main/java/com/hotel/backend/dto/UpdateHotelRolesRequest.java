package com.hotel.backend.dto;

import com.hotel.backend.model.Role;
import jakarta.validation.constraints.NotEmpty;

import java.util.List;

public class UpdateHotelRolesRequest {

    @NotEmpty(message = "At least one staff role must remain enabled.")
    private List<Role> enabledRoles;

    public UpdateHotelRolesRequest() {}

    public UpdateHotelRolesRequest(List<Role> enabledRoles) {
        this.enabledRoles = enabledRoles;
    }

    public List<Role> getEnabledRoles() {
        return enabledRoles;
    }

    public void setEnabledRoles(List<Role> enabledRoles) {
        this.enabledRoles = enabledRoles;
    }
}
