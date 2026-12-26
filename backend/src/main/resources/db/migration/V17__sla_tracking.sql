-- ==============================================================================
-- Migration V17: SLA Targets & Authoritative Request/Response/Delivery Timestamps
-- Non-destructive, idempotent SQL migration for PostgreSQL 16+ (Neon / Local)
-- ==============================================================================

CREATE TABLE IF NOT EXISTS sla_targets (
    id BIGSERIAL PRIMARY KEY,
    hotel_id BIGINT NOT NULL,
    department_key VARCHAR(40) NOT NULL,
    display_name VARCHAR(80) NOT NULL,
    response_target_seconds INTEGER NOT NULL DEFAULT 120,
    fulfilment_target_seconds INTEGER NOT NULL DEFAULT 600,
    goal_percent INTEGER NOT NULL DEFAULT 95,
    updated_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_sla_targets_hotel FOREIGN KEY (hotel_id) REFERENCES hotels (id) ON DELETE CASCADE,
    CONSTRAINT uk_sla_targets_hotel_dept UNIQUE (hotel_id, department_key)
);

CREATE INDEX IF NOT EXISTS idx_sla_targets_hotel ON sla_targets (hotel_id);

-- Authoritative first-staff-acknowledgement and actual-delivery timestamps.
-- Automatic routing does not set acknowledged_at; reassignment never resets clocks.
ALTER TABLE room_service_requests ADD COLUMN IF NOT EXISTS acknowledged_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE room_service_requests ADD COLUMN IF NOT EXISTS delivered_at TIMESTAMP WITH TIME ZONE;

ALTER TABLE guest_orders ADD COLUMN IF NOT EXISTS acknowledged_at TIMESTAMP WITHOUT TIME ZONE;
ALTER TABLE guest_orders ADD COLUMN IF NOT EXISTS delivered_at TIMESTAMP WITHOUT TIME ZONE;

ALTER TABLE maintenance_issues ADD COLUMN IF NOT EXISTS acknowledged_at TIMESTAMP WITHOUT TIME ZONE;
ALTER TABLE maintenance_issues ADD COLUMN IF NOT EXISTS delivered_at TIMESTAMP WITHOUT TIME ZONE;

ALTER TABLE front_desk_requests ADD COLUMN IF NOT EXISTS acknowledged_at TIMESTAMP WITHOUT TIME ZONE;
ALTER TABLE front_desk_requests ADD COLUMN IF NOT EXISTS delivered_at TIMESTAMP WITHOUT TIME ZONE;
