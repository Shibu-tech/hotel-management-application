-- ==============================================================================
-- Migration V3: Guest ID Types + Guest ID & Early Check-In Columns on Rooms
-- Idempotent PostgreSQL migration for production & local startup initialization.
-- ==============================================================================

CREATE TABLE IF NOT EXISTS guest_id_types (
    id BIGSERIAL PRIMARY KEY,
    hotel_id BIGINT NOT NULL,
    name VARCHAR(80) NOT NULL,
    created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_guest_id_types_hotel FOREIGN KEY (hotel_id) REFERENCES hotels (id) ON DELETE CASCADE,
    CONSTRAINT uk_guest_id_type_hotel_name UNIQUE (hotel_id, name)
);

CREATE INDEX IF NOT EXISTS idx_guest_id_type_hotel ON guest_id_types (hotel_id);

ALTER TABLE rooms ADD COLUMN IF NOT EXISTS id_doc_type VARCHAR(80);
ALTER TABLE rooms ADD COLUMN IF NOT EXISTS id_doc_number VARCHAR(100);
ALTER TABLE rooms ADD COLUMN IF NOT EXISTS id_verified BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE rooms ADD COLUMN IF NOT EXISTS early_check_in BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE rooms ADD COLUMN IF NOT EXISTS early_check_in_fee NUMERIC(12, 2) NOT NULL DEFAULT 0;
