package com.hotel.backend.repository;

import com.hotel.backend.model.RoomServiceRequest;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface RoomServiceRequestRepository extends JpaRepository<RoomServiceRequest, UUID> {
    List<RoomServiceRequest> findByHotelIdAndRoomNumberAndStayRefOrderByCreatedAtDesc(
            Long hotelId, String roomNumber, String stayRef);

    List<RoomServiceRequest> findByHotelIdOrderByCreatedAtDesc(Long hotelId);

    List<RoomServiceRequest> findByHotelIdAndDepartmentIdOrderByCreatedAtDesc(Long hotelId, Long departmentId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    List<RoomServiceRequest> findByHotelIdAndRoomNumberAndStayRefAndStatusNotIn(
            Long hotelId, String roomNumber, String stayRef, Collection<RoomServiceRequest.Status> terminalStatuses);

    Optional<RoomServiceRequest> findByIdAndHotelIdAndDepartmentId(UUID id, Long hotelId, Long departmentId);

    void deleteByHotelId(Long hotelId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    Optional<RoomServiceRequest> findByIdAndHotelId(UUID id, Long hotelId);
}
