package com.hotel.backend.repository;

import com.hotel.backend.model.GuestOrder;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface GuestOrderRepository extends JpaRepository<GuestOrder, Long> {

    List<GuestOrder> findByHotelIdOrderByCreatedAtDesc(Long hotelId);

    List<GuestOrder> findByHotelIdAndRoomNumberOrderByCreatedAtDesc(Long hotelId, String roomNumber);

    List<GuestOrder> findByHotelIdAndRoomNumberAndActiveForGuestTrueOrderByCreatedAtDesc(Long hotelId, String roomNumber);

    List<GuestOrder> findByHotelIdAndRoomNumberAndStayRefAndActiveForGuestTrueOrderByCreatedAtDesc(
            Long hotelId, String roomNumber, String stayRef);

    /** Every order of one stay (active or not) - used when Front Desk permanently deletes a checked-out guest. */
    List<GuestOrder> findByHotelIdAndRoomNumberAndStayRef(Long hotelId, String roomNumber, String stayRef);
}
