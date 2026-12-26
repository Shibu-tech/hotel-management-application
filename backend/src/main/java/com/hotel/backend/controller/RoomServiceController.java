package com.hotel.backend.controller;

import com.hotel.backend.dto.RoomServiceDtos.ActionRequest;
import com.hotel.backend.dto.RoomServiceDtos.CreateRequest;
import com.hotel.backend.dto.RoomServiceDtos.RequestView;
import com.hotel.backend.security.AuthenticatedUserPrincipal;
import com.hotel.backend.service.RoomServiceWorkflow;
import com.hotel.backend.service.RoomServiceCatalog;
import jakarta.validation.Valid;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.Base64;
import java.util.List;
import java.util.UUID;

import static com.hotel.backend.controller.GuestAuthController.GUEST_COOKIE_NAME;

@RestController
@RequestMapping("/api")
public class RoomServiceController {
    private final RoomServiceWorkflow workflow;

    private final RoomServiceCatalog catalog;

    public RoomServiceController(RoomServiceWorkflow workflow, RoomServiceCatalog catalog) {
        this.workflow = workflow;
        this.catalog = catalog;
    }

    @GetMapping("/hotels/{slug}/room-service/categories")
    public List<RoomServiceCatalog.Category> categories(@PathVariable String slug,
            @AuthenticationPrincipal AuthenticatedUserPrincipal staff) {
        return catalog.categories(slug, staff);
    }

    @PostMapping("/hotels/{slug}/room-service/categories")
    @ResponseStatus(HttpStatus.CREATED)
    public RoomServiceCatalog.Category createCategory(@PathVariable String slug,
            @AuthenticationPrincipal AuthenticatedUserPrincipal staff, @Valid @RequestBody RoomServiceCatalog.CategoryInput input) {
        return catalog.saveCategory(slug, staff, null, input);
    }

    @PutMapping("/hotels/{slug}/room-service/categories/{code}")
    public RoomServiceCatalog.Category renameCategory(@PathVariable String slug, @PathVariable String code,
            @AuthenticationPrincipal AuthenticatedUserPrincipal staff, @Valid @RequestBody RoomServiceCatalog.CategoryInput input) {
        return catalog.saveCategory(slug, staff, code, input);
    }

    @DeleteMapping("/hotels/{slug}/room-service/categories/{code}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteCategory(@PathVariable String slug, @PathVariable String code,
            @AuthenticationPrincipal AuthenticatedUserPrincipal staff) {
        catalog.removeCategory(slug, staff, code);
    }

    @GetMapping("/hotels/{slug}/room-service/catalog")
    public List<RoomServiceCatalog.Item> manage(@PathVariable String slug,
            @AuthenticationPrincipal AuthenticatedUserPrincipal staff) {
        return catalog.manage(slug, staff);
    }

    @PostMapping("/hotels/{slug}/room-service/catalog")
    @ResponseStatus(HttpStatus.CREATED)
    public UUID createItem(@PathVariable String slug, @AuthenticationPrincipal AuthenticatedUserPrincipal staff,
            @Valid @RequestBody RoomServiceCatalog.Settings settings) {
        return catalog.save(slug, staff, null, settings);
    }

    @PutMapping("/hotels/{slug}/room-service/catalog/{id}")
    public UUID updateItem(@PathVariable String slug, @PathVariable UUID id,
            @AuthenticationPrincipal AuthenticatedUserPrincipal staff,
            @Valid @RequestBody RoomServiceCatalog.Settings settings) {
        return catalog.save(slug, staff, id, settings);
    }

    @DeleteMapping("/hotels/{slug}/room-service/catalog/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteItem(@PathVariable String slug, @PathVariable UUID id,
            @AuthenticationPrincipal AuthenticatedUserPrincipal staff) {
        catalog.remove(slug, staff, id);
    }

    @GetMapping("/guest-auth/room-service/catalog")
    public List<RoomServiceCatalog.Offer> guestCatalog(
            @CookieValue(name = GUEST_COOKIE_NAME, required = false) String token) {
        return catalog.guestOffers(token);
    }

    @GetMapping("/hotels/{slug}/rooms/{roomNumber}/room-service-folio")
    public List<RoomServiceCatalog.FolioLine> staffFolio(@PathVariable String slug, @PathVariable String roomNumber,
                                                       @AuthenticationPrincipal AuthenticatedUserPrincipal staff) {
        return catalog.staffFolio(slug, roomNumber, staff);
    }

    @GetMapping("/guest-auth/room-service/folio")
    public List<RoomServiceCatalog.FolioLine> guestFolio(
            @CookieValue(name = GUEST_COOKIE_NAME, required = false) String token) {
        return catalog.folio(token);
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

    @GetMapping("/hotels/{slug}/room-service/{id}/inspection-photos/{eventIndex}/{photoIndex}")
    public ResponseEntity<byte[]> inspectionPhoto(@PathVariable String slug,
            @AuthenticationPrincipal AuthenticatedUserPrincipal staff, @PathVariable UUID id,
            @PathVariable int eventIndex, @PathVariable int photoIndex) {
        String photo = workflow.inspectionPhoto(slug, staff, id, eventIndex, photoIndex);
        int separator = photo.indexOf(',');
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .contentType(MediaType.parseMediaType(photo.substring(5, photo.indexOf(';'))))
                .body(Base64.getDecoder().decode(photo.substring(separator + 1)));
    }

    @PostMapping("/hotels/{slug}/room-service/{id}/actions")
    public RequestView staffAction(@PathVariable String slug, @AuthenticationPrincipal AuthenticatedUserPrincipal staff,
            @PathVariable UUID id, @Valid @RequestBody ActionRequest input) {
        return workflow.staffAction(slug, staff, id, input);
    }
}
