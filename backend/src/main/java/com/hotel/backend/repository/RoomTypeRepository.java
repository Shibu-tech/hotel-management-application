package com.hotel.backend.repository;

import com.hotel.backend.model.Hotel;
import com.hotel.backend.model.RoomType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface RoomTypeRepository extends JpaRepository<RoomType, Long> {

    List<RoomType> findByHotelOrderByNameAsc(Hotel hotel);

    Optional<RoomType> findByHotelAndTagIgnoreCase(Hotel hotel, String tag);

    boolean existsByHotelAndTagIgnoreCase(Hotel hotel, String tag);

    boolean existsByHotelAndNameIgnoreCase(Hotel hotel, String name);

    void deleteByHotelId(Long hotelId);
}
