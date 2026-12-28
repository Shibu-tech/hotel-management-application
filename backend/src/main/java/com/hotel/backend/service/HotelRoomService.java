package com.hotel.backend.service;

import com.hotel.backend.dto.*;
import com.hotel.backend.model.Floor;
import com.hotel.backend.model.Hotel;
import com.hotel.backend.model.MaintenanceIssue;
import com.hotel.backend.model.Room;
import com.hotel.backend.model.RoomType;
import com.hotel.backend.model.ServiceKey;
import com.hotel.backend.repository.FloorRepository;
import com.hotel.backend.repository.HotelRepository;
import com.hotel.backend.repository.MaintenanceIssueRepository;
import com.hotel.backend.repository.RoomRepository;
import com.hotel.backend.repository.RoomTypeRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.util.*;
import java.util.stream.Collectors;

@Service
public class HotelRoomService {

    private static final Set<String> ALLOWED_READINESS =
            Set.of("ready", "cleaning", "dirty", "inspection_pending", "inspection_failed", "out_of_order");

    private final HotelRepository hotelRepository;
    private final RoomRepository roomRepository;
    private final FloorRepository floorRepository;
    private final RoomTypeRepository roomTypeRepository;
    private final RoomDndService roomDndService;
    private final FrontDeskRealtimeService realtimeService;
    private final ServiceVisibilityService serviceVisibilityService;
    private MaintenanceIssueRepository maintenanceIssueRepository;

    public HotelRoomService(
            HotelRepository hotelRepository,
            RoomRepository roomRepository,
            FloorRepository floorRepository,
            RoomTypeRepository roomTypeRepository,
            RoomDndService roomDndService,
            FrontDeskRealtimeService realtimeService,
            ServiceVisibilityService serviceVisibilityService) {
        this.hotelRepository = hotelRepository;
        this.roomRepository = roomRepository;
        this.floorRepository = floorRepository;
        this.roomTypeRepository = roomTypeRepository;
        this.roomDndService = roomDndService;
        this.realtimeService = realtimeService;
        this.serviceVisibilityService = serviceVisibilityService;
    }

    @Autowired(required = false)
    public void setMaintenanceIssueRepository(MaintenanceIssueRepository maintenanceIssueRepository) {
        this.maintenanceIssueRepository = maintenanceIssueRepository;
    }

    @Transactional(readOnly = true)
    public HotelInventoryResponse getInventory(String slug) {
        Hotel hotel = hotelRepository.findBySlug(slug)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Hotel not found with slug: " + slug));

        List<Room> rooms = roomRepository.findByHotelOrderByFloorAscRoomNumberAsc(hotel);
        List<Floor> floors = floorRepository.findByHotelOrderByFloorNumberAsc(hotel);

        List<RoomDto> roomDtos = rooms.stream().map(RoomDto::fromEntity).collect(Collectors.toList());
        List<RoomTypeDto> roomTypeDtos = RoomTypeDto.fromEntities(
                roomTypeRepository.findByHotelOrderByNameAsc(hotel), rooms);

        Map<Integer, FloorDto> floorInfoMap = new LinkedHashMap<>();
        Set<Integer> uniqueFloors = new TreeSet<>();

        for (Floor f : floors) {
            floorInfoMap.put(f.getFloorNumber(), FloorDto.fromEntity(f));
            uniqueFloors.add(f.getFloorNumber());
        }

        // Also ensure floors from rooms are present
        for (Room r : rooms) {
            uniqueFloors.add(r.getFloor());
            if (!floorInfoMap.containsKey(r.getFloor())) {
                floorInfoMap.put(r.getFloor(), new FloorDto(r.getFloor(), "FLOOR " + r.getFloor(), "Wing " + r.getFloor()));
            }
        }

        return new HotelInventoryResponse(
                hotel.getSlug(),
                hotel.getName(),
                roomDtos,
                new ArrayList<>(uniqueFloors),
                floorInfoMap,
                roomTypeDtos
        );
    }

