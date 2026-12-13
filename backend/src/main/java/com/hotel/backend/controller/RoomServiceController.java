package com.hotel.backend.controller;

import com.hotel.backend.dto.RoomServiceDtos.ActionRequest;
import com.hotel.backend.dto.RoomServiceDtos.CreateRequest;
import com.hotel.backend.dto.RoomServiceDtos.RequestView;
import com.hotel.backend.security.AuthenticatedUserPrincipal;
import com.hotel.backend.service.RoomServiceWorkflow;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

import static com.hotel.backend.controller.GuestAuthController.GUEST_COOKIE_NAME;

@RestController
@RequestMapping("/api")
public class RoomServiceController {
    private final RoomServiceWorkflow workflow;

    public RoomServiceController(RoomServiceWorkflow workflow) {
        this.workflow = workflow;
    }

    @GetMapping("/guest-auth/room-service")
    public List<RequestView> guestRequests(@CookieValue(name = GUEST_COOKIE_NAME, required = false) String token) {
        return workflow.guestRequests(token);
    }

    @PostMapping("/guest-auth/room-service")
    @ResponseStatus(HttpStatus.CREATED)
    public RequestView submit(@CookieValue(name = GUEST_COOKIE_NAME, required = false) String token,
                              @Valid @RequestBody CreateRequest input) {
        return workflow.submit(token, input);
    }

    @PostMapping("/guest-auth/room-service/{id}/actions")
    public RequestView guestAction(@CookieValue(name = GUEST_COOKIE_NAME, required = false) String token,
                                   @PathVariable UUID id, @Valid @RequestBody ActionRequest input) {
        return workflow.guestAction(token, id, input);
    }

    @GetMapping("/hotels/{slug}/room-service")
    public List<RequestView> staffRequests(@PathVariable String slug,
                                           @AuthenticationPrincipal AuthenticatedUserPrincipal staff) {
        return workflow.staffRequests(slug, staff);
    }

    @PostMapping("/hotels/{slug}/room-service/{id}/actions")
    public RequestView staffAction(@PathVariable String slug, @AuthenticationPrincipal AuthenticatedUserPrincipal staff,
                                   @PathVariable UUID id, @Valid @RequestBody ActionRequest input) {
        return workflow.staffAction(slug, staff, id, input);
    }
}
