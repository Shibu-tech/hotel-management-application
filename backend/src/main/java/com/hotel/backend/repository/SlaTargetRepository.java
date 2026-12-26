package com.hotel.backend.repository;

import com.hotel.backend.model.SlaTarget;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface SlaTargetRepository extends JpaRepository<SlaTarget, Long> {

    List<SlaTarget> findByHotelIdOrderByDisplayNameAsc(Long hotelId);

    Optional<SlaTarget> findByHotelIdAndDepartmentKey(Long hotelId, String departmentKey);

    void deleteByHotelId(Long hotelId);
}
