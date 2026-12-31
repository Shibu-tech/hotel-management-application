package com.hotel.backend.repository;

import com.hotel.backend.model.TaskReassignmentRequest;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface TaskReassignmentRequestRepository extends JpaRepository<TaskReassignmentRequest, Long> {

    List<TaskReassignmentRequest> findByHotelIdOrderByCreatedAtDesc(Long hotelId);

    List<TaskReassignmentRequest> findByHotelIdAndStatusOrderByCreatedAtDesc(Long hotelId, String status);

    List<TaskReassignmentRequest> findByHotelIdAndRequesterIdOrderByCreatedAtDesc(Long hotelId, Long requesterId);

    Optional<TaskReassignmentRequest> findByIdAndHotelId(Long id, Long hotelId);

    Optional<TaskReassignmentRequest> findFirstByHotelIdAndSourceTypeAndSourceIdAndStatusOrderByCreatedAtDesc(
            Long hotelId, String sourceType, String sourceId, String status);
}
