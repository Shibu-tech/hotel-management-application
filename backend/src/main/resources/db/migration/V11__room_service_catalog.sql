CREATE TABLE IF NOT EXISTS room_service_catalog (
    id UUID PRIMARY KEY,
    hotel_id BIGINT NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    category VARCHAR(16) NOT NULL,
    name VARCHAR(120) NOT NULL,
    description VARCHAR(2000) NOT NULL,
    specs VARCHAR(1000) NOT NULL,
    photos TEXT NOT NULL,
    mode VARCHAR(16) NOT NULL,
    price_minor INTEGER NOT NULL CHECK (price_minor >= 0),
    free_uses INTEGER NOT NULL CHECK (free_uses >= 0),
    cycle VARCHAR(8) NOT NULL,
    active BOOLEAN NOT NULL,
    archived BOOLEAN NOT NULL DEFAULT FALSE
);
CREATE INDEX IF NOT EXISTS idx_room_catalog_hotel ON room_service_catalog(hotel_id);
ALTER TABLE rooms ADD COLUMN IF NOT EXISTS room_service_stay_id UUID;
ALTER TABLE room_service_requests ADD COLUMN IF NOT EXISTS catalog_service_id UUID;
ALTER TABLE room_service_requests ADD COLUMN IF NOT EXISTS billing_stay_id UUID;
ALTER TABLE room_service_requests ADD COLUMN IF NOT EXISTS usage_day DATE;
ALTER TABLE room_service_requests ADD COLUMN IF NOT EXISTS charge_minor INTEGER NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS idx_room_service_usage ON room_service_requests(hotel_id, billing_stay_id, catalog_service_id, usage_day);
