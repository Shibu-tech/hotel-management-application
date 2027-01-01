package com.hotel.backend.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.hotel.backend.dto.CreateGuestOrderRequest;
import com.hotel.backend.dto.GuestOrderDto;
import com.hotel.backend.dto.GuestSessionResponse;
import com.hotel.backend.exception.ResourceNotFoundException;
import com.hotel.backend.model.GuestOrder;
import com.hotel.backend.model.Hotel;
import com.hotel.backend.model.Room;
import com.hotel.backend.repository.GuestOrderRepository;
import com.hotel.backend.repository.HotelRepository;
import com.hotel.backend.repository.RoomRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.text.NumberFormat;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;

@Service
public class GuestOrderService {

    private final GuestOrderRepository guestOrderRepository;
    private final HotelRepository hotelRepository;
    private final RoomRepository roomRepository;
    private final GuestAuthService guestAuthService;
    private final ObjectMapper objectMapper;
    private PushNotificationService pushNotificationService;
    private FrontDeskRealtimeService realtimeService;

    @Autowired(required = false)
    public void setPushNotificationService(PushNotificationService pushNotificationService) {
        this.pushNotificationService = pushNotificationService;
    }

    @Autowired(required = false)
    public void setRealtimeService(FrontDeskRealtimeService realtimeService) {
        this.realtimeService = realtimeService;
    }

    public GuestOrderService(
            GuestOrderRepository guestOrderRepository,
            HotelRepository hotelRepository,
            RoomRepository roomRepository,
            GuestAuthService guestAuthService,
            ObjectMapper objectMapper) {
        this.guestOrderRepository = guestOrderRepository;
        this.hotelRepository = hotelRepository;
        this.roomRepository = roomRepository;
        this.guestAuthService = guestAuthService;
        this.objectMapper = objectMapper;
    }

    @Transactional
    public GuestOrderDto placeOrderForGuest(String guestToken, CreateGuestOrderRequest request) {
        GuestSessionResponse session = guestAuthService.verifyGuestSession(guestToken);
        Hotel hotel = hotelRepository.findById(session.getHotelId())
                .orElseThrow(() -> new ResourceNotFoundException("Hotel not found with id: " + session.getHotelId()));
        Room room = roomRepository.findByHotelAndRoomNumber(hotel, session.getRoomNumber())
                .orElseThrow(() -> new ResourceNotFoundException("Room " + session.getRoomNumber() + " not found."));

        if (!room.isOccupied()) {
            throw new IllegalStateException("Room " + room.getRoomNumber() + " does not have an active stay.");
        }
        return createAndChargeOrder(hotel, room, request);
    }

    @Transactional
    public GuestOrderDto placeOrderForHotelRoom(String slug, CreateGuestOrderRequest request) {
        Hotel hotel = resolveHotel(slug);
        String roomNumber = request.roomNumber() != null ? request.roomNumber().trim() : "";
        if (roomNumber.isEmpty()) {
            throw new IllegalArgumentException("Room number is required.");
        }
        Room room = roomRepository.findByHotelAndRoomNumber(hotel, roomNumber)
                .orElseThrow(() -> new ResourceNotFoundException("Room " + roomNumber + " not found."));
        return createAndChargeOrder(hotel, room, request);
    }

    @Transactional(readOnly = true)
    public List<GuestOrderDto> getActiveOrdersForGuest(String guestToken) {
        GuestSessionResponse session = guestAuthService.verifyGuestSession(guestToken);
        String stayRef = session.getBookingRef();
        List<GuestOrder> orders = (stayRef != null && !stayRef.isBlank())
                ? guestOrderRepository.findByHotelIdAndRoomNumberAndStayRefAndActiveForGuestTrueOrderByCreatedAtDesc(
                        session.getHotelId(), session.getRoomNumber(), stayRef)
                : guestOrderRepository.findByHotelIdAndRoomNumberAndActiveForGuestTrueOrderByCreatedAtDesc(
                        session.getHotelId(), session.getRoomNumber());

        return orders.stream()
                .map(GuestOrderDto::fromEntity)
                .collect(Collectors.toList());
    }

