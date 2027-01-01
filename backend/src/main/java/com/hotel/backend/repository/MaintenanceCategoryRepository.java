package com.hotel.backend.repository;

import com.hotel.backend.model.Hotel;
import com.hotel.backend.model.MaintenanceCategory;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface MaintenanceCategoryRepository extends JpaRepository<MaintenanceCategory, Long> {

    List<MaintenanceCategory> findByHotelOrderByIdAsc(Hotel hotel);

    Optional<MaintenanceCategory> findByIdAndHotelId(Long id, Long hotelId);

    boolean existsByHotelAndNameIgnoreCase(Hotel hotel, String name);

    long countByHotel(Hotel hotel);
}
