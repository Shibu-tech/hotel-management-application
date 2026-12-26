package com.hotel.backend.service;

import com.hotel.backend.dto.GuestSessionResponse;
import com.hotel.backend.exception.ResourceNotFoundException;
import com.hotel.backend.model.Role;
import com.hotel.backend.model.Room;
import com.hotel.backend.repository.RoomRepository;
import com.hotel.backend.security.AuthenticatedUserPrincipal;
import jakarta.validation.constraints.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.*;
import java.util.*;

@Service
public class RoomServiceCatalog {
    public enum Kind { SERVICE, CLEANING }
    public record Category(String code, String name, Kind kind) {}
    public record CategoryInput(@NotBlank @Size(max = 80) String name, @NotNull Kind kind) {}
    public enum Mode { FREE, QUOTA, PAID }
    public enum Cycle { STAY, DAY }

    public record Settings(@NotBlank @Size(max = 16) String category, @NotBlank @Size(max = 120) String name,
                           @NotBlank @Size(max = 2000) String description,
                           @NotNull @Size(max = 4) List<@NotBlank @Size(max = 480000) String> photos,
                           @NotNull Mode mode, @Min(0) @Max(100000000) int priceMinor,
                           @Min(0) @Max(1000) int freeUses, @NotNull Cycle cycle, Boolean active, Boolean quantifiable) {}
    public record Item(UUID id, Settings settings) {}
    public record Offer(Item item, int freeRemaining, int nextPriceMinor, Category category, Instant checkoutAt, LocalDate checkInDate) {}
    public record FolioLine(UUID id, String title, int amountMinor, Instant date) {}
    private record Usage(UUID serviceId, int total, int today) {}

    private static final ZoneId BUSINESS_ZONE = ZoneId.of("Asia/Kolkata");
    private static final RowMapper<Item> ITEM = (row, index) -> new Item(row.getObject("id", UUID.class),
            new Settings(row.getString("category"), row.getString("name"),
                    row.getString("description"), row.getString("photos").lines().toList(),
                    Mode.valueOf(row.getString("mode")), row.getInt("price_minor"), row.getInt("free_uses"),
                    Cycle.valueOf(row.getString("cycle")), row.getBoolean("active"), row.getBoolean("quantifiable")));

    private final JdbcClient db;
    private final GuestAuthService guests;
    private final RoomRepository rooms;
    private FrontDeskRealtimeService realtimeService;

    @Autowired(required = false)
    public void setRealtimeService(FrontDeskRealtimeService realtimeService) {
        this.realtimeService = realtimeService;
    }

    private void publishCatalogUpdate(Long hotelId) {
        if (realtimeService != null && hotelId != null) {
            realtimeService.publishHotelEventAfterCommit(hotelId, "CATALOG_ROOM_UPDATED", null);
        }
    }

    private final GuestReminderService reminders;

    public RoomServiceCatalog(JdbcClient db, GuestAuthService guests, RoomRepository rooms, GuestReminderService reminders) {
        this.reminders = reminders;
        this.db = db;
        this.guests = guests;
        this.rooms = rooms;
    }

    public List<Category> categories(String slug, AuthenticatedUserPrincipal staff) {
        return categories(editorHotel(slug, staff));
    }

    private List<Category> categories(Long hotel) {
        Map<String, Category> result = new LinkedHashMap<>();
        result.put("SERVICE", new Category("SERVICE", "Room Service", Kind.SERVICE));
        result.put("CLEANING", new Category("CLEANING", "Room Cleaning Service", Kind.CLEANING));
        db.sql("SELECT code, name, kind FROM room_service_categories WHERE hotel_id=:hotel ORDER BY name")
                .param("hotel", hotel).query((r, i) -> new Category(r.getString(1), r.getString(2), Kind.valueOf(r.getString(3))))
                .list().forEach(c -> result.put(c.code(), c));
        return List.copyOf(result.values());
    }

    private static Category category(List<Category> categories, String code) {
        return categories.stream().filter(c -> c.code().equals(code)).findFirst()
                .orElseThrow(() -> new IllegalArgumentException("Choose an existing category."));
    }