    @Transactional(readOnly = true)
    public List<GuestOrderDto> getOrdersForHotel(String slug, String roomNumber, boolean activeOnly) {
        Hotel hotel = resolveHotel(slug);
        List<GuestOrder> orders;
        if (roomNumber != null && !roomNumber.isBlank()) {
            String cleanRoom = roomNumber.trim();
            if (activeOnly) {
                Room room = roomRepository.findByHotelAndRoomNumber(hotel, cleanRoom).orElse(null);
                if (room != null && room.isOccupied() && room.getBookingRef() != null && !room.getBookingRef().isBlank()) {
                    orders = guestOrderRepository.findByHotelIdAndRoomNumberAndStayRefAndActiveForGuestTrueOrderByCreatedAtDesc(
                            hotel.getId(), cleanRoom, room.getBookingRef());
                } else {
                    orders = guestOrderRepository.findByHotelIdAndRoomNumberAndActiveForGuestTrueOrderByCreatedAtDesc(
                            hotel.getId(), cleanRoom);
                }
            } else {
                orders = guestOrderRepository.findByHotelIdAndRoomNumberOrderByCreatedAtDesc(hotel.getId(), cleanRoom);
            }
        } else {
            orders = guestOrderRepository.findByHotelIdOrderByCreatedAtDesc(hotel.getId());
        }

        return orders.stream()
                .map(GuestOrderDto::fromEntity)
                .collect(Collectors.toList());
    }

    @Transactional
    public GuestOrderDto updateOrderStatus(String slug, Long orderId, String status) {
        Hotel hotel = resolveHotel(slug);
        GuestOrder order = guestOrderRepository.findById(orderId)
                .filter(o -> o.getHotel() != null && hotel.getId().equals(o.getHotel().getId()))
                .orElseThrow(() -> new ResourceNotFoundException("Order not found with id: " + orderId));
        String updatedFolio = null;
        if (status != null && !status.isBlank()) {
            String cleanStatus = status.trim();
            String lowerStatus = cleanStatus.toLowerCase(Locale.ROOT);
            java.time.LocalDateTime now = java.time.LocalDateTime.now();
            order.setStatus(cleanStatus);

            if (lowerStatus.equals("confirmed")
                    || lowerStatus.equals("accepted")
                    || lowerStatus.equals("preparing")
                    || lowerStatus.equals("in progress")
                    || lowerStatus.equals("ready")
                    || lowerStatus.equals("out for delivery")) {
                order.markAcknowledged(now);
            } else if (lowerStatus.equals("delivered") || lowerStatus.equals("completed")) {
                order.markAcknowledged(now);
                order.markDelivered(now);
            }

            boolean isRejectedOrCancelled = "Rejected".equalsIgnoreCase(cleanStatus)
                    || "Cancelled".equalsIgnoreCase(cleanStatus);
            if (isRejectedOrCancelled && order.isAddedToFolio()) {
                Room room = roomRepository.findOneByHotelIdAndRoomNumber(hotel.getId(), order.getRoomNumber()).orElse(null);
                if (room != null) {
                    BigDecimal currentBalance = parseFolioBalance(room.getFolioBalance());
                    BigDecimal nextBalance = currentBalance.subtract(order.getFinalAmount())
                            .max(BigDecimal.ZERO)
                            .setScale(2, RoundingMode.HALF_UP);
                    updatedFolio = formatInr(nextBalance);
                    room.setFolioBalance(updatedFolio);
                    roomRepository.save(room);
                }
                order.setAddedToFolio(false);
            }
        }
        GuestOrder saved = guestOrderRepository.save(order);
        if (realtimeService != null) {
            realtimeService.publishHotelEventAfterCommit(hotel.getId(), "ORDER_UPDATED", saved.getId());
            if (updatedFolio != null) {
                realtimeService.publishHotelEventAfterCommit(hotel.getId(), "ROOM_UPDATED", null);
            }
        }
        if (pushNotificationService != null && status != null) {
            String s = status.trim().toLowerCase(Locale.ROOT);
            if (s.equals("confirmed") || s.equals("preparing") || s.equals("out for delivery")) {
                pushNotificationService.notifyDepartmentFulfillers(
                        hotel.getId(),
                        "food",
                        "Dining Order " + saved.getStatus() + " · Room " + saved.getRoomNumber(),
                        "Order " + saved.getOrderRef() + " (" + saved.getStatus() + ")",
                        Map.of(
                                "type", "dining_order",
                                "department", "fnb",
                                "roomNumber", saved.getRoomNumber(),
                                "orderRef", saved.getOrderRef()));
            }
        }
        return GuestOrderDto.fromEntity(saved, updatedFolio);
    }

    @Transactional
    public void archiveGuestOrdersForStay(Long hotelId, String roomNumber, String stayRef) {
        if (hotelId == null || roomNumber == null || roomNumber.isBlank()) {
            return;
        }
        List<GuestOrder> activeOrders = (stayRef != null && !stayRef.isBlank())
                ? guestOrderRepository.findByHotelIdAndRoomNumberAndStayRefAndActiveForGuestTrueOrderByCreatedAtDesc(
                        hotelId, roomNumber, stayRef)
                : guestOrderRepository.findByHotelIdAndRoomNumberAndActiveForGuestTrueOrderByCreatedAtDesc(
                        hotelId, roomNumber);

        if (activeOrders.isEmpty()) {
            return;
        }
        for (GuestOrder order : activeOrders) {
            order.setActiveForGuest(false);
        }
        guestOrderRepository.saveAll(activeOrders);
    }

