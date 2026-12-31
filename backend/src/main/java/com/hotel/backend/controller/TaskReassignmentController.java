package com.hotel.backend.controller;

import com.hotel.backend.dto.TaskReassignmentDtos.ApproveReassignmentRequest;
import com.hotel.backend.dto.TaskReassignmentDtos.CreateReassignmentRequest;
import com.hotel.backend.dto.TaskReassignmentDtos.RejectReassignmentRequest;
import com.hotel.backend.dto.TaskReassignmentDtos.ReplacementRecommendationDto;
import com.hotel.backend.dto.TaskReassignmentDtos.TaskReassignmentDto;
import com.hotel.backend.security.AuthenticatedUserPrincipal;
import com.hotel.backend.service.TaskReassignmentService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/hotels/{slug}/task-reassignments")
public class TaskReassignmentController {

    private final TaskReassignmentService reassignmentService;

    public TaskReassignmentController(TaskReassignmentService reassignmentService) {
        this.reassignmentService = reassignmentService;
    }

    @GetMapping
    @PreAuthorize("@tenantAuth.canReadRooms(authentication, #slug)")
    public ResponseEntity<List<TaskReassignmentDto>> list(
            @PathVariable String slug,
            @RequestParam(name = "department", required = false) String department,
            @RequestParam(name = "status", required = false) String status) {
        return ResponseEntity.ok(reassignmentService.listForHotel(slug, department, status));
    }

    @GetMapping("/mine")
    @PreAuthorize("@tenantAuth.canReadRooms(authentication, #slug)")
    public ResponseEntity<List<TaskReassignmentDto>> listMine(
            @PathVariable String slug,
            @AuthenticationPrincipal AuthenticatedUserPrincipal principal) {
        return ResponseEntity.ok(reassignmentService.listMine(slug, principal));
    }

    @PostMapping
    @PreAuthorize("@tenantAuth.canReadRooms(authentication, #slug)")
    public ResponseEntity<TaskReassignmentDto> create(
            @PathVariable String slug,
            @Valid @RequestBody CreateReassignmentRequest request,
            @AuthenticationPrincipal AuthenticatedUserPrincipal principal) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(reassignmentService.createRequest(slug, request, principal));
    }

    @GetMapping("/{id}/recommendations")
    @PreAuthorize("@tenantAuth.canManageRooms(authentication, #slug)")
    public ResponseEntity<List<ReplacementRecommendationDto>> getRecommendations(
            @PathVariable String slug,
            @PathVariable Long id) {
        return ResponseEntity.ok(reassignmentService.getRecommendations(slug, id));
    }

    @PostMapping("/{id}/approve")
    @PreAuthorize("@tenantAuth.canManageRooms(authentication, #slug)")
    public ResponseEntity<TaskReassignmentDto> approve(
            @PathVariable String slug,
            @PathVariable Long id,
            @Valid @RequestBody ApproveReassignmentRequest request,
            @AuthenticationPrincipal AuthenticatedUserPrincipal principal) {
        return ResponseEntity.ok(reassignmentService.approveRequest(slug, id, request, principal));
    }

    @PostMapping("/{id}/reject")
    @PreAuthorize("@tenantAuth.canManageRooms(authentication, #slug)")
    public ResponseEntity<TaskReassignmentDto> reject(
            @PathVariable String slug,
            @PathVariable Long id,
            @Valid @RequestBody RejectReassignmentRequest request,
            @AuthenticationPrincipal AuthenticatedUserPrincipal principal) {
        return ResponseEntity.ok(reassignmentService.rejectRequest(slug, id, request, principal));
    }
}
