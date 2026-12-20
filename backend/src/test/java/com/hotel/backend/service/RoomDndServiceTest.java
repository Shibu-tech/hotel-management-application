package com.hotel.backend.service;

import com.hotel.backend.dto.GuestSessionResponse;
import com.hotel.backend.dto.RoomDndDtos.UpdateGuestDndRequest;
import com.hotel.backend.model.Hotel;
import com.hotel.backend.model.Room;
import com.hotel.backend.repository.HotelRepository;
import com.hotel.backend.repository.RoomDndLogRepository;
import com.hotel.backend.repository.RoomRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.context.ApplicationEventPublisher;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class RoomDndServiceTest {
    private final RoomRepository rooms = mock(RoomRepository.class);
    private final RoomDndLogRepository logs = mock(RoomDndLogRepository.class);
    private final HotelRepository hotels = mock(HotelRepository.class);
    private final GuestAuthService guests = mock(GuestAuthService.class);
    private final FrontDeskNotificationService notifications = mock(FrontDeskNotificationService.class);
    private final FrontDeskRealtimeService realtime = mock(FrontDeskRealtimeService.class);
    private final ServiceVisibilityService visibility = mock(ServiceVisibilityService.class);
    private final RoomDndService service = new RoomDndService(
            rooms, logs, hotels, guests, notifications, realtime, visibility,
            mock(ApplicationEventPublisher.class), "Asia/Kolkata", "11:00");
    private Hotel hotel;
    private Room room;

    @BeforeEach
    void setUp() {
        hotel = new Hotel();
        hotel.setId(1L);
        room = new Room();
        room.setHotel(hotel);
        room.setRoomNumber("305");
        room.setOccupied(true);
        room.setBookingRef("STAY-1");
        room.setCheckOutDate(Instant.now().plusSeconds(86400).toString());
        when(guests.verifyGuestSession("guest")).thenReturn(
                GuestSessionResponse.builder().hotelId(1L).roomNumber("305").build());
        when(hotels.findById(1L)).thenReturn(Optional.of(hotel));
        when(rooms.findOneByHotelIdAndRoomNumber(1L, "305")).thenReturn(Optional.of(room));
    }

    @Test
    void acceptsIndefiniteAndScheduledDnd() {
        var indefinite = service.updateGuestDndState("guest", new UpdateGuestDndRequest(true, null, ""));
        assertTrue(indefinite.dnd());
        assertNull(room.getDndUntil());

        Instant until = Instant.now().plusSeconds(3600);
        var scheduled = service.updateGuestDndState("guest", new UpdateGuestDndRequest(true, null, "", until));
        assertEquals(until, scheduled.dndUntil());
        assertTrue(room.isDnd());
        assertEquals("DND", room.getBadgeStatus());
    }

    @Test
    void rejectsTimesOutsideTheStayWindow() {
        assertThrows(IllegalArgumentException.class, () -> service.updateGuestDndState(
                "guest", new UpdateGuestDndRequest(true, null, "", Instant.now().minusSeconds(1))));
        assertThrows(IllegalArgumentException.class, () -> service.updateGuestDndState(
                "guest", new UpdateGuestDndRequest(true, null, "", Instant.now().plusSeconds(90000))));
        assertFalse(room.isDnd());
    }

    @Test
    void resolvesLegacyCheckoutLabelsAcrossTheYearBoundary() {
        room.setCheckInDate("31 Dec 2030");
        room.setCheckOutDate("Fri 02 Jan · 12:30");
        var state = service.updateGuestDndState("guest", new UpdateGuestDndRequest(false, null, ""));
        assertEquals(Instant.parse("2031-01-02T07:00:00Z"), state.checkoutAt());
    }

    @Test
    void expiryClearsBadgeAndPublishesTheRoomUpdate() {
        room.setId(2L);
        room.setDnd(true);
        room.setDndUntil(Instant.now().minusSeconds(1));
        when(rooms.findByDndTrueAndDndUntilIsNotNull()).thenReturn(List.of(room));
        when(rooms.findByDndTrueAndDndUntilLessThanEqual(any())).thenReturn(List.of(room));
        service.recoverScheduledDnd();
        assertTrue(service.nextScheduledDnd().isPresent());
        service.expireScheduledDnd();
        assertFalse(room.isDnd());
        assertTrue(service.nextScheduledDnd().isEmpty());
        assertNull(room.getDndUntil());
        assertEquals("OCCUPIED", room.getBadgeStatus());
        verify(realtime).publishHotelEventAfterCommit(1L, "DND_UPDATED", null);
    }

    @Test
    void manualReleaseRemovesTheTimer() {
        room.setDnd(true);
        room.setDndUntil(Instant.now().plusSeconds(3600));
        service.updateGuestDndState("guest", new UpdateGuestDndRequest(false, null, ""));
        assertFalse(room.isDnd());
        assertNull(room.getDndUntil());
        assertEquals("OCCUPIED", room.getBadgeStatus());
    }
}
