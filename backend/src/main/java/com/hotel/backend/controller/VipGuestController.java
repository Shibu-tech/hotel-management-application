package com.hotel.backend.controller;

import com.hotel.backend.dto.RegisterVipGuestRequest;
import com.hotel.backend.dto.VipGuestDto;
import com.hotel.backend.security.AuthenticatedUserPrincipal;
import com.hotel.backend.service.VipGuestService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/hotels/{slug}/vip-guests")
public class VipGuestController {

    private final VipGuestService vipGuestService;

    public VipGuestController(VipGuestService vipGuestService) {
        this.vipGuestService = vipGuestService;
    }

    @GetMapping
    @PreAuthorize("@tenantAuth.canReadRooms(authentication, #slug)")
    public ResponseEntity<List<VipGuestDto>> listVipGuests(@PathVariable String slug) {
        return ResponseEntity.ok(vipGuestService.listVipGuests(slug));
    }

    @PostMapping
    @PreAuthorize("@tenantAuth.canManageRooms(authentication, #slug)")
    public ResponseEntity<VipGuestDto> registerVipGuest(
            @PathVariable String slug,
            @Valid @RequestBody RegisterVipGuestRequest request,
            Authentication authentication) {
        String verifiedBy = "Front Desk";
        if (authentication != null && authentication.getPrincipal() instanceof AuthenticatedUserPrincipal p) {
            verifiedBy = switch (p.getRole()) {
                case GENERAL_MANAGER -> "General Manager";
                case ADMIN -> "Platform Admin";
                default -> "Front Desk";
            };
        }
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(vipGuestService.registerVipGuest(slug, request, verifiedBy));
    }
}
