package com.hotel.backend.controller;

import com.hotel.backend.dto.HotelNotificationSoundDtos.NotificationSoundResponse;
import com.hotel.backend.dto.HotelNotificationSoundDtos.UpdateNotificationSoundRequest;
import com.hotel.backend.model.Hotel;
import com.hotel.backend.security.AuthenticatedUserPrincipal;
import com.hotel.backend.service.GridFsAudioService;
import com.hotel.backend.service.HotelNotificationSoundService;
import jakarta.validation.Valid;
import org.springframework.core.io.InputStreamResource;
import org.springframework.data.mongodb.gridfs.GridFsResource;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.util.concurrent.TimeUnit;

@RestController
@RequestMapping("/api")
public class NotificationSoundController {

    private final HotelNotificationSoundService soundService;
    private final GridFsAudioService gridFsAudioService;

    public NotificationSoundController(
            HotelNotificationSoundService soundService,
            GridFsAudioService gridFsAudioService) {
        this.soundService = soundService;
        this.gridFsAudioService = gridFsAudioService;
    }

    @GetMapping({"/admin/hotels/{hotelId}/notification-sound", "/admin/hotel/{hotelId}/notification-sound"})
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<NotificationSoundResponse> getAdminHotelSound(@PathVariable Long hotelId) {
        return ResponseEntity.ok(soundService.getForAdmin(hotelId));
    }

    @PutMapping({"/admin/hotels/{hotelId}/notification-sound", "/admin/hotel/{hotelId}/notification-sound"})
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<NotificationSoundResponse> updateAdminHotelSound(
            @PathVariable Long hotelId,
            @Valid @RequestBody UpdateNotificationSoundRequest request) {
        return ResponseEntity.ok(soundService.updateSoundSelection(hotelId, request.soundId()));
    }

    @PostMapping(value = {"/admin/hotels/{hotelId}/notification-sound/upload", "/admin/hotel/{hotelId}/notification-sound/upload"}, consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<NotificationSoundResponse> uploadAdminHotelSound(
            @PathVariable Long hotelId,
            @RequestParam("file") MultipartFile file,
            @AuthenticationPrincipal AuthenticatedUserPrincipal principal) throws IOException {
        String actor = principal != null ? principal.getEmail() : "admin";
        return ResponseEntity.ok(soundService.uploadCustomSound(hotelId, file, actor));
    }

    @PostMapping({"/admin/hotels/{hotelId}/notification-sound/reset", "/admin/hotel/{hotelId}/notification-sound/reset"})
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<NotificationSoundResponse> restoreAdminHotelDefault(@PathVariable Long hotelId) {
        return ResponseEntity.ok(soundService.restoreDefault(hotelId));
    }

    @GetMapping("/hotels/{slug}/notification-sound")
    @PreAuthorize("@tenantAuth.canAccessHotelBySlug(authentication, #slug)")
    public ResponseEntity<NotificationSoundResponse> getHotelNotificationSound(@PathVariable String slug) {
        return ResponseEntity.ok(soundService.getForHotelSlug(slug));
    }

    @PutMapping("/hotels/{slug}/notification-sound")
    @PreAuthorize("@tenantAuth.canManageHotelStaff(authentication, #slug)")
    public ResponseEntity<NotificationSoundResponse> updateHotelNotificationSound(
            @PathVariable String slug,
            @Valid @RequestBody UpdateNotificationSoundRequest request) {
        return ResponseEntity.ok(soundService.updateSoundSelectionBySlug(slug, request.soundId()));
    }

    @PostMapping(value = "/hotels/{slug}/notification-sound/upload", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @PreAuthorize("@tenantAuth.canManageHotelStaff(authentication, #slug)")
    public ResponseEntity<NotificationSoundResponse> uploadHotelCustomSound(
            @PathVariable String slug,
            @RequestParam("file") MultipartFile file,
            @AuthenticationPrincipal AuthenticatedUserPrincipal principal) throws IOException {
        String actor = principal != null ? principal.getEmail() : "staff";
        return ResponseEntity.ok(soundService.uploadCustomSoundBySlug(slug, file, actor));
    }

    @PostMapping("/hotels/{slug}/notification-sound/reset")
    @PreAuthorize("@tenantAuth.canManageHotelStaff(authentication, #slug)")
    public ResponseEntity<NotificationSoundResponse> restoreHotelDefaultSound(@PathVariable String slug) {
        return ResponseEntity.ok(soundService.restoreDefaultBySlug(slug));
    }

    @GetMapping("/hotels/{slug}/notification-sound/audio/{fileId}")
    @PreAuthorize("@tenantAuth.canAccessHotelBySlug(authentication, #slug)")
    public ResponseEntity<InputStreamResource> streamHotelCustomAudio(
            @PathVariable String slug,
            @PathVariable String fileId) throws IOException {
        Hotel hotel = soundService.findBySlugOrThrow(slug);
        GridFsResource resource = gridFsAudioService.loadAudioForHotel(fileId, hotel.getId());
        String contentType = resource.getContentType();
        MediaType mediaType = (contentType != null && !contentType.isBlank())
                ? MediaType.parseMediaType(contentType)
                : MediaType.parseMediaType("audio/mpeg");

        return ResponseEntity.ok()
                .contentType(mediaType)
                .contentLength(resource.contentLength())
                .cacheControl(CacheControl.maxAge(1, TimeUnit.DAYS).cachePrivate())
                .body(new InputStreamResource(resource.getInputStream()));
    }
}
