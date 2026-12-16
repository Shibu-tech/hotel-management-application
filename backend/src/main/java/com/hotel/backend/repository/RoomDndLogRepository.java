package com.hotel.backend.repository;

import com.hotel.backend.model.RoomDndLog;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface RoomDndLogRepository extends JpaRepository<RoomDndLog, Long> {

    List<RoomDndLog> findByHotelIdAndRoomNumberAndStayRefOrderByCreatedAtDesc(
            Long hotelId, String roomNumber, String stayRef);

    List<RoomDndLog> findByHotelIdAndRoomNumberOrderByCreatedAtDesc(
            Long hotelId, String roomNumber);

    void deleteByHotelId(Long hotelId);
}
