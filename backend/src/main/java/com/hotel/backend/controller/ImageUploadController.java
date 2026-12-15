package com.hotel.backend.controller;

import com.hotel.backend.dto.GuestSessionResponse;
import com.hotel.backend.dto.ImageUploadResponse;
import com.hotel.backend.security.AuthenticatedUserPrincipal;
import com.hotel.backend.service.GridFsImageService;
import com.hotel.backend.service.GuestAuthService;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.core.io.InputStreamResource;
import org.springframework.data.mongodb.gridfs.GridFsResource;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.util.concurrent.TimeUnit;

@RestController
@RequestMapping("/api/images")
public class ImageUploadController {

    private final GridFsImageService gridFsImageService;
    private final GuestAuthService guestAuthService;

    public ImageUploadController(GridFsImageService gridFsImageService, GuestAuthService guestAuthService) {
        this.gridFsImageService = gridFsImageService;
        this.guestAuthService = guestAuthService;
    }

    @PostMapping(value = "/upload", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<ImageUploadResponse> uploadImage(
            @RequestParam("file") MultipartFile file,
            @RequestParam(value = "folder", required = false, defaultValue = "general") String folder,
            @AuthenticationPrincipal AuthenticatedUserPrincipal staffPrincipal,
            HttpServletRequest request) throws IOException {

        String uploadedBy = resolveUploaderIdentity(staffPrincipal, request);
        ImageUploadResponse saved = gridFsImageService.storeImage(file, folder, uploadedBy);
        return ResponseEntity.status(HttpStatus.CREATED).body(saved);
    }

    @GetMapping("/{id}")
    public ResponseEntity<InputStreamResource> getImage(@PathVariable String id) throws IOException {
        GridFsResource resource = gridFsImageService.loadImage(id);
        String contentType = resource.getContentType();
        MediaType mediaType = (contentType != null && !contentType.isBlank())
                ? MediaType.parseMediaType(contentType)
                : MediaType.APPLICATION_OCTET_STREAM;

        return ResponseEntity.ok()
                .contentType(mediaType)
                .contentLength(resource.contentLength())
                .cacheControl(CacheControl.maxAge(365, TimeUnit.DAYS).cachePublic())
                .body(new InputStreamResource(resource.getInputStream()));
    }

    private String resolveUploaderIdentity(AuthenticatedUserPrincipal staffPrincipal, HttpServletRequest request) {
        if (staffPrincipal != null && staffPrincipal.isActive()) {
            return staffPrincipal.getEmail();
        }
        String guestToken = extractGuestCookie(request);
        if (guestToken != null && !guestToken.isBlank()) {
            GuestSessionResponse session = guestAuthService.verifyGuestSession(guestToken);
            return session.getGuestEmail() != null ? session.getGuestEmail() : ("room-" + session.getRoomNumber());
        }
        throw new AccessDeniedException("Authentication required to upload images.");
    }

    private String extractGuestCookie(HttpServletRequest request) {
        Cookie[] cookies = request.getCookies();
        if (cookies == null) {
            return null;
        }
        for (Cookie cookie : cookies) {
            if (GuestAuthController.GUEST_COOKIE_NAME.equals(cookie.getName())) {
                return cookie.getValue();
            }
        }
        return null;
    }
}
