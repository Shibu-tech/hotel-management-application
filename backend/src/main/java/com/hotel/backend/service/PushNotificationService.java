package com.hotel.backend.service;

import com.google.auth.oauth2.GoogleCredentials;
import com.google.firebase.FirebaseApp;
import com.google.firebase.FirebaseOptions;
import com.google.firebase.messaging.AndroidConfig;
import com.google.firebase.messaging.AndroidNotification;
import com.google.firebase.messaging.FirebaseMessaging;
import com.google.firebase.messaging.FirebaseMessagingException;
import com.google.firebase.messaging.Message;
import com.google.firebase.messaging.MessagingErrorCode;
import com.google.firebase.messaging.Notification;
import com.hotel.backend.model.Role;
import com.hotel.backend.model.User;
import com.hotel.backend.model.UserDeviceToken;
import com.hotel.backend.repository.UserDeviceTokenRepository;
import com.hotel.backend.repository.UserRepository;
import jakarta.annotation.PostConstruct;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

@Service
public class PushNotificationService {

    private static final Logger log = LoggerFactory.getLogger(PushNotificationService.class);
    private static final String ANDROID_CHANNEL_ID = "task_alerts";

    private final UserDeviceTokenRepository tokenRepository;
    private final UserRepository userRepository;
    private final String serviceAccountJson;
    private volatile boolean firebaseReady = false;

    public PushNotificationService(
            UserDeviceTokenRepository tokenRepository,
            UserRepository userRepository,
            @Value("${app.firebase.service-account-json:}") String serviceAccountJson) {
        this.tokenRepository = tokenRepository;
        this.userRepository = userRepository;
        this.serviceAccountJson = serviceAccountJson;
    }

    @PostConstruct
    public void initFirebase() {
        String rawJson = serviceAccountJson;
        if (rawJson == null || rawJson.isBlank()) {
            rawJson = System.getenv("FIREBASE_SERVICE_ACCOUNT_JSON");
        }
        if (rawJson == null || rawJson.isBlank()) {
            rawJson = System.getProperty("FIREBASE_SERVICE_ACCOUNT_JSON");
        }
        if (rawJson == null || rawJson.isBlank()) {
            log.info("FIREBASE_SERVICE_ACCOUNT_JSON is not set; Android push notifications are disabled until configured.");
            return;
        }
        try {
            if (FirebaseApp.getApps().isEmpty()) {
                try (ByteArrayInputStream stream = new ByteArrayInputStream(
                        rawJson.trim().getBytes(StandardCharsets.UTF_8))) {
                    FirebaseOptions options = FirebaseOptions.builder()
                            .setCredentials(GoogleCredentials.fromStream(stream))
                            .build();
                    FirebaseApp.initializeApp(options);
                }
            }
            firebaseReady = true;
            log.info("Firebase Admin SDK initialized for Android FCM push notifications (credential length={}).", rawJson.trim().length());
        } catch (Exception ex) {
            log.warn("Failed to initialize Firebase Admin SDK: {}", ex.getMessage());
        }
    }

    @Transactional
    public void registerToken(Long userId, Long hotelId, String fcmToken, String platform) {
        if (userId == null || fcmToken == null || fcmToken.isBlank()) {
            throw new IllegalArgumentException("Valid user and FCM token are required.");
        }
        String trimmedToken = fcmToken.trim();
        UserDeviceToken entity = tokenRepository.findByFcmToken(trimmedToken)
                .orElseGet(UserDeviceToken::new);
        entity.setUserId(userId);
        entity.setHotelId(hotelId);
        entity.setFcmToken(trimmedToken);
        entity.setPlatform((platform != null && !platform.isBlank()) ? platform.trim().toLowerCase(Locale.ROOT) : "android");
        tokenRepository.save(entity);
    }

