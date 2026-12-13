package com.hotel.backend.repository;

import com.hotel.backend.model.GuestIdType;
import com.hotel.backend.model.Hotel;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Optional;

public interface GuestIdTypeRepository extends JpaRepository<GuestIdType, Long> {
    List<GuestIdType> findByHotelOrderByNameAsc(Hotel hotel);
    Optional<GuestIdType> findByIdAndHotelId(Long id, Long hotelId);
    boolean existsByHotelAndNameIgnoreCase(Hotel hotel, String name);
    long countByHotel(Hotel hotel);

    @Modifying
    @Transactional
    void deleteByHotelId(Long hotelId);
}
