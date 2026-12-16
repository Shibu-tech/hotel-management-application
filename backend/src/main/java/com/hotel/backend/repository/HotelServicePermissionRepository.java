package com.hotel.backend.repository;

import com.hotel.backend.model.HotelServicePermission;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface HotelServicePermissionRepository extends JpaRepository<HotelServicePermission, Long> {

    List<HotelServicePermission> findByHotelIdOrderByIdAsc(Long hotelId);

    Optional<HotelServicePermission> findByHotelIdAndServiceKey(Long hotelId, String serviceKey);

    void deleteByHotelId(Long hotelId);

    void deleteByServiceKeyIn(Iterable<String> serviceKeys);
}
