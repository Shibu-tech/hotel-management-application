-- ==============================================================================
-- Migration V2: Room Types with a fixed price per type
-- Non-destructive, idempotent SQL migration for PostgreSQL 16+ (Neon / Local).
-- Run this ONCE on every database BEFORE starting the new backend
-- (production uses spring.jpa.hibernate.ddl-auto=validate and will fail without it).
-- ==============================================================================

CREATE TABLE IF NOT EXISTS room_types (
    id BIGSERIAL PRIMARY KEY,
    hotel_id BIGINT NOT NULL,
    tag VARCHAR(20) NOT NULL,
    name VARCHAR(100) NOT NULL,
    price NUMERIC(12, 2) NOT NULL DEFAULT 0,
    created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_room_types_hotel FOREIGN KEY (hotel_id) REFERENCES hotels (id) ON DELETE CASCADE,
    CONSTRAINT uk_room_type_hotel_tag UNIQUE (hotel_id, tag)
);

CREATE INDEX IF NOT EXISTS idx_room_type_hotel ON room_types (hotel_id);

-- Backfill: create a room type for every (type_tag, type_full) already used by existing rooms,
-- so current rooms keep working. Price is 0 = "not set yet": the GM must set a price
-- (Room & Floor Inventory Manager -> Room Types) before Add Stay can be used for that type.
INSERT INTO room_types (hotel_id, tag, name, price)
SELECT DISTINCT ON (r.hotel_id, UPPER(r.type_tag))
       r.hotel_id,
       UPPER(r.type_tag),
       COALESCE(NULLIF(TRIM(r.type_full), ''), UPPER(r.type_tag)),
       0
FROM rooms r
WHERE r.type_tag IS NOT NULL AND TRIM(r.type_tag) <> ''
ORDER BY r.hotel_id, UPPER(r.type_tag), r.type_full
ON CONFLICT (hotel_id, tag) DO NOTHING;
