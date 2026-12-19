package com.hotel.backend.dto;

import java.util.ArrayList;
import java.util.List;

public class SpaCatalogResponse {

    private Long hotelId;
    private String hotelSlug;
    private String hotelName;
    private long catalogVersion;
    private String roomNumber;
    private String roomType;
    private List<String> availableRoomTypes = new ArrayList<>();
    private List<String> categories = new ArrayList<>();
    private List<SpaServiceDto> services = new ArrayList<>();

    public SpaCatalogResponse() {}

    public Long getHotelId() { return hotelId; }
    public void setHotelId(Long hotelId) { this.hotelId = hotelId; }

    public String getHotelSlug() { return hotelSlug; }
    public void setHotelSlug(String hotelSlug) { this.hotelSlug = hotelSlug; }

    public String getHotelName() { return hotelName; }
    public void setHotelName(String hotelName) { this.hotelName = hotelName; }

    public long getCatalogVersion() { return catalogVersion; }
    public void setCatalogVersion(long catalogVersion) { this.catalogVersion = catalogVersion; }

    public String getRoomNumber() { return roomNumber; }
    public void setRoomNumber(String roomNumber) { this.roomNumber = roomNumber; }

    public String getRoomType() { return roomType; }
    public void setRoomType(String roomType) { this.roomType = roomType; }

    public List<String> getAvailableRoomTypes() { return availableRoomTypes; }
    public void setAvailableRoomTypes(List<String> availableRoomTypes) {
        this.availableRoomTypes = availableRoomTypes != null ? availableRoomTypes : new ArrayList<>();
    }

    public List<String> getCategories() { return categories; }
    public void setCategories(List<String> categories) {
        this.categories = categories != null ? categories : new ArrayList<>();
    }

    public List<SpaServiceDto> getServices() { return services; }
    public void setServices(List<SpaServiceDto> services) {
        this.services = services != null ? services : new ArrayList<>();
    }
}
