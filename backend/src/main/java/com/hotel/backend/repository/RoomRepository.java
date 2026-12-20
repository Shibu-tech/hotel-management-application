package com.hotel.backend.repository;

import com.hotel.backend.model.Hotel;
import com.hotel.backend.model.Room;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.time.Instant;

@Repository
public interface RoomRepository extends JpaRepository<Room, Long> {

    List<Room> findByHotelOrderByFloorAscRoomNumberAsc(Hotel hotel);

    Optional<Room> findByHotelAndRoomNumber(Hotel hotel, String roomNumber);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    Optional<Room> findOneByHotelIdAndRoomNumber(Long hotelId, String roomNumber);

    Optional<Room> findByHotelIdAndRoomNumber(Long hotelId, String roomNumber);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    List<Room> findByDndTrueAndDndUntilLessThanEqual(Instant now);

    List<Room> findByDndTrueAndDndUntilIsNotNull();

    boolean existsByHotelAndRoomNumber(Hotel hotel, String roomNumber);

    long countByHotel(Hotel hotel);

    long countByHotelAndTypeTagIgnoreCase(Hotel hotel, String typeTag);

    void deleteByHotelAndRoomNumber(Hotel hotel, String roomNumber);

    void deleteByHotelAndFloor(Hotel hotel, Integer floor);

    void deleteByHotelId(Long hotelId);
}
