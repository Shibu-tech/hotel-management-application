package com.hotel.backend.repository;

import com.hotel.backend.model.Hotel;
import com.hotel.backend.model.VipGuest;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface VipGuestRepository extends JpaRepository<VipGuest, Long> {

    List<VipGuest> findByHotelOrderByCreatedAtDesc(Hotel hotel);

    Optional<VipGuest> findFirstByHotelAndStayRefOrderByCreatedAtDesc(Hotel hotel, String stayRef);

    List<VipGuest> findByHotelAndRoomNumberAndStatusIn(Hotel hotel, String roomNumber, List<String> statuses);

    /** Every VIP record of one stay - used when Front Desk permanently deletes a checked-out guest. */
    List<VipGuest> findByHotelAndRoomNumberAndStayRef(Hotel hotel, String roomNumber, String stayRef);

    void deleteByHotelId(Long hotelId);
}
