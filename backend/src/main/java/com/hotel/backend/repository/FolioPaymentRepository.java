package com.hotel.backend.repository;

import com.hotel.backend.model.FolioPayment;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface FolioPaymentRepository extends JpaRepository<FolioPayment, Long> {
    List<FolioPayment> findByHotelIdAndRoomNumberAndStayRefOrderByCreatedAtAsc(Long hotelId, String roomNumber, String stayRef);
    List<FolioPayment> findByHotelIdAndRoomNumberOrderByCreatedAtAsc(Long hotelId, String roomNumber);
    void deleteByHotelIdAndStayRef(Long hotelId, String stayRef);
}
