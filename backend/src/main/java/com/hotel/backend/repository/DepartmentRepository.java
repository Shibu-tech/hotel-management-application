package com.hotel.backend.repository;

import com.hotel.backend.model.Department;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Optional;

@Repository
public interface DepartmentRepository extends JpaRepository<Department, Long> {
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT d FROM Department d WHERE d.id = :id")
    Optional<Department> findByIdForUpdate(@Param("id") Long id);

    List<Department> findByHotelIdOrderByNameAsc(Long hotelId);
    List<Department> findByHotelIdAndActiveTrueOrderByNameAsc(Long hotelId);
    Optional<Department> findByIdAndHotelId(Long id, Long hotelId);
    Optional<Department> findByHotelIdAndNameIgnoreCase(Long hotelId, String name);
    boolean existsByHotelIdAndNameIgnoreCase(Long hotelId, String name);
    boolean existsByHotelIdAndNameIgnoreCaseAndIdNot(Long hotelId, String name, Long id);

    @Modifying
    @Transactional
    void deleteByHotelId(Long hotelId);
}
