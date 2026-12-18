package com.hotel.backend.repository;

import com.hotel.backend.model.GuestServiceCharge;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface GuestServiceChargeRepository extends JpaRepository<GuestServiceCharge, Long> {

    List<GuestServiceCharge> findByHotelIdAndRoomNumberAndStayRefOrderByCreatedAtDescIdDesc(
            Long hotelId, String roomNumber, String stayRef);

    List<GuestServiceCharge> findByHotelIdAndRoomNumberOrderByCreatedAtDescIdDesc(
            Long hotelId, String roomNumber);

    Optional<GuestServiceCharge> findFirstByHotelIdAndRoomNumberAndStayRefAndReference(
            Long hotelId, String roomNumber, String stayRef, String reference);
}
