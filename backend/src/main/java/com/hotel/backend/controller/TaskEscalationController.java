package com.hotel.backend.controller;

import com.hotel.backend.dto.TaskEscalationDtos.CreateTaskEscalationRequest;
import com.hotel.backend.dto.TaskEscalationDtos.DirectEscalateRequest;
import com.hotel.backend.dto.TaskEscalationDtos.NoteRequest;
import com.hotel.backend.dto.TaskEscalationDtos.ReassignDecisionRequest;
import com.hotel.backend.dto.TaskEscalationDtos.TaskEscalationDto;
import com.hotel.backend.security.AuthenticatedUserPrincipal;
import com.hotel.backend.service.TaskEscalationService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/hotels/{slug}/task-escalations")
public class TaskEscalationController {

    private final TaskEscalationService escalationService;

    public TaskEscalationController(TaskEscalationService escalationService) {
        this.escalationService = escalationService;
    }

    @GetMapping
    @PreAuthorize("@tenantAuth.canReadRooms(authentication, #slug)")
    public ResponseEntity<List<TaskEscalationDto>> list(
            @PathVariable String slug,
            @RequestParam(name = "department", required = false) String department,
            @RequestParam(name = "gmOnly", required = false, defaultValue = "false") boolean gmOnly,
            @AuthenticationPrincipal AuthenticatedUserPrincipal principal) {
        return ResponseEntity.ok(escalationService.listForHotel(slug, department, gmOnly, principal));
    }

    @PostMapping
    @PreAuthorize("@tenantAuth.canReadRooms(authentication, #slug)")
    public ResponseEntity<TaskEscalationDto> createBlocker(
            @PathVariable String slug,
            @Valid @RequestBody CreateTaskEscalationRequest request,
            @AuthenticationPrincipal AuthenticatedUserPrincipal principal) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(escalationService.createBlocker(slug, request, principal));
    }

    @PostMapping("/{id}/resolve")
    @PreAuthorize("@tenantAuth.canManageRooms(authentication, #slug)")
    public ResponseEntity<TaskEscalationDto> resolve(
            @PathVariable String slug,
            @PathVariable Long id,
            @RequestBody(required = false) NoteRequest body,
            @AuthenticationPrincipal AuthenticatedUserPrincipal principal) {
        return ResponseEntity.ok(escalationService.resolveBySupervisor(slug, id, body != null ? body.note() : null, principal));
    }

    @PostMapping("/{id}/escalate")
    @PreAuthorize("@tenantAuth.canManageRooms(authentication, #slug)")
    public ResponseEntity<TaskEscalationDto> escalate(
            @PathVariable String slug,
            @PathVariable Long id,
            @RequestBody(required = false) NoteRequest body,
            @AuthenticationPrincipal AuthenticatedUserPrincipal principal) {
        return ResponseEntity.ok(escalationService.escalateToGm(slug, id, body != null ? body.note() : null, principal));
    }

    @PostMapping("/direct-escalate")
    @PreAuthorize("@tenantAuth.canManageRooms(authentication, #slug)")
    public ResponseEntity<TaskEscalationDto> directEscalate(
            @PathVariable String slug,
            @Valid @RequestBody DirectEscalateRequest request,
            @AuthenticationPrincipal AuthenticatedUserPrincipal principal) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(escalationService.directEscalateToGm(slug, request, principal));
    }

    @PostMapping("/{id}/gm-resolve")
    @PreAuthorize("@tenantAuth.canManageHotelStaff(authentication, #slug)")
    public ResponseEntity<TaskEscalationDto> gmResolve(
            @PathVariable String slug,
            @PathVariable Long id,
            @RequestBody(required = false) NoteRequest body,
            @AuthenticationPrincipal AuthenticatedUserPrincipal principal) {
        return ResponseEntity.ok(escalationService.gmResolve(slug, id, body != null ? body.note() : null, principal));
    }

    @PostMapping("/{id}/reassign-decision")
    @PreAuthorize("@tenantAuth.canManageRooms(authentication, #slug)")
    public ResponseEntity<TaskEscalationDto> decideReassign(
            @PathVariable String slug,
            @PathVariable Long id,
            @Valid @RequestBody ReassignDecisionRequest body,
            @AuthenticationPrincipal AuthenticatedUserPrincipal principal) {
        return ResponseEntity.ok(escalationService.decideReassign(slug, id, body.decision(), body.note(), principal));
    }

    @PostMapping("/by-source/{sourceType}/{sourceId}/reassign-decision")
    @PreAuthorize("@tenantAuth.canManageRooms(authentication, #slug)")
    public ResponseEntity<TaskEscalationDto> decideReassignBySource(
            @PathVariable String slug,
            @PathVariable String sourceType,
            @PathVariable String sourceId,
            @Valid @RequestBody ReassignDecisionRequest body,
            @AuthenticationPrincipal AuthenticatedUserPrincipal principal) {
        return ResponseEntity.ok(
                escalationService.decideReassignBySource(slug, sourceType, sourceId, body.decision(), body.note(), principal));
    }
}
