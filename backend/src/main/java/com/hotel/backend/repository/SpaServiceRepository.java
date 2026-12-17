package com.hotel.backend.repository;

import com.hotel.backend.model.SpaService;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface SpaServiceRepository extends JpaRepository<SpaService, Long> {

    List<SpaService> findByHotelIdOrderByCategoryAscIdAsc(Long hotelId);

    List<SpaService> findByHotelIdAndAvailableTrueOrderByCategoryAscIdAsc(Long hotelId);

    Optional<SpaService> findByIdAndHotelId(Long id, Long hotelId);

    long countByHotelId(Long hotelId);

    void deleteByHotelId(Long hotelId);
}
