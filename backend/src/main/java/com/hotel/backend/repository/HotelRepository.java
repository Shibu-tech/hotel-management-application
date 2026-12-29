package com.hotel.backend.repository;

import com.hotel.backend.model.Hotel;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;

@Repository
public interface HotelRepository extends JpaRepository<Hotel, Long> {
    Optional<Hotel> findBySlug(String slug);
    boolean existsBySlug(String slug);
    List<Hotel> findByActiveTrueOrderByNameAsc();

    @Modifying
    @Query("UPDATE Hotel h SET h.diningGstPercent = :gstPercent WHERE h.id = :hotelId")
    int updateDiningGstPercent(@Param("hotelId") Long hotelId, @Param("gstPercent") BigDecimal gstPercent);
}
