-- ==============================================================================
-- Migration V2: Hotel-Scoped Spa Services & Dual-Mode Pricing Schema
-- Case 1: UNIFORM (single standard price across all room types)
-- Case 2: ROOM_TYPE_SPECIFIC (custom per-room-type add-on pricing)
-- Idempotent for PostgreSQL 16+ (Neon / Local)
-- ==============================================================================

CREATE TABLE IF NOT EXISTS hotel_spa_configs (
    id BIGSERIAL PRIMARY KEY,
    hotel_id BIGINT NOT NULL UNIQUE,
    catalog_seeded BOOLEAN NOT NULL DEFAULT FALSE,
    catalog_version BIGINT NOT NULL DEFAULT 1,
    categories_json TEXT,
    updated_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_hotel_spa_configs_hotel FOREIGN KEY (hotel_id) REFERENCES hotels (id) ON DELETE CASCADE
);

ALTER TABLE hotel_spa_configs ADD COLUMN IF NOT EXISTS categories_json TEXT;

CREATE TABLE IF NOT EXISTS spa_services (
    id BIGSERIAL PRIMARY KEY,
    hotel_id BIGINT NOT NULL,
    source_key VARCHAR(64),
    name VARCHAR(150) NOT NULL,
    category VARCHAR(80) NOT NULL,
    duration_label VARCHAR(40) NOT NULL,
    duration_mins INTEGER NOT NULL DEFAULT 60,
    description VARCHAR(1000),
    image_url VARCHAR(500),
    pricing_mode VARCHAR(32) NOT NULL DEFAULT 'UNIFORM',
    uniform_price NUMERIC(12, 2) NOT NULL,
    uniform_couple_price NUMERIC(12, 2) NOT NULL DEFAULT 0,
    supports_couple BOOLEAN NOT NULL DEFAULT TRUE,
    available BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_spa_services_hotel FOREIGN KEY (hotel_id) REFERENCES hotels (id) ON DELETE CASCADE,
    CONSTRAINT uk_spa_service_hotel_source UNIQUE (hotel_id, source_key),
    CONSTRAINT chk_spa_pricing_mode CHECK (pricing_mode IN ('UNIFORM', 'ROOM_TYPE_SPECIFIC'))
);

CREATE INDEX IF NOT EXISTS idx_spa_services_hotel ON spa_services (hotel_id);
CREATE INDEX IF NOT EXISTS idx_spa_services_hotel_avail ON spa_services (hotel_id, available);

CREATE TABLE IF NOT EXISTS spa_service_room_prices (
    id BIGSERIAL PRIMARY KEY,
    spa_service_id BIGINT NOT NULL,
    room_type VARCHAR(100) NOT NULL,
    normalized_room_type VARCHAR(100) NOT NULL,
    single_price NUMERIC(12, 2) NOT NULL,
    couple_price NUMERIC(12, 2) NOT NULL DEFAULT 0,
    active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_spa_room_prices_service FOREIGN KEY (spa_service_id) REFERENCES spa_services (id) ON DELETE CASCADE,
    CONSTRAINT uk_spa_room_price_type UNIQUE (spa_service_id, normalized_room_type)
);

CREATE INDEX IF NOT EXISTS idx_spa_room_prices_service ON spa_service_room_prices (spa_service_id);
