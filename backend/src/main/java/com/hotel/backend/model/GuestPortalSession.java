package com.hotel.backend.model;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;

@Entity
@Table(name = "guest_portal_sessions")
public class GuestPortalSession {

    @Id
    @Column(name = "jti", length = 36, nullable = false, updatable = false)
    private String jti;

    @Column(name = "hotel_id", nullable = false)
    private Long hotelId;

    @Column(name = "room_number", length = 40, nullable = false)
    private String roomNumber;

    @Column(name = "stay_ref", length = 80, nullable = false)
    private String stayRef;

    @Column(name = "expires_at", nullable = false)
    private Instant expiresAt;

    @Column(name = "revoked_at")
    private Instant revokedAt;

    protected GuestPortalSession() {}

    public GuestPortalSession(String jti, Long hotelId, String roomNumber, String stayRef, Instant expiresAt) {
        this.jti = jti;
        this.hotelId = hotelId;
        this.roomNumber = roomNumber;
        this.stayRef = stayRef;
        this.expiresAt = expiresAt;
    }

    public boolean isActiveAt(Instant now) {
        return revokedAt == null && expiresAt != null && expiresAt.isAfter(now);
    }

    public boolean matches(Long hotelId, String roomNumber, String stayRef) {
        return this.hotelId != null && this.hotelId.equals(hotelId)
                && this.roomNumber != null && this.roomNumber.equals(roomNumber)
                && this.stayRef != null && this.stayRef.equals(stayRef);
    }

    public void revoke(Instant at) {
        if (revokedAt == null) revokedAt = at;
    }

    public String getJti() { return jti; }
    public Instant getRevokedAt() { return revokedAt; }
}
