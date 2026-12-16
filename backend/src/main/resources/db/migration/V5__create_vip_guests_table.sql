-- ==============================================================================
-- Migration V5: Hotel-Scoped VIP Guest Registry & Preferences
-- Non-destructive, idempotent SQL migration for PostgreSQL 16+ (Neon / Local)
-- ==============================================================================

CREATE TABLE IF NOT EXISTS vip_guests (
    id BIGSERIAL PRIMARY KEY,
    hotel_id BIGINT NOT NULL,
    member_code VARCHAR(40) NOT NULL,
    guest_name VARCHAR(120) NOT NULL,
    guest_email VARCHAR(160),
    guest_phone VARCHAR(60),
    room_number VARCHAR(40),
    type_tag VARCHAR(40),
    type_full VARCHAR(100),
    stay_ref VARCHAR(80),
    vip_tag VARCHAR(60) NOT NULL DEFAULT 'VIP',
    room_preferences VARCHAR(1000),
    food_preferences VARCHAR(1000),
    notes VARCHAR(2000),
    verified_by VARCHAR(120),
    gm_protocol VARCHAR(255),
    status VARCHAR(32) NOT NULL DEFAULT 'ACTIVE',
    check_in_date VARCHAR(60),
    check_out_date VARCHAR(60),
    duration VARCHAR(60),
    folio_balance VARCHAR(60),
    created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_vip_guests_hotel FOREIGN KEY (hotel_id) REFERENCES hotels (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_vip_guests_hotel_status ON vip_guests (hotel_id, status);
CREATE INDEX IF NOT EXISTS idx_vip_guests_hotel_room ON vip_guests (hotel_id, room_number);
CREATE INDEX IF NOT EXISTS idx_vip_guests_stay_ref ON vip_guests (hotel_id, stay_ref);
