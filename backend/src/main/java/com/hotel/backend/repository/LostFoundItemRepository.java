package com.hotel.backend.repository;

import com.hotel.backend.model.Hotel;
import com.hotel.backend.model.LostFoundItem;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface LostFoundItemRepository extends JpaRepository<LostFoundItem, Long> {
    List<LostFoundItem> findByHotelOrderByCreatedAtDescIdDesc(Hotel hotel);
    Optional<LostFoundItem> findByIdAndHotel(Long id, Hotel hotel);
}
