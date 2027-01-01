package com.hotel.backend.repository;

import com.hotel.backend.model.MaintenanceIssue;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface MaintenanceIssueRepository extends JpaRepository<MaintenanceIssue, Long> {

    List<MaintenanceIssue> findByHotelIdOrderByCreatedAtDesc(Long hotelId);

    List<MaintenanceIssue> findByHotelIdAndAssigneeIdOrderByCreatedAtDesc(Long hotelId, Long assigneeId);

    List<MaintenanceIssue> findByHotelIdAndAssigneeIdOrHotelIdAndReassignedFromIdOrderByCreatedAtDesc(
            Long hotelId1, Long assigneeId, Long hotelId2, Long reassignedFromId);

    List<MaintenanceIssue> findByHotelIdAndRoomNumberAndStayRefAndActiveForGuestTrueOrderByCreatedAtDesc(
            Long hotelId, String roomNumber, String stayRef);

    List<MaintenanceIssue> findByHotelIdAndRoomNumberAndActiveForGuestTrueOrderByCreatedAtDesc(
            Long hotelId, String roomNumber);

    List<MaintenanceIssue> findByHotelIdAndRoomNumberOrderByCreatedAtDesc(
            Long hotelId, String roomNumber);

    /** Every issue of one stay - used when Front Desk permanently deletes a checked-out guest. */
    List<MaintenanceIssue> findByHotelIdAndRoomNumberAndStayRef(Long hotelId, String roomNumber, String stayRef);
}