    private GuestOrderDto createAndChargeOrder(Hotel hotel, Room room, CreateGuestOrderRequest request) {
        BigDecimal subtotal = BigDecimal.ZERO;
        for (CreateGuestOrderRequest.OrderItemInput item : request.items()) {
            BigDecimal lineTotal = item.price()
                    .multiply(BigDecimal.valueOf(item.qty()))
                    .setScale(2, RoundingMode.HALF_UP);
            subtotal = subtotal.add(lineTotal);
        }

        BigDecimal tax = request.taxAmount() != null
                ? request.taxAmount().setScale(2, RoundingMode.HALF_UP)
                : BigDecimal.ZERO;
        BigDecimal finalAmount = subtotal.add(tax).setScale(2, RoundingMode.HALF_UP);

        String itemsSummary = request.items().stream()
                .map(i -> i.qty() + "x " + i.name().trim())
                .collect(Collectors.joining(", "));
        if (itemsSummary.length() > 990) {
            itemsSummary = itemsSummary.substring(0, 990) + "...";
        }

        String itemsJson;
        try {
            itemsJson = objectMapper.writeValueAsString(request.items());
        } catch (JsonProcessingException e) {
            itemsJson = "[]";
        }

        String orderRef = (request.orderRef() != null && !request.orderRef().isBlank())
                ? request.orderRef().trim()
                : "FB-" + room.getRoomNumber() + "-" + UUID.randomUUID().toString().substring(0, 6).toUpperCase();

        GuestOrder order = new GuestOrder();
        order.setHotel(hotel);
        order.setRoomNumber(room.getRoomNumber());
        order.setStayRef(room.getBookingRef());
        order.setGuestName(room.getGuestName());
        order.setGuestEmail(room.getGuestEmail());
        order.setGuestPhone(room.getGuestPhone());
        order.setOrderRef(orderRef);
        order.setItemsSummary(itemsSummary);
        order.setItemsJson(itemsJson);
        order.setSubtotalAmount(subtotal);
        order.setTaxAmount(tax);
        order.setFinalAmount(finalAmount);
        order.setStatus("Order Placed");
        String cleanNotes = request.notes() != null ? request.notes().trim() : null;
        if (cleanNotes != null && cleanNotes.length() > 1000) {
            cleanNotes = cleanNotes.substring(0, 1000);
        }
        order.setNotes(cleanNotes);
        String cleanReqAt = request.requestedServiceAt() != null ? request.requestedServiceAt().trim() : null;
        if (cleanReqAt != null && cleanReqAt.length() > 80) {
            cleanReqAt = cleanReqAt.substring(0, 80);
        }
        order.setRequestedServiceAt(cleanReqAt);
        order.setActiveForGuest(true);
        order.setAddedToFolio(true);

        // Add finalAmount to the guest's Room folio balance
        BigDecimal currentBalance = parseFolioBalance(room.getFolioBalance());
        BigDecimal nextBalance = currentBalance.add(finalAmount).setScale(2, RoundingMode.HALF_UP);
        String formattedFolioBalance = formatInr(nextBalance);
        room.setFolioBalance(formattedFolioBalance);
        roomRepository.save(room);

        GuestOrder savedOrder = guestOrderRepository.save(order);
        if (realtimeService != null) {
            realtimeService.publishHotelEventAfterCommit(hotel.getId(), "ORDER_UPDATED", savedOrder.getId());
            realtimeService.publishHotelEventAfterCommit(hotel.getId(), "ROOM_UPDATED", null);
        }
        return GuestOrderDto.fromEntity(savedOrder, formattedFolioBalance);
    }

    private Hotel resolveHotel(String slug) {
        String normalizedSlug = slug != null ? slug.trim().toLowerCase(Locale.ROOT) : "";
        return hotelRepository.findBySlug(normalizedSlug)
                .orElseThrow(() -> new ResourceNotFoundException("Hotel not found for slug: " + slug));
    }

    private static BigDecimal parseFolioBalance(String raw) {
        if (raw == null || raw.isBlank()) {
            return BigDecimal.ZERO;
        }
        String cleaned = raw.replaceAll("[^0-9.]", "");
        if (cleaned.isBlank()) {
            return BigDecimal.ZERO;
        }
        try {
            return new BigDecimal(cleaned).setScale(2, RoundingMode.HALF_UP);
        } catch (NumberFormatException ex) {
            return BigDecimal.ZERO;
        }
    }

    private static String formatInr(BigDecimal amount) {
        NumberFormat fmt = NumberFormat.getNumberInstance(new Locale("en", "IN"));
        fmt.setMinimumFractionDigits(2);
        fmt.setMaximumFractionDigits(2);
        return "₹" + fmt.format(amount);
    }
}
