package com.hotel.backend.repository;

import com.hotel.backend.model.UserDeviceToken;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface UserDeviceTokenRepository extends JpaRepository<UserDeviceToken, Long> {

    Optional<UserDeviceToken> findByFcmToken(String fcmToken);

    List<UserDeviceToken> findByUserId(Long userId);

    List<UserDeviceToken> findByUserIdIn(List<Long> userIds);

    void deleteByFcmToken(String fcmToken);
}
