package com.hotel.backend.controller;

import com.hotel.backend.dto.FrontDeskRequestDtos.CategoryDto;
import com.hotel.backend.dto.FrontDeskRequestDtos.CreateCategoryInput;
import com.hotel.backend.dto.FrontDeskRequestDtos.CreateGuestRequestInput;
import com.hotel.backend.dto.FrontDeskRequestDtos.CreateStaffCaseInput;
import com.hotel.backend.dto.FrontDeskRequestDtos.ReplyInput;
import com.hotel.backend.dto.FrontDeskRequestDtos.RequestDto;
import com.hotel.backend.dto.FrontDeskRequestDtos.RoutingStaffDto;
import com.hotel.backend.dto.FrontDeskRequestDtos.StaffActionInput;
import com.hotel.backend.security.AuthenticatedUserPrincipal;
import com.hotel.backend.service.FrontDeskRealtimeService;
import com.hotel.backend.service.FrontDeskRequestService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.util.List;

import static com.hotel.backend.controller.GuestAuthController.GUEST_COOKIE_NAME;

@RestController
@RequestMapping("/api")
public class FrontDeskRequestController {

    private final FrontDeskRequestService frontDeskRequestService;
    private final FrontDeskRealtimeService realtimeService;

    public FrontDeskRequestController(
            FrontDeskRequestService frontDeskRequestService,
            FrontDeskRealtimeService realtimeService) {
        this.frontDeskRequestService = frontDeskRequestService;
        this.realtimeService = realtimeService;
    }

    // ------------------------------------------------------------------
    // Guest Portal Endpoints (Protected via Guest QR HttpOnly Session Cookie)
    // ------------------------------------------------------------------

    @GetMapping("/guest-auth/request-categories")
    public ResponseEntity<List<CategoryDto>> getGuestRequestCategories(
            @CookieValue(name = GUEST_COOKIE_NAME, required = false) String token,
            CsrfToken csrfToken) {
        if (csrfToken != null) {
            csrfToken.getToken();
        }
        return ResponseEntity.ok(frontDeskRequestService.listCategoriesForGuest(token));
    }

    @GetMapping("/guest-auth/front-desk-requests")
    public ResponseEntity<List<RequestDto>> getGuestRequests(
            @CookieValue(name = GUEST_COOKIE_NAME, required = false) String token,
            CsrfToken csrfToken) {
        if (csrfToken != null) {
            csrfToken.getToken();
        }
        return ResponseEntity.ok(frontDeskRequestService.listGuestRequests(token));
    }

