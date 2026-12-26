package com.hotel.backend.model;

import jakarta.persistence.*;

import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

@Entity
@Table(name = "room_service_requests")
public class RoomServiceRequest {
    public enum Status {
        QUEUED, ASSIGNED, IN_PROGRESS, ESCALATED, UNDER_REVIEW, AWAITING_INSPECTION, COMPLETED, CANCELLED
    }

    @Id
    private UUID id;

    @Column(nullable = false)
    private Long hotelId;

    @Column(nullable = false)
    private Long departmentId;

    @Column(nullable = false, length = 20)
    private String roomNumber;

    @Column(nullable = false, length = 60)
    private String stayRef;

    @Column(nullable = false, length = 240)
    private String title;

    @Column(nullable = false, length = 4000)
    private String description;

    @Column(nullable = false, length = 100)
    private String requestedFor;

    @Column(nullable = false)
    private int quantity = 1;

    public int getQuantity() { return quantity; }
    public void setQuantity(int quantity) { this.quantity = quantity; }

    private String serviceGuestName;
    public String getServiceGuestName() { return serviceGuestName; }
    public void setServiceGuestName(String name) { serviceGuestName = name; }

    private UUID catalogServiceId;
    private UUID billingStayId;
    private LocalDate usageDay;

    @Column(nullable = false)
    private int chargeMinor;

    @Column(nullable = false)
    private boolean folioPosted;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 24)
    private Status status;

    @Column(name = "appointment_date")
    private LocalDate appointmentDate;

    @Column(name = "slot_start_mins")
    private Integer slotStartMins;

    @Column(name = "slot_end_mins")
    private Integer slotEndMins;

    @Column(name = "female_therapists_requested")
    private Integer femaleTherapistsRequested;

    @Column(name = "male_therapists_requested")
    private Integer maleTherapistsRequested;

    private Long assigneeId;

    @Column(length = 120)
    private String assigneeName;

    @Column(nullable = false)
    private Instant createdAt;

    @Column(name = "acknowledged_at")
    private Instant acknowledgedAt;

    @Column(name = "delivered_at")
    private Instant deliveredAt;

    @Version
    private long version;

    @ElementCollection
    @CollectionTable(name = "room_service_events", joinColumns = @JoinColumn(name = "request_id"))
    @OrderColumn(name = "event_order")
    private List<Event> events = new ArrayList<>();

    protected RoomServiceRequest() {}

    public RoomServiceRequest(UUID id, Long hotelId, Long departmentId, String roomNumber, String stayRef,
                              String title, String description, String requestedFor) {
        this.id = id;
        this.hotelId = hotelId;
        this.departmentId = departmentId;
        this.roomNumber = roomNumber;
        this.stayRef = stayRef;
        this.title = title;
        this.description = description;
        this.requestedFor = requestedFor;
        this.createdAt = Instant.now();
        transition(Status.QUEUED, "Guest", null);
    }

    public void recordBilling(UUID serviceId, UUID stayId, LocalDate day, int amount) {
        catalogServiceId = serviceId;
        billingStayId = stayId;
        usageDay = day;
        chargeMinor = amount;
        folioPosted = amount > 0;
    }

    public void recordDeferredBilling(UUID stayId, LocalDate day, int amount) {
        catalogServiceId = null;
        billingStayId = stayId;
        usageDay = day;
        chargeMinor = Math.max(0, amount);
        folioPosted = false;
    }

    public void recordSpaSchedule(
            LocalDate appointmentDate,
            Integer slotStartMins,
            Integer slotEndMins,
            Integer femaleTherapistsRequested,
            Integer maleTherapistsRequested) {
        this.appointmentDate = appointmentDate;
        this.slotStartMins = slotStartMins;
        this.slotEndMins = slotEndMins;
        this.femaleTherapistsRequested = femaleTherapistsRequested;
        this.maleTherapistsRequested = maleTherapistsRequested;
    }

    public boolean isFolioPosted() { return folioPosted; }

    public void markFolioPosted() { folioPosted = true; }

    public UUID getCatalogServiceId() { return catalogServiceId; }

    public int getChargeMinor() { return chargeMinor; }

    public void assign(Long userId, String name) {
        assign(userId, name, name, null);
    }

    public void assign(Long userId, String assigneeDisplayName, String actorName, String note) {
        assigneeId = userId;
        assigneeName = assigneeDisplayName;
        transition(Status.ASSIGNED, actorName, note);
    }

    public void requeue(String supervisor, String note) {
        assigneeId = null;
        assigneeName = null;
        transition(Status.QUEUED, supervisor, note);
    }

    public void markAcknowledged(Instant at) {
        if (this.acknowledgedAt == null && at != null) {
            this.acknowledgedAt = at;
        }
    }

    public void markDelivered(Instant at) {
        if (this.deliveredAt == null && at != null) {
            this.deliveredAt = at;
        }
    }

    public void transition(Status next, String actor, String note) {
        status = next;
        events.add(new Event(next, Instant.now(), actor, note));
    }

    public void submitInspection(String actor, String note, List<String> photos) {
        transition(Status.AWAITING_INSPECTION, actor, note);
        if (!photos.isEmpty()) events.get(events.size() - 1).inspectionPhotos = String.join("\n", photos);
    }

    public UUID getId() { return id; }
    public Long getHotelId() { return hotelId; }
    public Long getDepartmentId() { return departmentId; }
    public String getRoomNumber() { return roomNumber; }
    public String getStayRef() { return stayRef; }
    public String getTitle() { return title; }
    public String getDescription() { return description; }
    public String getRequestedFor() { return requestedFor; }
    public Status getStatus() { return status; }
    public LocalDate getAppointmentDate() { return appointmentDate; }
    public Integer getSlotStartMins() { return slotStartMins; }
    public Integer getSlotEndMins() { return slotEndMins; }
    public Integer getFemaleTherapistsRequested() { return femaleTherapistsRequested; }
    public Integer getMaleTherapistsRequested() { return maleTherapistsRequested; }
    public Long getAssigneeId() { return assigneeId; }
    public String getAssigneeName() { return assigneeName; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getAcknowledgedAt() { return acknowledgedAt; }
    public Instant getDeliveredAt() { return deliveredAt; }
    public long getVersion() { return version; }
    public List<Event> getEvents() { return List.copyOf(events); }

    @Embeddable
    public static class Event {
        @Enumerated(EnumType.STRING)
        @Column(name = "event_status", nullable = false, length = 24)
        private Status status;

        @Column(name = "event_time", nullable = false)
        private Instant at;

        @Column(nullable = false, length = 120)
        private String actor;

        @Column(length = 500)
        private String note;

        @Column(name = "inspection_photos", columnDefinition = "text")
        private String inspectionPhotos;

        public List<String> getInspectionPhotos() {
            return inspectionPhotos == null ? List.of() : inspectionPhotos.lines().toList();
        }

        protected Event() {}

        public Status getStatus() { return status; }
        public Instant getAt() { return at; }
        public String getActor() { return actor; }
        public String getNote() { return note; }

        Event(Status status, Instant at, String actor, String note) {
            this.status = status;
            this.at = at;
            this.actor = actor;
            this.note = note;
        }
    }
}