    @Transactional
    public Category saveCategory(String slug, AuthenticatedUserPrincipal staff, String code, CategoryInput input) {
        Long hotel = managerHotel(slug, staff);
        if (code != null) lockCategory(hotel, code);
        var current = categories(hotel);
        String name = input.name().strip().replaceAll("\\s+", " ");
        if (current.stream().anyMatch(c -> !c.code().equals(code) && c.name().equalsIgnoreCase(name))) {
            throw new IllegalArgumentException("A category with this name already exists.");
        }
        String key = code == null ? UUID.randomUUID().toString().substring(0, 16) : category(current, code).code();
        Kind kind = code == null ? input.kind() : category(current, code).kind();
        try {
            int updated = db.sql("UPDATE room_service_categories SET name=:name, normalized_name=:norm WHERE hotel_id=:hotel AND code=:code")
                    .param("name", name).param("norm", name.toLowerCase(Locale.ROOT)).param("hotel", hotel).param("code", key).update();
            if (updated == 0) db.sql("INSERT INTO room_service_categories (hotel_id,code,name,normalized_name,kind) VALUES (:hotel,:code,:name,:norm,:kind)")
                    .param("hotel", hotel).param("code", key).param("name", name).param("norm", name.toLowerCase(Locale.ROOT))
                    .param("kind", kind.name()).update();
        } catch (org.springframework.dao.DuplicateKeyException duplicate) {
            throw new IllegalArgumentException("A category with this name already exists.");
        }
        publishCatalogUpdate(hotel);
        return new Category(key, name, kind);
    }

    @Transactional
    public void removeCategory(String slug, AuthenticatedUserPrincipal staff, String code) {
        Long hotel = managerHotel(slug, staff);
        if (code.equals("SERVICE") || code.equals("CLEANING")) {
            throw new IllegalArgumentException("Default categories cannot be removed.");
        }
        lockCategory(hotel, code);
        boolean used = db.sql("SELECT COUNT(*) FROM room_service_catalog WHERE hotel_id=:hotel AND category=:code AND archived=FALSE")
                .param("hotel", hotel).param("code", code).query(Long.class).single() > 0;
        if (used) throw new IllegalArgumentException("Move or archive the services in this category first.");
        requireChanged(db.sql("DELETE FROM room_service_categories WHERE hotel_id=:hotel AND code=:code")
                .param("hotel", hotel).param("code", code).update());
        publishCatalogUpdate(hotel);
    }

    private void lockCategory(Long hotel, String code) {
        if (code.equals("SERVICE") || code.equals("CLEANING")) return;
        db.sql("SELECT code FROM room_service_categories WHERE hotel_id=:hotel AND code=:code FOR UPDATE")
                .param("hotel", hotel).param("code", code).query(String.class).optional()
                .orElseThrow(() -> new IllegalArgumentException("Choose an existing category."));
    }

    private static Long editorHotel(String slug, AuthenticatedUserPrincipal staff) {
        if (staff != null && staff.isActive() && !staff.isMustChangePassword() && staff.getHotelId() != null
                && slug.equalsIgnoreCase(staff.getHotelSlug()) && staff.getRole() == Role.SUPERVISOR
                && "Housekeeping".equalsIgnoreCase(staff.getDepartmentName())) return staff.getHotelId();
        return managerHotel(slug, staff);
    }

    public List<Item> manage(String slug, AuthenticatedUserPrincipal staff) {
        return items(editorHotel(slug, staff), false);
    }

    @Transactional
    public UUID save(String slug, AuthenticatedUserPrincipal staff, UUID id, Settings settings) {
        Long hotel = id == null ? editorHotel(slug, staff) : managerHotel(slug, staff);
        lockCategory(hotel, settings.category());
        if (settings.mode() != Mode.FREE && settings.priceMinor() == 0
                || settings.mode() == Mode.QUOTA && settings.freeUses() == 0) {
            throw new IllegalArgumentException("Paid services need a positive price and quota services need a positive allowance.");
        }
        settings.photos().forEach(RoomServiceCatalog::validatePhoto);
        UUID target = id == null ? UUID.randomUUID() : id;
        String sql = id == null
                ? """
                  INSERT INTO room_service_catalog
                  (id, hotel_id, category, name, description, photos, mode, price_minor, free_uses, cycle, active, quantifiable)
                  VALUES (:id, :hotel, :category, :name, :description, :photos, :mode, :price, :uses, :cycle, :active, COALESCE(:quantifiable, FALSE))
                  """
                : """
                  UPDATE room_service_catalog SET category=:category, name=:name, description=:description,
                      photos=:photos, mode=:mode, price_minor=:price, free_uses=:uses, cycle=:cycle, active=:active, quantifiable=COALESCE(:quantifiable, quantifiable)
                  WHERE id=:id AND hotel_id=:hotel AND archived=FALSE
                  """;
        requireChanged(db.sql(sql).param("id", target).param("hotel", hotel)
                .param("category", settings.category()).param("name", settings.name().strip())
                .param("description", settings.description().strip())
                .param("photos", String.join("\n", settings.photos())).param("mode", settings.mode().name())
                .param("price", settings.mode() == Mode.FREE ? 0 : settings.priceMinor())
                .param("uses", settings.mode() == Mode.QUOTA ? settings.freeUses() : 0)
                .param("quantifiable", settings.quantifiable(), java.sql.Types.BOOLEAN)
                .param("cycle", settings.cycle().name()).param("active", id == null || !Boolean.FALSE.equals(settings.active())).update());
        publishCatalogUpdate(hotel);
        return target;
    }

