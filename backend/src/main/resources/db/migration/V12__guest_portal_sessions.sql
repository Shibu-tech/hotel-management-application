CREATE TABLE IF NOT EXISTS guest_portal_sessions (
    jti VARCHAR(36) PRIMARY KEY,
    hotel_id BIGINT NOT NULL,
    room_number VARCHAR(40) NOT NULL,
    stay_ref VARCHAR(80) NOT NULL,
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
    revoked_at TIMESTAMP WITH TIME ZONE
);

CREATE INDEX IF NOT EXISTS idx_guest_portal_sessions_stay
    ON guest_portal_sessions (hotel_id, room_number, stay_ref);
