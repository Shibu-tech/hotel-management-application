package com.hotel.backend.repository;

import com.hotel.backend.model.HotelSpaConfig;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.Optional;

@Repository
public interface HotelSpaConfigRepository extends JpaRepository<HotelSpaConfig, Long> {

    Optional<HotelSpaConfig> findByHotelId(Long hotelId);

    @Modifying
    @Query("update HotelSpaConfig c set c.catalogVersion = c.catalogVersion + 1 where c.hotel.id = :hotelId")
    void incrementCatalogVersion(@Param("hotelId") Long hotelId);

    void deleteByHotelId(Long hotelId);
}
