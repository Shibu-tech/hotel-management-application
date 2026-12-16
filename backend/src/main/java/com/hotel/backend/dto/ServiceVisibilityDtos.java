package com.hotel.backend.dto;

import java.util.List;
import java.util.Map;

public final class ServiceVisibilityDtos {

    private ServiceVisibilityDtos() {}

    public record RoleDependencyDto(
            String roleName,
            String departmentScope,
            String moduleKey,
            String moduleLabel,
            String routePattern
    ) {}

    public record PlatformServiceDto(
            String serviceKey,
            String displayName,
            String description,
            String category,
            int sortOrder,
            boolean globallyEnabled,
            List<RoleDependencyDto> dependencies
    ) {}

    public record HotelServiceControlDto(
            String serviceKey,
            String displayName,
            String description,
            String category,
            int sortOrder,
            boolean globallyEnabled,
            boolean superAdminAllowed,
            boolean gmVisible,
            boolean gmEnabled,
            boolean effectiveEnabled,
            List<RoleDependencyDto> dependencies
    ) {}

    public record EffectiveServicesResponse(
            Long hotelId,
            String hotelSlug,
            String role,
            String department,
            List<String> enabledServiceKeys,
            Map<String, Boolean> services,
            List<String> allowedModules,
            List<String> hiddenModules,
            List<HotelServiceControlDto> matrix
    ) {}

    public record ToggleServiceRequest(boolean enabled) {}

    public record AssignHotelServiceRequest(boolean allowed) {}

    public record BulkAssignHotelServicesRequest(List<String> allowedServiceKeys) {}
}
