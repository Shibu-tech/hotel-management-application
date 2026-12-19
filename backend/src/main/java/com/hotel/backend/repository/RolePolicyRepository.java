package com.hotel.backend.repository;

import com.hotel.backend.model.RolePolicy;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface RolePolicyRepository extends JpaRepository<RolePolicy, Long> {

    @Query("SELECT p FROM RolePolicy p LEFT JOIN FETCH p.hotel WHERE p.targetRole = :targetRole ORDER BY p.sortOrder ASC, p.createdAt ASC, p.id ASC")
    List<RolePolicy> findAllByTargetRoleOrderBySortOrder(@Param("targetRole") String targetRole);

    @Query("SELECT p FROM RolePolicy p LEFT JOIN FETCH p.hotel WHERE p.targetRole = 'GENERAL_MANAGER' AND (p.hotel IS NULL OR p.hotel.id = :hotelId) ORDER BY p.sortOrder ASC, p.createdAt ASC, p.id ASC")
    List<RolePolicy> findGmPoliciesForHotel(@Param("hotelId") Long hotelId);

    @Query("SELECT p FROM RolePolicy p LEFT JOIN FETCH p.hotel WHERE p.targetRole = 'GENERAL_MANAGER' AND p.published = true AND (p.hotel IS NULL OR p.hotel.id = :hotelId) ORDER BY p.sortOrder ASC, p.createdAt ASC, p.id ASC")
    List<RolePolicy> findPublishedGmPoliciesForHotel(@Param("hotelId") Long hotelId);

    @Query("SELECT p FROM RolePolicy p LEFT JOIN FETCH p.hotel WHERE p.hotel.id = :hotelId AND p.targetRole <> 'GENERAL_MANAGER' ORDER BY p.sortOrder ASC, p.createdAt ASC, p.id ASC")
    List<RolePolicy> findStaffPoliciesByHotelId(@Param("hotelId") Long hotelId);

    @Query("SELECT p FROM RolePolicy p LEFT JOIN FETCH p.hotel WHERE p.hotel.id = :hotelId AND p.targetRole = :targetRole AND p.published = true ORDER BY p.sortOrder ASC, p.createdAt ASC, p.id ASC")
    List<RolePolicy> findPublishedByHotelIdAndTargetRole(
            @Param("hotelId") Long hotelId,
            @Param("targetRole") String targetRole);

    void deleteByHotelId(Long hotelId);
}