    @Transactional
    public RoomDto addRoom(String slug, CreateRoomRequest req) {
        Hotel hotel = hotelRepository.findBySlug(slug)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Hotel not found with slug: " + slug));

        String roomNo = req.getRoomNumber() != null ? req.getRoomNumber().trim() : "";
        if (roomNo.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Room number is required");
        }
        if (req.getFloor() == null || req.getFloor() <= 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Valid positive floor number is required");
        }

        if (roomRepository.existsByHotelAndRoomNumber(hotel, roomNo)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Room " + roomNo + " already exists in hotel " + slug);
        }

        // Room type must be one of the hotel's defined room types (each has a fixed price).
        String requestedTag = req.getTypeTag() != null ? req.getTypeTag().trim() : "";
        String typeTag;
        String typeFull;
        if (!requestedTag.isEmpty()) {
            RoomType roomType = roomTypeRepository.findByHotelAndTagIgnoreCase(hotel, requestedTag)
                    .orElseThrow(() -> new IllegalArgumentException(
                            "Room type '" + requestedTag + "' does not exist. Add it under Room Types first."));
            typeTag = roomType.getTag();
            typeFull = roomType.getName();
        } else {
            typeTag = "DLX";
            typeFull = req.getTypeFull() != null && !req.getTypeFull().isBlank() ? req.getTypeFull().trim() : "Deluxe Room";
        }

        // Ensure floor exists
        if (!floorRepository.existsByHotelAndFloorNumber(hotel, req.getFloor())) {
            Floor newFloor = Floor.builder()
                    .hotel(hotel)
                    .floorNumber(req.getFloor())
                    .name("FLOOR " + req.getFloor())
                    .wing("Floor " + req.getFloor() + " Wing")
                    .build();
            floorRepository.save(newFloor);
        }

        boolean occupied = Boolean.TRUE.equals(req.getOccupied());
        String readiness = "ready";
        String badgeStatus = occupied ? "OCCUPIED" : "READY";

        String pin = req.getPin();
        if (pin == null || pin.isEmpty()) {
            try {
                int n = Integer.parseInt(roomNo.replaceAll("\\D+", ""));
                int code = ((n * 137 + 49) % 9000) + 1000;
                pin = code + "#";
            } catch (Exception e) {
                pin = "1001#";
            }
        }

        Room room = Room.builder()
                .hotel(hotel)
                .roomNumber(roomNo)
                .floor(req.getFloor())
                .typeTag(typeTag)
                .typeFull(typeFull)
                .readiness(readiness)
                .occupied(occupied)
                .dnd(false)
                .badgeStatus(badgeStatus)
                .guestName(req.getGuestName())
                .guestPhone(req.getGuestPhone())
                .guestEmail(req.getGuestEmail())
                .pin(pin)
                .vip(false)
                .build();

        Room saved = roomRepository.save(room);
        realtimeService.publishHotelEventAfterCommit(hotel.getId(), "ROOM_UPDATED", null);
        return RoomDto.fromEntity(saved);
    }

    @Transactional
    public void deleteRoom(String slug, String roomNo) {
        Hotel hotel = hotelRepository.findBySlug(slug)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Hotel not found with slug: " + slug));

        roomRepository.deleteByHotelAndRoomNumber(hotel, roomNo);
        realtimeService.publishHotelEventAfterCommit(hotel.getId(), "ROOM_UPDATED", null);
    }

    private static String badgeForReadiness(String readiness) {
        return switch (readiness) {
            case "ready" -> "READY";
            case "cleaning", "dirty" -> "CLEANING";
            case "inspection_pending", "inspection_failed" -> "REQUIRED INSPECTION";
            case "out_of_order" -> "OUT_OF_ORDER";
            default -> "READY";
        };
    }

    private static int inferFloorNumber(String roomNo) {
        String digits = roomNo.replaceAll("\\D", "");
        try {
            if (digits.length() >= 3) {
                int f = Integer.parseInt(digits.substring(0, digits.length() - 2));
                if (f > 0) return f;
            }
            if (!digits.isEmpty()) {
                int first = Integer.parseInt(digits.substring(0, 1));
                if (first > 0) return first;
            }
        } catch (NumberFormatException ignored) {
            // fall through
        }
        return 1;
    }

    private static String generatePin(String roomNo) {
        try {
            int n = Integer.parseInt(roomNo.replaceAll("\\D+", ""));
            return (((n * 137 + 49) % 9000) + 1000) + "#";
        } catch (Exception e) {
            return "1001#";
        }
    }

    /** Creates the room row for a room that is shown on screen but was never saved (seeded demo rooms). */
    private Room provisionRoom(Hotel hotel, String roomNo, UpdateRoomStatusRequest req) {
        if (roomNo.isEmpty()) {
            throw new IllegalArgumentException("Room number is required.");
        }
        int floorNo = (req.getFloor() != null && req.getFloor() > 0) ? req.getFloor() : inferFloorNumber(roomNo);
        if (!floorRepository.existsByHotelAndFloorNumber(hotel, floorNo)) {
            floorRepository.save(Floor.builder()
                    .hotel(hotel)
                    .floorNumber(floorNo)
                    .name("FLOOR " + floorNo)
                    .wing("Floor " + floorNo + " Wing")
                    .build());
        }

        String tag = req.getTypeTag() != null && !req.getTypeTag().isBlank() ? req.getTypeTag().trim() : "DLX";
        String full = req.getTypeFull() != null && !req.getTypeFull().isBlank() ? req.getTypeFull().trim() : "Deluxe Room";
        RoomType known = roomTypeRepository.findByHotelAndTagIgnoreCase(hotel, tag).orElse(null);
        if (known != null) {
            tag = known.getTag();
            full = known.getName();
        }

        return Room.builder()
                .hotel(hotel)
                .roomNumber(roomNo)
                .floor(floorNo)
                .typeTag(tag)
                .typeFull(full)
                .readiness("ready")
                .occupied(false)
                .dnd(false)
                .badgeStatus("READY")
                .pin(generatePin(roomNo))
                .vip(false)
                .build();
    }

