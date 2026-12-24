package com.hotel.backend.repository;

import com.hotel.backend.model.RoomReservation;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

@Repository
public interface RoomReservationRepository extends JpaRepository<RoomReservation, Long> {
    List<RoomReservation> findByHotelIdAndStatusOrderByCreatedAtAsc(Long hotelId, String status);
    List<RoomReservation> findByHotelIdAndRoomNumberAndStatusOrderByCreatedAtAsc(Long hotelId, String roomNumber, String status);
    Optional<RoomReservation> findByHotelIdAndBookingRef(Long hotelId, String bookingRef);
    void deleteByHotelIdAndBookingRef(Long hotelId, String bookingRef);

    /** Auto-purge completed Check-Out reservations older than the 30-day retention window. */
    int deleteByStatusIgnoreCaseAndUpdatedAtBefore(String status, LocalDateTime cutoff);
}
