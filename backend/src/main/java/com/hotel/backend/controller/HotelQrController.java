package com.hotel.backend.controller;

import com.hotel.backend.dto.HotelQrDto;
import com.hotel.backend.dto.HotelQrUrlResponse;
import com.hotel.backend.service.QRCodeService;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.net.URI;
import java.util.List;

@RestController
@RequestMapping("/api/hotels")
public class HotelQrController {

    private final QRCodeService qrCodeService;

    public HotelQrController(QRCodeService qrCodeService) {
        this.qrCodeService = qrCodeService;
    }

    @GetMapping(value = "/{hotelId}/qr", produces = MediaType.IMAGE_PNG_VALUE)
    @PreAuthorize("@tenantAuth.canManageHotelQr(authentication, #hotelId)")
    public ResponseEntity<byte[]> getHotelQrCode(
            @PathVariable Long hotelId,
            @RequestParam(name = "width", required = false, defaultValue = "0") int width,
            @RequestParam(name = "height", required = false, defaultValue = "0") int height,
            @RequestParam(name = "baseUrl", required = false) String baseUrl,
            @RequestParam(name = "roomNumber", required = false) String roomNumber,
            HttpServletRequest request) {
        String publicOrigin = extractPublicHttpsOrigin(request, baseUrl);
        byte[] qrBytes = roomNumber != null && !roomNumber.isBlank()
                ? qrCodeService.generateHotelQrCode(hotelId, width, height, publicOrigin, roomNumber)
                : publicOrigin != null
                    ? qrCodeService.generateHotelQrCode(hotelId, width, height, publicOrigin)
                    : qrCodeService.generateHotelQrCode(hotelId, width, height);
        return ResponseEntity.ok()
                .contentType(MediaType.IMAGE_PNG)
                .body(qrBytes);
    }

    @GetMapping("/{hotelId}/qr/url")
    @PreAuthorize("@tenantAuth.canManageHotelQr(authentication, #hotelId)")
    public ResponseEntity<HotelQrUrlResponse> getHotelQrUrl(
            @PathVariable Long hotelId,
            @RequestParam(name = "baseUrl", required = false) String baseUrl,
            @RequestParam(name = "roomNumber", required = false) String roomNumber,
            HttpServletRequest request) {
        String publicOrigin = extractPublicHttpsOrigin(request, baseUrl);
        HotelQrUrlResponse response = roomNumber != null && !roomNumber.isBlank()
                ? qrCodeService.getHotelQrUrl(hotelId, publicOrigin, roomNumber)
                : publicOrigin != null
                    ? qrCodeService.getHotelQrUrl(hotelId, publicOrigin)
                    : qrCodeService.getHotelQrUrl(hotelId);
        return ResponseEntity.ok(response);
    }

    @GetMapping(value = "/{hotelId}/qr/download", produces = MediaType.IMAGE_PNG_VALUE)
    @PreAuthorize("@tenantAuth.canManageHotelQr(authentication, #hotelId)")
    public ResponseEntity<byte[]> downloadHotelQrCode(
            @PathVariable Long hotelId,
            @RequestParam(name = "width", required = false, defaultValue = "0") int width,
            @RequestParam(name = "height", required = false, defaultValue = "0") int height,
            @RequestParam(name = "baseUrl", required = false) String baseUrl,
            @RequestParam(name = "roomNumber", required = false) String roomNumber,
            HttpServletRequest request) {
        String publicOrigin = extractPublicHttpsOrigin(request, baseUrl);
        byte[] qrBytes = roomNumber != null && !roomNumber.isBlank()
                ? qrCodeService.generateHotelQrCode(hotelId, width, height, publicOrigin, roomNumber)
                : publicOrigin != null
                    ? qrCodeService.generateHotelQrCode(hotelId, width, height, publicOrigin)
                    : qrCodeService.generateHotelQrCode(hotelId, width, height);
        String filename = roomNumber == null || roomNumber.isBlank()
                ? "hotel-" + hotelId + "-qr.png"
                : "hotel-" + hotelId + "-room-" + roomNumber.replaceAll("[^A-Za-z0-9_-]", "_") + "-qr.png";
        return ResponseEntity.ok()
                .contentType(MediaType.IMAGE_PNG)
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"" + filename + "\"")
                .body(qrBytes);
    }

    @GetMapping("/qr")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<List<HotelQrDto>> getAllHotelsQr(
            @RequestParam(name = "baseUrl", required = false) String baseUrl,
            HttpServletRequest request) {
        String publicOrigin = extractPublicHttpsOrigin(request, baseUrl);
        List<HotelQrDto> list = publicOrigin != null
                ? qrCodeService.getAllHotelsQrInfo(publicOrigin)
                : qrCodeService.getAllHotelsQrInfo();
        return ResponseEntity.ok(list);
    }

    private static String extractPublicHttpsOrigin(HttpServletRequest request, String explicitBaseUrl) {
        String[] candidates = new String[] {
                explicitBaseUrl,
                request != null ? request.getHeader("Origin") : null,
                request != null ? request.getHeader("Referer") : null
        };
        for (String candidate : candidates) {
            if (candidate == null || candidate.isBlank()) {
                continue;
            }
            try {
                URI uri = URI.create(candidate.trim());
                String scheme = uri.getScheme();
                String host = uri.getHost();
                if (!"https".equalsIgnoreCase(scheme) || host == null || host.isBlank()) {
                    continue;
                }
                String lowerHost = host.toLowerCase();
                if ("localhost".equals(lowerHost) || "127.0.0.1".equals(lowerHost)) {
                    continue;
                }
                if (!(lowerHost.equals("hotel-management-application-seven.vercel.app") || lowerHost.endsWith(".vercel.app"))) {
                    continue;
                }
                return uri.getPort() > 0 ? scheme + "://" + host + ":" + uri.getPort() : scheme + "://" + host;
            } catch (Exception ignored) {
                // Ignore malformed origin header and continue to next candidate
            }
        }
        return null;
    }
}
