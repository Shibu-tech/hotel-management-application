-- ==============================================================================
-- Migration V4: Lost & Found Inventory, Guest Claims & Missing Item Reports
-- Non-destructive, idempotent SQL migration for PostgreSQL 16+ (Neon / Local)
-- ==============================================================================

CREATE TABLE IF NOT EXISTS lost_found_items (
    id BIGSERIAL PRIMARY KEY,
    hotel_id BIGINT NOT NULL,
    name VARCHAR(200) NOT NULL,
    category VARCHAR(80) NOT NULL DEFAULT 'Other',
    found_location VARCHAR(200) NOT NULL,
    found_date VARCHAR(80) NOT NULL,
    sensitive BOOLEAN NOT NULL DEFAULT FALSE,
    photo TEXT,
    logged_by VARCHAR(120) DEFAULT 'Front Desk',
    lifecycle_status VARCHAR(60) NOT NULL DEFAULT 'Logged / Published',
    claimed BOOLEAN NOT NULL DEFAULT FALSE,
    claimed_room VARCHAR(40),
    claimed_by_name VARCHAR(120),
    created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_lost_found_items_hotel FOREIGN KEY (hotel_id) REFERENCES hotels (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_lf_items_hotel ON lost_found_items (hotel_id);
CREATE INDEX IF NOT EXISTS idx_lf_items_sensitive ON lost_found_items (hotel_id, sensitive);

CREATE TABLE IF NOT EXISTS lost_found_claims (
    id BIGSERIAL PRIMARY KEY,
    hotel_id BIGINT NOT NULL,
    item_id BIGINT NOT NULL,
    item_name VARCHAR(200) NOT NULL,
    guest_name VARCHAR(120) NOT NULL,
    room_number VARCHAR(40) NOT NULL,
    booking_ref VARCHAR(80),
    claim_ref VARCHAR(60),
    claim_message VARCHAR(1000),
    claimed_date VARCHAR(80) NOT NULL,
    status VARCHAR(40) NOT NULL DEFAULT 'pending_verification',
    id_type VARCHAR(120) DEFAULT 'Room Key & Photo ID Verification',
    created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_lf_claims_hotel FOREIGN KEY (hotel_id) REFERENCES hotels (id) ON DELETE CASCADE,
    CONSTRAINT fk_lf_claims_item FOREIGN KEY (item_id) REFERENCES lost_found_items (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_lf_claims_hotel ON lost_found_claims (hotel_id);
CREATE INDEX IF NOT EXISTS idx_lf_claims_item ON lost_found_claims (item_id);

CREATE TABLE IF NOT EXISTS guest_lost_reports (
    id BIGSERIAL PRIMARY KEY,
    hotel_id BIGINT NOT NULL,
    ref VARCHAR(60) NOT NULL,
    room_number VARCHAR(40) NOT NULL,
    guest_name VARCHAR(120) NOT NULL,
    guest_phone VARCHAR(60),
    booking_ref VARCHAR(80),
    item_name VARCHAR(200) NOT NULL,
    category VARCHAR(80) NOT NULL DEFAULT 'Other Items',
    description VARCHAR(1200) NOT NULL,
    date_lost VARCHAR(80),
    time_lost VARCHAR(60),
    last_location VARCHAR(200),
    photo_url TEXT,
    additional_info VARCHAR(1000),
    status VARCHAR(40) NOT NULL DEFAULT 'Reported',
    submitted_at VARCHAR(80) NOT NULL,
    staff_notes VARCHAR(1000),
    matched_found_item_id BIGINT,
    history_json TEXT,
    created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_guest_lost_reports_hotel FOREIGN KEY (hotel_id) REFERENCES hotels (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_lost_reports_hotel ON guest_lost_reports (hotel_id);
CREATE INDEX IF NOT EXISTS idx_lost_reports_hotel_room ON guest_lost_reports (hotel_id, room_number);