    /**
     * Saves a room status chosen in the Rooms section. Only the cleanliness / availability status is stored here;
     * occupancy always comes from Stays (Add stay / Check-in / Check-out), never from this endpoint.
     */
    @Transactional
    public RoomDto updateRoomStatus(String slug, String roomNo, UpdateRoomStatusRequest req) {
        Hotel hotel = hotelRepository.findBySlug(slug.trim().toLowerCase())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Hotel not found with slug: " + slug));

        String cleanRoomNo = roomNo != null ? roomNo.trim() : "";
        Room room = roomRepository.findByHotelAndRoomNumber(hotel, cleanRoomNo)
                .orElseGet(() -> provisionRoom(hotel, cleanRoomNo, req));

        String currentReadiness = room.getReadiness() != null ? room.getReadiness().trim().toLowerCase(Locale.ROOT) : "ready";
        String rawReadiness = req.getReadiness() != null ? req.getReadiness().trim().toLowerCase(Locale.ROOT) : "";
        String readiness = rawReadiness.isEmpty() ? currentReadiness : rawReadiness;
        if (!ALLOWED_READINESS.contains(readiness)) {
            throw new IllegalArgumentException(
                    "Invalid room status '" + req.getReadiness() + "'. Allowed: ready, cleaning, dirty, inspection_pending, inspection_failed, out_of_order.");
        }

        if (!room.isOccupied()) {
            if (Boolean.TRUE.equals(req.getDnd())) {
                throw new IllegalStateException("DND can only be activated for an occupied room.");
            }
            if (!rawReadiness.isEmpty() && !rawReadiness.equals(currentReadiness)) {
                if ("ready".equals(currentReadiness) && !Set.of("inspection_pending", "dirty", "cleaning", "out_of_order").contains(readiness)) {
                    throw new IllegalStateException("A Ready & Vacant room can move to inspection, cleaning, or maintenance.");
                }
                if ("out_of_order".equals(currentReadiness)
                        && !Set.of("ready", "dirty", "cleaning", "inspection_pending", "out_of_order").contains(readiness)) {
                    throw new IllegalStateException("An Out of Order room can only transition to Ready, Dirty / Cleaning, or Awaiting Inspection.");
                }
            }
        }

        boolean dndChanged = false;
        if (req.getDnd() != null) {
            boolean nextDnd = req.getDnd();
            if (nextDnd) {
                serviceVisibilityService.assertServiceEnabled(hotel.getId(), ServiceKey.DND);
            }
            if (nextDnd != room.isDnd()) {
                dndChanged = true;
            }
            room.setDnd(nextDnd);
            room.setDndUntil(null);
            if (nextDnd) {
                if (req.getDndDuration() != null && !req.getDndDuration().isBlank()) {
                    room.setDndDuration(req.getDndDuration().trim());
                } else if (room.getDndDuration() == null || room.getDndDuration().isBlank()) {
                    room.setDndDuration("Set by Front Desk");
                }
                if (req.getDndInstructions() != null) {
                    room.setDndInstructions(req.getDndInstructions().isBlank() ? null : req.getDndInstructions().trim());
                }
            } else {
                room.setDndDuration("Cleared by Front Desk");
            }
        }

        // Independent operational flags: updating one flag never overwrites unrelated active flags.
        if (req.getMaintenanceReadiness() != null) {
            String nextMaint = req.getMaintenanceReadiness().trim().toLowerCase(Locale.ROOT);
            if (Set.of("ready", "need_to_repair", "repairing").contains(nextMaint)) {
                room.setMaintenanceReadiness(nextMaint);
            }
        }

        if (req.getCleaningCategory() != null) {
            String nextCat = req.getCleaningCategory().trim().toLowerCase(Locale.ROOT);
            if (nextCat.isEmpty()) {
                room.setCleaningCategory(null);
            } else if (Set.of("guest_request", "checkout", "cycle").contains(nextCat)) {
                room.setCleaningCategory(nextCat);
            }
        }

        if (!rawReadiness.isEmpty()) {
            room.setReadiness(readiness);
            if ("out_of_order".equals(readiness) && req.getMaintenanceReadiness() == null) {
                room.setMaintenanceReadiness("need_to_repair");
            }
            // Only clear cleaningCategory automatically when explicitly marking the room Ready
            // and the caller did not specify a cleaningCategory override.
            if ("ready".equals(readiness) && req.getCleaningCategory() == null) {
                room.setCleanerAssigned(null);
                room.setCleaningCategory(null);
            }
        }

        boolean expectedArrival = "EXPECTED".equalsIgnoreCase(room.getBadgeStatus()) && !room.isOccupied();
        if (room.isOccupied()) {
            room.setBadgeStatus("OCCUPIED");
        } else if (room.isDnd()) {
            room.setBadgeStatus("DND");
        } else if ("cleaning".equals(readiness) || "dirty".equals(readiness)) {
            room.setBadgeStatus("CLEANING");
        } else if (!expectedArrival) {
            room.setBadgeStatus(badgeForReadiness(readiness));
        }

        if (!room.isOccupied() && "guest_request".equalsIgnoreCase(room.getCleaningCategory())) {
            room.setCleaningCategory(null);
        }

        if (req.getCleanerAssigned() != null && !req.getCleanerAssigned().isBlank()) {
            String cleaner = req.getCleanerAssigned().trim();
            room.setCleanerAssigned(cleaner.length() > 120 ? cleaner.substring(0, 120) : cleaner);
        }

        // Stage 4: Passing inspection completes any awaiting-inspection maintenance issues on this room
        if ("ready".equals(readiness)
                && ("inspection_pending".equals(currentReadiness) || "inspection_failed".equals(currentReadiness))
                && maintenanceIssueRepository != null) {
            List<MaintenanceIssue> awaitingIssues = maintenanceIssueRepository
                    .findByHotelIdAndRoomNumberOrderByCreatedAtDesc(hotel.getId(), room.getRoomNumber())
                    .stream()
                    .filter(i -> i.getStatus() != null && "Awaiting inspection".equalsIgnoreCase(i.getStatus().trim()))
                    .toList();
            if (!awaitingIssues.isEmpty()) {
                for (MaintenanceIssue issue : awaitingIssues) {
                    issue.setStatus("Completed");
                }
                maintenanceIssueRepository.saveAll(awaitingIssues);
                realtimeService.publishHotelEventAfterCommit(hotel.getId(), "MAINTENANCE_UPDATED", null);
            }
            if (!"need_to_repair".equalsIgnoreCase(room.getMaintenanceReadiness())
                    && !"repairing".equalsIgnoreCase(room.getMaintenanceReadiness())) {
                room.setMaintenanceReadiness("ready");
            }
            // If an active guest cleaning request still exists, keep Cleaning active instead of wiping it.
            if (room.isOccupied() && "guest_request".equalsIgnoreCase(room.getCleaningCategory())) {
                room.setReadiness("cleaning");
            }
        }

        Room saved = roomRepository.save(room);
        if (dndChanged) {
            roomDndService.recordStaffDndChange(
                    hotel,
                    saved,
                    saved.isDnd(),
                    saved.getDndDuration(),
                    saved.getDndInstructions(),
                    "Front Desk"
            );
        }
        realtimeService.publishHotelEventAfterCommit(hotel.getId(), dndChanged ? "DND_UPDATED" : "ROOM_UPDATED", null);
        return RoomDto.fromEntity(saved);
    }

    @Transactional
    public FloorDto addFloor(String slug, CreateFloorRequest req) {
        Hotel hotel = hotelRepository.findBySlug(slug)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Hotel not found with slug: " + slug));

        if (req.getFloor() == null || req.getFloor() <= 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Valid positive floor number is required");
        }

        if (floorRepository.existsByHotelAndFloorNumber(hotel, req.getFloor())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Floor " + req.getFloor() + " already exists in hotel " + slug);
        }

        String name = req.getName() != null && !req.getName().trim().isEmpty() ? req.getName().trim() : "FLOOR " + req.getFloor();

        Floor floor = Floor.builder()
                .hotel(hotel)
                .floorNumber(req.getFloor())
                .name(name)
                .wing(null)
                .build();

        Floor saved = floorRepository.save(floor);
        return FloorDto.fromEntity(saved);
    }

    @Transactional
    public void deleteFloor(String slug, Integer floorNumber) {
        Hotel hotel = hotelRepository.findBySlug(slug)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Hotel not found with slug: " + slug));

        // Delete all rooms on this floor
        roomRepository.deleteByHotelAndFloor(hotel, floorNumber);
        // Delete the floor itself
        floorRepository.deleteByHotelAndFloorNumber(hotel, floorNumber);
    }
}
