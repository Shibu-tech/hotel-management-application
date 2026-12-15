package com.hotel.backend.repository;

import com.hotel.backend.model.GuestLostReport;
import com.hotel.backend.model.Hotel;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface GuestLostReportRepository extends JpaRepository<GuestLostReport, Long> {
    List<GuestLostReport> findByHotelOrderByCreatedAtDescIdDesc(Hotel hotel);
    List<GuestLostReport> findByHotelAndRoomNumberOrderByCreatedAtDescIdDesc(Hotel hotel, String roomNumber);
    Optional<GuestLostReport> findByIdAndHotel(Long id, Hotel hotel);
}
