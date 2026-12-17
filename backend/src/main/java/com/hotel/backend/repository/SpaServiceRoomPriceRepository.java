package com.hotel.backend.repository;

import com.hotel.backend.model.SpaServiceRoomPrice;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

@Repository
public interface SpaServiceRoomPriceRepository extends JpaRepository<SpaServiceRoomPrice, Long> {
}
