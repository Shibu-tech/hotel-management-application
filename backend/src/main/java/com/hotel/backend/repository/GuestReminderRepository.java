package com.hotel.backend.repository;

import com.hotel.backend.model.GuestReminder;
import com.hotel.backend.model.Hotel;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface GuestReminderRepository extends JpaRepository<GuestReminder, Long> {

    List<GuestReminder> findByHotelOrderByCreatedAtDescIdDesc(Hotel hotel);

    List<GuestReminder> findByHotelAndRoomNumberOrderByCreatedAtDescIdDesc(Hotel hotel, String roomNumber);

    Optional<GuestReminder> findByIdAndHotel(Long id, Hotel hotel);
}
