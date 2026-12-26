package com.hotel.backend.dto;

/**
 * Persists a Rooms-section status change (Ready / Cleaning / Awaiting Inspection / Out of Order).
 * floor / typeTag / typeFull are optional: used only to create the room row if the room exists
 * on screen (seeded demo rooms) but was never saved in the database.
 */
public class UpdateRoomStatusRequest {
    private String readiness;
    private String maintenanceReadiness;
    private String cleaningCategory;
    private String cleanerAssigned;
    private Boolean dnd;
    private String dndDuration;
    private String dndInstructions;
    private Integer floor;
    private String typeTag;
    private String typeFull;

    public UpdateRoomStatusRequest() {}

    public String getReadiness() { return readiness; }
    public void setReadiness(String readiness) { this.readiness = readiness; }

    public String getMaintenanceReadiness() { return maintenanceReadiness; }
    public void setMaintenanceReadiness(String maintenanceReadiness) { this.maintenanceReadiness = maintenanceReadiness; }

    public String getCleaningCategory() { return cleaningCategory; }
    public void setCleaningCategory(String cleaningCategory) { this.cleaningCategory = cleaningCategory; }

    public String getCleanerAssigned() { return cleanerAssigned; }
    public void setCleanerAssigned(String cleanerAssigned) { this.cleanerAssigned = cleanerAssigned; }

    public Boolean getDnd() { return dnd; }
    public void setDnd(Boolean dnd) { this.dnd = dnd; }

    public String getDndDuration() { return dndDuration; }
    public void setDndDuration(String dndDuration) { this.dndDuration = dndDuration; }

    public String getDndInstructions() { return dndInstructions; }
    public void setDndInstructions(String dndInstructions) { this.dndInstructions = dndInstructions; }

    public Integer getFloor() { return floor; }
    public void setFloor(Integer floor) { this.floor = floor; }

    public String getTypeTag() { return typeTag; }
    public void setTypeTag(String typeTag) { this.typeTag = typeTag; }

    public String getTypeFull() { return typeFull; }
    public void setTypeFull(String typeFull) { this.typeFull = typeFull; }
}
