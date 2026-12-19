package com.hotel.backend.repository;

import com.hotel.backend.model.GuestPortalSession;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface GuestPortalSessionRepository extends JpaRepository<GuestPortalSession, String> {
    List<GuestPortalSession> findAllByHotelIdAndRoomNumberAndStayRefAndRevokedAtIsNull(
            Long hotelId, String roomNumber, String stayRef);

    /** Every portal session (revoked or not) of one stay - used when Front Desk permanently deletes a guest. */
    List<GuestPortalSession> findAllByHotelIdAndRoomNumberAndStayRef(
            Long hotelId, String roomNumber, String stayRef);
}
