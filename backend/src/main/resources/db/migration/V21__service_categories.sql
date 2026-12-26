CREATE TABLE IF NOT EXISTS room_service_categories (
    hotel_id BIGINT NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    code VARCHAR(16) NOT NULL,
    name VARCHAR(80) NOT NULL,
    normalized_name VARCHAR(80) NOT NULL,
    kind VARCHAR(16) NOT NULL CHECK (kind IN ('SERVICE','CLEANING')),
    PRIMARY KEY (hotel_id, code),
    UNIQUE (hotel_id, normalized_name)
);
ALTER TABLE room_service_catalog ALTER COLUMN specs SET DEFAULT '';
ALTER TABLE room_service_catalog ALTER COLUMN active SET DEFAULT TRUE;
ALTER TABLE room_service_requests ADD COLUMN IF NOT EXISTS service_guest_name VARCHAR(255);