    @Transactional
    public void removeToken(String fcmToken) {
        if (fcmToken != null && !fcmToken.isBlank()) {
            tokenRepository.deleteByFcmToken(fcmToken.trim());
        }
    }

    public boolean isFirebaseReady() {
        return firebaseReady;
    }

    public int countTokensForUser(Long userId) {
        if (userId == null) return 0;
        return tokenRepository.findByUserId(userId).size();
    }

    @Transactional
    public void notifyUser(Long userId, String title, String body, Map<String, String> data) {
        if (!firebaseReady || userId == null) {
            log.info("FCM push skipped in notifyUser: firebaseReady={}, userId={}", firebaseReady, userId);
            return;
        }
        List<UserDeviceToken> tokens = tokenRepository.findByUserId(userId);
        if (tokens.isEmpty()) {
            log.info("FCM push skipped in notifyUser: no registered device tokens for userId={}", userId);
            return;
        }
        sendToTokens(tokens, title, body, data);
    }

    @Transactional
    public void notifyDepartmentFulfillers(
            Long hotelId,
            String departmentKeyword,
            String title,
            String body,
            Map<String, String> data) {
        if (!firebaseReady || hotelId == null) {
            return;
        }
        String keyword = departmentKeyword != null ? departmentKeyword.toLowerCase(Locale.ROOT) : "";
        List<Long> targetUserIds = userRepository.findByHotelIdWithDepartment(hotelId).stream()
                .filter(User::isActive)
                .filter(u -> u.getRole() == Role.FULFILLER)
                .filter(u -> keyword.isEmpty()
                        || (u.getDepartment() != null && u.getDepartment().getName() != null
                        && u.getDepartment().getName().toLowerCase(Locale.ROOT).contains(keyword)))
                .map(User::getId)
                .toList();

        if (targetUserIds.isEmpty()) {
            return;
        }
        List<UserDeviceToken> tokens = tokenRepository.findByUserIdIn(targetUserIds);
        if (!tokens.isEmpty()) {
            sendToTokens(tokens, title, body, data);
        }
    }

    private void sendToTokens(List<UserDeviceToken> tokens, String title, String body, Map<String, String> data) {
        Map<String, String> safeData = new LinkedHashMap<>();
        if (data != null) {
            data.forEach((k, v) -> {
                if (k != null && v != null) {
                    safeData.put(k, v);
                }
            });
        }

        AndroidConfig androidConfig = AndroidConfig.builder()
                .setPriority(AndroidConfig.Priority.HIGH)
                .setNotification(AndroidNotification.builder()
                        .setChannelId(ANDROID_CHANNEL_ID)
                        .setSound("default")
                        .setDefaultVibrateTimings(true)
                        .setVisibility(AndroidNotification.Visibility.PUBLIC)
                        .build())
                .build();

        Notification notification = Notification.builder()
                .setTitle(title)
                .setBody(body)
                .build();

        for (UserDeviceToken deviceToken : tokens) {
            Message message = Message.builder()
                    .setToken(deviceToken.getFcmToken())
                    .setNotification(notification)
                    .setAndroidConfig(androidConfig)
                    .putAllData(safeData)
                    .build();
            try {
                String messageId = FirebaseMessaging.getInstance().send(message);
                log.info("FCM push sent to userId={} (messageId={})", deviceToken.getUserId(), messageId);
            } catch (FirebaseMessagingException ex) {
                MessagingErrorCode code = ex.getMessagingErrorCode();
                if (code == MessagingErrorCode.UNREGISTERED || code == MessagingErrorCode.INVALID_ARGUMENT) {
                    tokenRepository.deleteByFcmToken(deviceToken.getFcmToken());
                } else {
                    log.warn("FCM send failed for user {}: {}", deviceToken.getUserId(), ex.getMessage());
                }
            } catch (Exception ex) {
                log.warn("Unexpected FCM error for user {}: {}", deviceToken.getUserId(), ex.getMessage());
            }
        }
    }
}
