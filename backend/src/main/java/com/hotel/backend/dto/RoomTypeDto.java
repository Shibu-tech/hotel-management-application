package com.hotel.backend.dto;

import com.hotel.backend.model.Room;
import com.hotel.backend.model.RoomType;

import java.math.BigDecimal;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.stream.Collectors;

public class RoomTypeDto {
    private String tag;
    private String name;
    private BigDecimal price;
    private Integer maxGuests;
    private int roomCount;

    public RoomTypeDto() {}

    public RoomTypeDto(String tag, String name, BigDecimal price, int roomCount) {
        this(tag, name, price, null, roomCount);
    }

    public RoomTypeDto(String tag, String name, BigDecimal price, Integer maxGuests, int roomCount) {
        this.tag = tag;
        this.name = name;
        this.price = price;
        this.maxGuests = maxGuests;
        this.roomCount = roomCount;
    }

    public static RoomTypeDto fromEntity(RoomType type, int roomCount) {
        return new RoomTypeDto(type.getTag(), type.getName(), type.getPrice(), type.getMaxGuests(), roomCount);
    }

    /** Maps types to DTOs, counting how many of the given rooms use each type tag. */
    public static List<RoomTypeDto> fromEntities(List<RoomType> types, List<Room> rooms) {
        Map<String, Integer> counts = new HashMap<>();
        for (Room r : rooms) {
            if (r.getTypeTag() != null) {
                counts.merge(r.getTypeTag().trim().toUpperCase(Locale.ROOT), 1, Integer::sum);
            }
        }
        return types.stream()
                .map(t -> fromEntity(t, counts.getOrDefault(t.getTag().toUpperCase(Locale.ROOT), 0)))
                .collect(Collectors.toList());
    }

    public String getTag() { return tag; }
    public void setTag(String tag) { this.tag = tag; }

    public String getName() { return name; }
    public void setName(String name) { this.name = name; }

    public BigDecimal getPrice() { return price; }
    public void setPrice(BigDecimal price) { this.price = price; }

    public Integer getMaxGuests() { return maxGuests; }
    public void setMaxGuests(Integer maxGuests) { this.maxGuests = maxGuests; }

    public int getRoomCount() { return roomCount; }
    public void setRoomCount(int roomCount) { this.roomCount = roomCount; }
}
