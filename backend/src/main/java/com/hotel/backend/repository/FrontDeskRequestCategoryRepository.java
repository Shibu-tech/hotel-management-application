package com.hotel.backend.repository;

import com.hotel.backend.model.FrontDeskRequestCategory;
import com.hotel.backend.model.Hotel;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface FrontDeskRequestCategoryRepository extends JpaRepository<FrontDeskRequestCategory, Long> {

    List<FrontDeskRequestCategory> findByHotelOrderByNameAsc(Hotel hotel);

    boolean existsByHotelAndNameIgnoreCase(Hotel hotel, String name);

    Optional<FrontDeskRequestCategory> findByIdAndHotelId(Long id, Long hotelId);

    long countByHotel(Hotel hotel);

    void deleteByHotelId(Long hotelId);
}
