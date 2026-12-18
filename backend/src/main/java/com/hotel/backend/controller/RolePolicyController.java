package com.hotel.backend.controller;

import com.hotel.backend.dto.RolePolicyDtos.ReorderPoliciesRequest;
import com.hotel.backend.dto.RolePolicyDtos.RolePolicyDto;
import com.hotel.backend.dto.RolePolicyDtos.UpsertPolicyRequest;
import com.hotel.backend.security.AuthenticatedUserPrincipal;
import com.hotel.backend.service.RolePolicyService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api")
public class RolePolicyController {

    private final RolePolicyService policyService;

    public RolePolicyController(RolePolicyService policyService) {
        this.policyService = policyService;
    }

    // ------------------------------------------------------------------
    // Tier 1: Super Admin -> General Manager Policies
    // ------------------------------------------------------------------

    @GetMapping("/admin/policies/gm")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<List<RolePolicyDto>> listGmPolicies(@RequestParam(required = false) Long hotelId) {
        return ResponseEntity.ok(policyService.listGmPolicies(hotelId));
    }

    @PostMapping("/admin/policies/gm")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<RolePolicyDto> createGmPolicy(
            @Valid @RequestBody UpsertPolicyRequest request,
            @AuthenticationPrincipal AuthenticatedUserPrincipal admin) {
        return ResponseEntity.status(HttpStatus.CREATED).body(policyService.createGmPolicy(request, admin));
    }

    @PutMapping("/admin/policies/gm/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<RolePolicyDto> updateGmPolicy(
            @PathVariable Long id,
            @Valid @RequestBody UpsertPolicyRequest request) {
        return ResponseEntity.ok(policyService.updateGmPolicy(id, request));
    }

    @PatchMapping("/admin/policies/gm/reorder")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<Void> reorderGmPolicies(@RequestBody ReorderPoliciesRequest request) {
        policyService.reorderGmPolicies(request);
        return ResponseEntity.noContent().build();
    }

    @DeleteMapping("/admin/policies/gm/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<Void> deleteGmPolicy(@PathVariable Long id) {
        policyService.deleteGmPolicy(id);
        return ResponseEntity.noContent().build();
    }

    // ------------------------------------------------------------------
    // Tier 2: General Manager -> Department & Role Policies
    // ------------------------------------------------------------------

    @GetMapping("/hotels/{slug}/policies")
    @PreAuthorize("@tenantAuth.canManageHotelStaff(authentication, #slug)")
    public ResponseEntity<List<RolePolicyDto>> listHotelStaffPolicies(
            @PathVariable String slug,
            @RequestParam(required = false) String targetRole,
            @RequestParam(required = false) String departmentName) {
        return ResponseEntity.ok(policyService.listHotelStaffPolicies(slug, targetRole, departmentName));
    }

    @PostMapping("/hotels/{slug}/policies")
    @PreAuthorize("@tenantAuth.canManageHotelStaff(authentication, #slug)")
    public ResponseEntity<RolePolicyDto> createHotelStaffPolicy(
            @PathVariable String slug,
            @Valid @RequestBody UpsertPolicyRequest request,
            @AuthenticationPrincipal AuthenticatedUserPrincipal gm) {
        return ResponseEntity.status(HttpStatus.CREATED).body(policyService.createHotelStaffPolicy(slug, request, gm));
    }

    @PutMapping("/hotels/{slug}/policies/{id}")
    @PreAuthorize("@tenantAuth.canManageHotelStaff(authentication, #slug)")
    public ResponseEntity<RolePolicyDto> updateHotelStaffPolicy(
            @PathVariable String slug,
            @PathVariable Long id,
            @Valid @RequestBody UpsertPolicyRequest request) {
        return ResponseEntity.ok(policyService.updateHotelStaffPolicy(slug, id, request));
    }

    @PatchMapping("/hotels/{slug}/policies/reorder")
    @PreAuthorize("@tenantAuth.canManageHotelStaff(authentication, #slug)")
    public ResponseEntity<Void> reorderHotelStaffPolicies(
            @PathVariable String slug,
            @RequestBody ReorderPoliciesRequest request) {
        policyService.reorderHotelStaffPolicies(slug, request);
        return ResponseEntity.noContent().build();
    }

    @DeleteMapping("/hotels/{slug}/policies/{id}")
    @PreAuthorize("@tenantAuth.canManageHotelStaff(authentication, #slug)")
    public ResponseEntity<Void> deleteHotelStaffPolicy(
            @PathVariable String slug,
            @PathVariable Long id) {
        policyService.deleteHotelStaffPolicy(slug, id);
        return ResponseEntity.noContent().build();
    }

    // ------------------------------------------------------------------
    // Delivery: Active User's Published Policies (Profile Popover)
    // ------------------------------------------------------------------

    @GetMapping("/policies/me")
    @PreAuthorize("isAuthenticated()")
    public ResponseEntity<List<RolePolicyDto>> getMyPolicies(
            @AuthenticationPrincipal AuthenticatedUserPrincipal principal) {
        return ResponseEntity.ok(policyService.getMyPublishedPolicies(principal));
    }
}
