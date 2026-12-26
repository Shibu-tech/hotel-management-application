package com.hotel.backend.controller;

import com.hotel.backend.dto.SlaDtos.SlaMonitorResponse;
import com.hotel.backend.dto.SlaDtos.SlaTargetDto;
import com.hotel.backend.dto.SlaDtos.UpdateSlaTargetsRequest;
import com.hotel.backend.security.AuthenticatedUserPrincipal;
import com.hotel.backend.service.SlaService;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/hotels/{slug}/sla")
public class SlaController {

    private final SlaService slaService;

    public SlaController(SlaService slaService) {
        this.slaService = slaService;
    }

    @GetMapping
    @PreAuthorize("@tenantAuth.canReadRooms(authentication, #slug)")
    public ResponseEntity<SlaMonitorResponse> getMonitor(
            @PathVariable String slug,
            @RequestParam(name = "range", required = false, defaultValue = "today") String range,
            @RequestParam(name = "department", required = false, defaultValue = "all") String department,
            @RequestParam(name = "scope", required = false, defaultValue = "all") String scope,
            @AuthenticationPrincipal AuthenticatedUserPrincipal principal) {
        return ResponseEntity.ok(slaService.getMonitor(slug, principal, range, department, scope, null));
    }

    @GetMapping("/targets")
    @PreAuthorize("@tenantAuth.canReadRooms(authentication, #slug)")
    public ResponseEntity<List<SlaTargetDto>> getTargets(@PathVariable String slug) {
        return ResponseEntity.ok(slaService.getTargets(slug));
    }

    @PutMapping("/targets")
    @PreAuthorize("@tenantAuth.canManageHotelStaff(authentication, #slug)")
    public ResponseEntity<List<SlaTargetDto>> updateTargets(
            @PathVariable String slug,
            @Valid @RequestBody UpdateSlaTargetsRequest body) {
        return ResponseEntity.ok(slaService.updateTargets(slug, body));
    }
}
