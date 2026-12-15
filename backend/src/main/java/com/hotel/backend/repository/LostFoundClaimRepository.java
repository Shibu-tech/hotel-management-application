package com.hotel.backend.repository;

import com.hotel.backend.model.Hotel;
import com.hotel.backend.model.LostFoundClaim;
import com.hotel.backend.model.LostFoundItem;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface LostFoundClaimRepository extends JpaRepository<LostFoundClaim, Long> {
    List<LostFoundClaim> findByHotelOrderByCreatedAtDescIdDesc(Hotel hotel);
    Optional<LostFoundClaim> findByIdAndHotel(Long id, Hotel hotel);
    Optional<LostFoundClaim> findFirstByItemAndHotelOrderByCreatedAtDescIdDesc(LostFoundItem item, Hotel hotel);
}
