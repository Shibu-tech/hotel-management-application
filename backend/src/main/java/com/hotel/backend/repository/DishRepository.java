package com.hotel.backend.repository;

import com.hotel.backend.model.Dish;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface DishRepository extends JpaRepository<Dish, Long> {

    List<Dish> findByHotelIdOrderByCreatedAtDesc(Long hotelId);

    List<Dish> findByHotelIdAndAvailableTrueOrderByCreatedAtDesc(Long hotelId);

    Optional<Dish> findByIdAndHotelId(Long id, Long hotelId);
}
