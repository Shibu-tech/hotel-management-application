-- ==============================================================================
-- Migration V6: Front Desk Requests & Hotel-Scoped Request Categories
-- Non-destructive, idempotent SQL migration for PostgreSQL 16+ (Neon / Local)
-- ==============================================================================

ALTER TABLE hotels ADD COLUMN IF NOT EXISTS fd_categories_seeded BOOLEAN NOT NULL DEFAULT FALSE;

CREATE TABLE IF NOT EXISTS front_desk_request_categories (
    id BIGSERIAL PRIMARY KEY,
    hotel_id BIGINT NOT NULL,
    name VARCHAR(100) NOT NULL,
    created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_fd_req_cat_hotel FOREIGN KEY (hotel_id) REFERENCES hotels (id) ON DELETE CASCADE,
    CONSTRAINT uk_fd_req_cat_hotel_name UNIQUE (hotel_id, name)
);

CREATE INDEX IF NOT EXISTS idx_fd_req_cat_hotel ON front_desk_request_categories (hotel_id);

CREATE TABLE IF NOT EXISTS front_desk_requests (
    id BIGSERIAL PRIMARY KEY,
    hotel_id BIGINT NOT NULL,
    request_ref VARCHAR(40) NOT NULL,
    room_number VARCHAR(40),
    stay_ref VARCHAR(80),
    guest_name VARCHAR(120) NOT NULL,
    guest_phone VARCHAR(60),
    guest_email VARCHAR(160),
    source VARCHAR(32) NOT NULL DEFAULT 'GUEST_PORTAL',
    category VARCHAR(100) NOT NULL,
    preferred_date_time VARCHAR(120),
    description VARCHAR(4000) NOT NULL,
    additional_instructions VARCHAR(1000),
    attachments_json TEXT,
    status VARCHAR(32) NOT NULL DEFAULT 'Submitted',
    routed_to VARCHAR(100),
    assignee_name VARCHAR(120),
    sla_window VARCHAR(80),
    routing_instructions VARCHAR(1000),
    resolution_notes VARCHAR(2000),
    escalation_reason VARCHAR(1000),
    history_json TEXT,
    replies_json TEXT,
    created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_fd_req_hotel FOREIGN KEY (hotel_id) REFERENCES hotels (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_fd_req_hotel_created ON front_desk_requests (hotel_id, created_at);
CREATE INDEX IF NOT EXISTS idx_fd_req_stay ON front_desk_requests (hotel_id, room_number, stay_ref);
CREATE INDEX IF NOT EXISTS idx_fd_req_ref ON front_desk_requests (hotel_id, request_ref);
