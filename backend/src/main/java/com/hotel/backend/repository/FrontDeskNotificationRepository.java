package com.hotel.backend.repository;

import com.hotel.backend.model.FrontDeskNotification;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

@Repository
public interface FrontDeskNotificationRepository extends JpaRepository<FrontDeskNotification, Long> {

    List<FrontDeskNotification> findByHotelIdAndIsReadFalseOrderByCreatedAtDesc(Long hotelId);

    List<FrontDeskNotification> findByHotelIdAndIsReadFalseAndCreatedAtAfterOrderByCreatedAtDesc(
            Long hotelId, LocalDateTime cutoff);

    List<FrontDeskNotification> findByHotelIdAndRequestIdAndIsReadFalse(Long hotelId, Long requestId);

    List<FrontDeskNotification> findByHotelIdAndActionTabIgnoreCaseAndIsReadFalse(Long hotelId, String actionTab);

    Optional<FrontDeskNotification> findByIdAndHotelId(Long id, Long hotelId);

    void deleteByCreatedAtBefore(LocalDateTime cutoff);

    void deleteByHotelId(Long hotelId);
}