    public void remove(String slug, AuthenticatedUserPrincipal staff, UUID id) {
        Long hotel = managerHotel(slug, staff);
        requireChanged(db.sql("UPDATE room_service_catalog SET archived=TRUE, active=FALSE WHERE id=:id AND hotel_id=:hotel AND archived=FALSE")
                .param("id", id).param("hotel", hotel).update());
        publishCatalogUpdate(hotel);
    }

    @Transactional(readOnly = true)
    public List<Offer> guestOffers(String token) {
        GuestSessionResponse guest = guests.verifyGuestSession(token);
        Room room = room(guest);
        var usage = usage(guest.getHotelId(), room.getRoomServiceStayId(), businessDay(Instant.now()));
        var categories = categories(guest.getHotelId());
        Instant checkout = reminders.parseCheckoutAt(room);
        LocalDate checkIn = StayDurationHelper.parseFlexibleDate(room.getCheckInDate());
        return items(guest.getHotelId(), true).stream()
                .map(item -> offer(item, usage.get(item.id()), categories, checkout, checkIn)).toList();
    }

    @Transactional(readOnly = true)
    public List<FolioLine> folio(String token) {
        GuestSessionResponse guest = guests.verifyGuestSession(token);
        return folioLines(guest.getHotelId(), room(guest).getRoomServiceStayId());
    }

    @Transactional(readOnly = true)
    public List<FolioLine> staffFolio(String slug, String roomNumber, AuthenticatedUserPrincipal staff) {
        if (staff == null || !staff.isActive() || staff.isMustChangePassword() || staff.getHotelId() == null
                || !slug.equalsIgnoreCase(staff.getHotelSlug())
                || (staff.getRole() != Role.FRONT_DESK && staff.getRole() != Role.GENERAL_MANAGER)) {
            throw new AccessDeniedException("Only Front Desk and the GM can view room charges.");
        }
        return rooms.findByHotelIdAndRoomNumber(staff.getHotelId(), roomNumber)
                .filter(Room::isOccupied)
                .map(room -> folioLines(staff.getHotelId(), room.getRoomServiceStayId()))
                .orElse(List.of());
    }

    static void adjustBalance(Room room, long deltaMinor) {
        if (deltaMinor == 0) return;
        BigDecimal balance = StayDurationHelper.parseMoney(room.getFolioBalance());
        if (balance == null) balance = BigDecimal.ZERO;
        BigDecimal updated = balance.add(BigDecimal.valueOf(deltaMinor, 2)).max(BigDecimal.ZERO);
        room.setFolioBalance(StayDurationHelper.formatInr(updated));
    }

    private List<FolioLine> folioLines(Long hotel, UUID stay) {
        if (stay == null) return List.of();
        return db.sql("""
                SELECT id, title, charge_minor, created_at FROM room_service_requests
                WHERE hotel_id=:hotel AND billing_stay_id=:stay AND charge_minor>0 AND folio_posted=TRUE AND status<>'CANCELLED'
                ORDER BY created_at DESC
                """).param("hotel", hotel).param("stay", stay)
                .query((row, index) -> new FolioLine(row.getObject("id", UUID.class), row.getString("title"),
                        row.getInt("charge_minor"), row.getTimestamp("created_at").toInstant())).list();
    }

    Offer quoteForSubmission(Long hotel, UUID stay, UUID id, LocalDate day) {
        Item item = db.sql("""
                SELECT * FROM room_service_catalog WHERE id=:id AND hotel_id=:hotel AND active=TRUE AND archived=FALSE FOR UPDATE
                """).param("id", id).param("hotel", hotel).query(ITEM).optional()
                .orElseThrow(() -> new ResourceNotFoundException("This service is no longer available."));
        return offer(item, usage(hotel, stay, day).get(id), categories(hotel), null, null);
    }

