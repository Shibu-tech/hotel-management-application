package com.hotel.backend.repository;

import com.hotel.backend.model.TaskEscalation;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

@Repository
public interface TaskEscalationRepository extends JpaRepository<TaskEscalation, Long> {

    List<TaskEscalation> findByHotelIdOrderByCreatedAtDesc(Long hotelId);

    List<TaskEscalation> findByHotelIdAndStatusInOrderByCreatedAtDesc(Long hotelId, Collection<String> statuses);

    Optional<TaskEscalation> findByIdAndHotelId(Long id, Long hotelId);

    Optional<TaskEscalation> findFirstByHotelIdAndSourceTypeAndSourceIdAndStatusOrderByCreatedAtDesc(
            Long hotelId, String sourceType, String sourceId, String status);

    Optional<TaskEscalation> findFirstByHotelIdAndSourceTypeAndSourceIdOrderByCreatedAtDesc(
            Long hotelId, String sourceType, String sourceId);
}
