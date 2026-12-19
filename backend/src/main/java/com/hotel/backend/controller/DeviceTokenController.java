package com.hotel.backend.controller;

import com.hotel.backend.security.AuthenticatedUserPrincipal;
import com.hotel.backend.service.PushNotificationService;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@RestController
@RequestMapping("/api/notifications")
public class DeviceTokenController {

    public record DeviceTokenRequest(String token, String platform) {}

    private final PushNotificationService pushNotificationService;

    public DeviceTokenController(PushNotificationService pushNotificationService) {
        this.pushNotificationService = pushNotificationService;
    }

    @PostMapping("/device-token")
    public ResponseEntity<Map<String, Object>> registerDeviceToken(
            @AuthenticationPrincipal AuthenticatedUserPrincipal principal,
            @RequestBody DeviceTokenRequest request) {
        if (principal == null) {
            return ResponseEntity.status(401).build();
        }
        pushNotificationService.registerToken(
                principal.getUserId(),
                principal.getHotelId(),
                request != null ? request.token() : null,
                request != null ? request.platform() : "android");
        return ResponseEntity.ok(Map.of("registered", true));
    }

    @DeleteMapping("/device-token")
    public ResponseEntity<Map<String, Object>> removeDeviceToken(
            @RequestBody(required = false) DeviceTokenRequest request) {
        if (request != null && request.token() != null) {
            pushNotificationService.removeToken(request.token());
        }
        return ResponseEntity.ok(Map.of("removed", true));
    }
}
