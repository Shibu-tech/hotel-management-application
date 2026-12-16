package com.hotel.backend.repository;

import com.hotel.backend.model.FrontDeskRequest;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface FrontDeskRequestRepository extends JpaRepository<FrontDeskRequest, Long> {

    List<FrontDeskRequest> findByHotelIdOrderByCreatedAtDesc(Long hotelId);

    List<FrontDeskRequest> findByHotelIdAndRoomNumberAndStayRefOrderByCreatedAtDesc(
            Long hotelId, String roomNumber, String stayRef);

    List<FrontDeskRequest> findByHotelIdAndRoomNumberOrderByCreatedAtDesc(Long hotelId, String roomNumber);

    Optional<FrontDeskRequest> findByIdAndHotelId(Long id, Long hotelId);

    long countByHotelId(Long hotelId);

    void deleteByHotelId(Long hotelId);
}