    @PostMapping("/guest-auth/front-desk-requests")
    public ResponseEntity<RequestDto> createGuestRequest(
            @CookieValue(name = GUEST_COOKIE_NAME, required = false) String token,
            @Valid @RequestBody CreateGuestRequestInput input) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(frontDeskRequestService.createGuestRequest(token, input));
    }

    @PostMapping("/guest-auth/front-desk-requests/{id}/reply")
    public ResponseEntity<RequestDto> replyAsGuest(
            @CookieValue(name = GUEST_COOKIE_NAME, required = false) String token,
            @PathVariable Long id,
            @Valid @RequestBody ReplyInput input) {
        return ResponseEntity.ok(frontDeskRequestService.addGuestReply(token, id, input.text()));
    }

    @PostMapping("/guest-auth/front-desk-requests/{id}/read")
    public ResponseEntity<RequestDto> markGuestRead(
            @CookieValue(name = GUEST_COOKIE_NAME, required = false) String token,
            @PathVariable Long id) {
        return ResponseEntity.ok(frontDeskRequestService.markGuestRead(token, id));
    }

    @org.springframework.web.bind.annotation.ExceptionHandler(java.io.IOException.class)
    public void handleStreamDisconnect(java.io.IOException error, jakarta.servlet.http.HttpServletResponse response)
            throws java.io.IOException {
        // A disconnected stream already sent its headers and cannot accept a JSON error body.
        if (!response.isCommitted() || response.getContentType() == null
                || !response.getContentType().startsWith(MediaType.TEXT_EVENT_STREAM_VALUE)) throw error;
    }

    @GetMapping(value = "/guest-auth/front-desk-stream", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public SseEmitter streamGuestUpdates(
            @CookieValue(name = GUEST_COOKIE_NAME, required = false) String token) {
        Long hotelId = frontDeskRequestService.resolveHotelIdForGuest(token);
        return realtimeService.subscribeHotel(hotelId);
    }

    // ------------------------------------------------------------------
    // Public Hotel Request Categories (Guest Preview Read-Only)
    // ------------------------------------------------------------------

    @GetMapping("/hotels/{slug}/public/request-categories")
    public ResponseEntity<List<CategoryDto>> getPublicHotelRequestCategories(@PathVariable String slug) {
        return ResponseEntity.ok(frontDeskRequestService.listCategoriesForStaff(slug));
    }

    // ------------------------------------------------------------------
    // Staff Front Desk Endpoints (Tenant-Isolated)
    // ------------------------------------------------------------------

    @GetMapping("/hotels/{slug}/request-categories")
    @PreAuthorize("@tenantAuth.canReadRooms(authentication, #slug)")
    public ResponseEntity<List<CategoryDto>> getHotelRequestCategories(@PathVariable String slug) {
        return ResponseEntity.ok(frontDeskRequestService.listCategoriesForStaff(slug));
    }

    @PostMapping("/hotels/{slug}/request-categories")
    @PreAuthorize("@tenantAuth.canManageRooms(authentication, #slug)")
    public ResponseEntity<CategoryDto> addHotelRequestCategory(
            @PathVariable String slug,
            @Valid @RequestBody CreateCategoryInput input) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(frontDeskRequestService.addCategory(slug, input));
    }

    @DeleteMapping("/hotels/{slug}/request-categories/{id}")
    @PreAuthorize("@tenantAuth.canManageRooms(authentication, #slug)")
    public ResponseEntity<Void> deleteHotelRequestCategory(
            @PathVariable String slug,
            @PathVariable Long id) {
        frontDeskRequestService.deleteCategory(slug, id);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/hotels/{slug}/front-desk-requests/routing-staff")
    @PreAuthorize("@tenantAuth.canReadRooms(authentication, #slug)")
    public ResponseEntity<List<RoutingStaffDto>> getRoutingStaff(
            @PathVariable String slug,
            @RequestParam(required = false) String department) {
        return ResponseEntity.ok(frontDeskRequestService.listRoutingStaff(slug, department));
    }

    @GetMapping("/hotels/{slug}/front-desk-requests")
    @PreAuthorize("@tenantAuth.canReadRooms(authentication, #slug)")
    public ResponseEntity<List<RequestDto>> getHotelFrontDeskRequests(@PathVariable String slug) {
        return ResponseEntity.ok(frontDeskRequestService.listHotelRequests(slug));
    }

    @PostMapping("/hotels/{slug}/front-desk-requests")
    @PreAuthorize("@tenantAuth.canManageRooms(authentication, #slug)")
    public ResponseEntity<RequestDto> createStaffFrontDeskCase(
            @PathVariable String slug,
            @AuthenticationPrincipal AuthenticatedUserPrincipal staff,
            @Valid @RequestBody CreateStaffCaseInput input) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(frontDeskRequestService.createStaffCase(slug, staff, input));
    }

    @PostMapping("/hotels/{slug}/front-desk-requests/{id}/action")
    @PreAuthorize("@tenantAuth.canManageRooms(authentication, #slug)")
    public ResponseEntity<RequestDto> applyStaffAction(
            @PathVariable String slug,
            @AuthenticationPrincipal AuthenticatedUserPrincipal staff,
            @PathVariable Long id,
            @Valid @RequestBody StaffActionInput input) {
        return ResponseEntity.ok(frontDeskRequestService.applyStaffAction(slug, staff, id, input));
    }

    @DeleteMapping("/hotels/{slug}/front-desk-requests/{id}")
    @PreAuthorize("@tenantAuth.canManageRooms(authentication, #slug)")
    public ResponseEntity<Void> deleteCompletedFrontDeskRequest(
            @PathVariable String slug,
            @PathVariable Long id) {
        frontDeskRequestService.deleteCompletedRequest(slug, id);
        return ResponseEntity.noContent().build();
    }

    @GetMapping(value = "/hotels/{slug}/front-desk-stream", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    @PreAuthorize("@tenantAuth.canReadRooms(authentication, #slug)")
    public SseEmitter streamHotelUpdates(@PathVariable String slug) {
        Long hotelId = frontDeskRequestService.resolveHotelIdForStaff(slug);
        return realtimeService.subscribeHotel(hotelId);
    }
}