    static LocalDate businessDay(Instant instant) {
        return instant.atZone(BUSINESS_ZONE).toLocalDate();
    }

    private Map<UUID, Usage> usage(Long hotel, UUID stay, LocalDate day) {
        var counts = new HashMap<UUID, Usage>();
        if (stay == null) return counts;
        db.sql("""
                SELECT catalog_service_id, COUNT(*) AS uses,
                       SUM(CASE WHEN usage_day=:day THEN 1 ELSE 0 END) AS today
                FROM room_service_requests WHERE hotel_id=:hotel AND billing_stay_id=:stay
                    AND status<>'CANCELLED' AND catalog_service_id IS NOT NULL
                GROUP BY catalog_service_id
                """).param("hotel", hotel).param("stay", stay).param("day", day)
                .query((row, index) -> new Usage(row.getObject("catalog_service_id", UUID.class),
                        row.getInt("uses"), row.getInt("today"))).list().forEach(u -> counts.put(u.serviceId(), u));
        return counts;
    }

    private static Offer offer(Item item, Usage usage, List<Category> categories, Instant checkout, LocalDate checkIn) {
        Settings settings = item.settings();
        int used = usage == null ? 0 : settings.cycle() == Cycle.DAY ? usage.today() : usage.total();
        int remaining = settings.mode() == Mode.QUOTA ? Math.max(0, settings.freeUses() - used) : 0;
        return new Offer(item, remaining, remaining > 0 ? 0 : settings.priceMinor(), category(categories, settings.category()), checkout, checkIn);
    }

    private List<Item> items(Long hotel, boolean activeOnly) {
        return db.sql("SELECT * FROM room_service_catalog WHERE hotel_id=:hotel AND archived=FALSE"
                + (activeOnly ? " AND active=TRUE" : "") + " ORDER BY category, name, id")
                .param("hotel", hotel).query(ITEM).list();
    }

    private Room room(GuestSessionResponse guest) {
        return rooms.findByHotelIdAndRoomNumber(guest.getHotelId(), guest.getRoomNumber())
                .filter(r -> r.isOccupied() && Objects.equals(r.getBookingRef(), guest.getBookingRef()))
                .orElseThrow(() -> new ResourceNotFoundException("This room stay has ended."));
    }

    private static Long managerHotel(String slug, AuthenticatedUserPrincipal staff) {
        if (staff == null || !staff.isActive() || staff.isMustChangePassword()
                || staff.getRole() != Role.GENERAL_MANAGER || staff.getHotelId() == null
                || !slug.equalsIgnoreCase(staff.getHotelSlug())) {
            throw new AccessDeniedException("Only the hotel's General Manager can manage its room services.");
        }
        return staff.getHotelId();
    }

    private static void requireChanged(int count) {
        if (count == 0) throw new ResourceNotFoundException("Room service item not found.");
    }

    static void validatePhoto(String photo) {
        int divider = photo.indexOf(',');
        String type = divider < 0 ? "" : photo.substring(0, divider);
        if (Set.of("data:image/jpeg;base64", "data:image/png;base64", "data:image/webp;base64").contains(type)) {
            byte[] bytes;
            try {
                bytes = Base64.getDecoder().decode(photo.substring(divider + 1));
            } catch (IllegalArgumentException invalid) {
                throw new IllegalArgumentException("Invalid photo encoding.");
            }
            if (bytes.length >= 12 && bytes.length <= 350000 && switch (type) {
                case "data:image/jpeg;base64" -> bytes[0] == (byte) 0xff && bytes[1] == (byte) 0xd8 && bytes[2] == (byte) 0xff;
                case "data:image/png;base64" -> bytes[0] == (byte) 0x89 && bytes[1] == 'P' && bytes[2] == 'N' && bytes[3] == 'G';
                default -> bytes[0] == 'R' && bytes[1] == 'I' && bytes[2] == 'F' && bytes[3] == 'F'
                        && bytes[8] == 'W' && bytes[9] == 'E' && bytes[10] == 'B' && bytes[11] == 'P';
            }) return;
        }
        throw new IllegalArgumentException("Upload JPEG, PNG or WebP photos up to 350 KB each.");
    }
}
