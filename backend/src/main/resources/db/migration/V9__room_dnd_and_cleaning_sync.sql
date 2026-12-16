-- ==============================================================================
-- Migration V9: Room DND Duration / Instructions / History & Cleaning Normalization
-- Non-destructive, idempotent SQL migration for PostgreSQL 16+ (Neon / Local)
-- ==============================================================================

ALTER TABLE rooms ADD COLUMN IF NOT EXISTS dnd_duration VARCHAR(120);
ALTER TABLE rooms ADD COLUMN IF NOT EXISTS dnd_instructions VARCHAR(1000);

CREATE TABLE IF NOT EXISTS room_dnd_logs (
    id BIGSERIAL PRIMARY KEY,
    hotel_id BIGINT NOT NULL,
    room_number VARCHAR(40) NOT NULL,
    stay_ref VARCHAR(80),
    guest_name VARCHAR(120),
    active BOOLEAN NOT NULL,
    duration VARCHAR(120),
    instructions VARCHAR(1000),
    updated_by VARCHAR(120) NOT NULL,
    created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_room_dnd_log_hotel FOREIGN KEY (hotel_id) REFERENCES hotels (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_room_dnd_log_hotel_room ON room_dnd_logs (hotel_id, room_number, created_at);

UPDATE rooms
SET cleaning_category = 'checkout'
WHERE cleaning_category = 'post_departure';

UPDATE rooms
SET cleaning_category = NULL,
    cleaner_assigned = NULL
WHERE (occupied = TRUE OR LOWER(readiness) = 'ready')
  AND cleaning_category IN ('post_departure', 'checkout');

UPDATE rooms
SET cleaning_category = NULL,
    cleaner_assigned = NULL
WHERE occupied = FALSE
  AND cleaning_category = 'guest_request';
