package com.hotel.backend.dto;

/**
 * Persists a Rooms-section status change (Ready / Cleaning / Awaiting Inspection / Out of Order).
 * floor / typeTag / typeFull are optional: used only to create the room row if the room exists
 * on screen (seeded demo rooms) but was never saved in the database.
 */
public class UpdateRoomStatusRequest {
    private String readiness;
    private String cleanerAssigned;
    private Integer floor;
    private String typeTag;
    private String typeFull;

    public UpdateRoomStatusRequest() {}

    public String getReadiness() { return readiness; }
    public void setReadiness(String readiness) { this.readiness = readiness; }

    public String getCleanerAssigned() { return cleanerAssigned; }
    public void setCleanerAssigned(String cleanerAssigned) { this.cleanerAssigned = cleanerAssigned; }

    public Integer getFloor() { return floor; }
    public void setFloor(Integer floor) { this.floor = floor; }

    public String getTypeTag() { return typeTag; }
    public void setTypeTag(String typeTag) { this.typeTag = typeTag; }

    public String getTypeFull() { return typeFull; }
    public void setTypeFull(String typeFull) { this.typeFull = typeFull; }
}
