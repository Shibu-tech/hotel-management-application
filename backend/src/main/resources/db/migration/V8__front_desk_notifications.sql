-- ==============================================================================
-- Migration V8: Real Front Desk Notifications Table
-- Non-destructive, idempotent SQL migration for PostgreSQL 16+ (Neon / Local)
-- ==============================================================================

CREATE TABLE IF NOT EXISTS front_desk_notifications (
    id BIGSERIAL PRIMARY KEY,
    hotel_id BIGINT NOT NULL,
    request_id BIGINT,
    category VARCHAR(48) NOT NULL DEFAULT 'GENERAL',
    title VARCHAR(200) NOT NULL,
    message VARCHAR(2000) NOT NULL,
    room_number VARCHAR(40),
    guest_name VARCHAR(120),
    action_tab VARCHAR(40) NOT NULL DEFAULT 'requests',
    is_read BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_fd_notif_hotel FOREIGN KEY (hotel_id) REFERENCES hotels (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_fd_notif_hotel_unread ON front_desk_notifications (hotel_id, is_read, created_at);
CREATE INDEX IF NOT EXISTS idx_fd_notif_req ON front_desk_notifications (hotel_id, request_id);
