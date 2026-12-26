-- ==============================================================================
-- Migration V18: Task Escalations (Blockers -> Supervisor -> GM) & Review Fields
-- Non-destructive, idempotent SQL migration for PostgreSQL 16+ (Neon / RDS / Local)
-- ==============================================================================

CREATE TABLE IF NOT EXISTS task_escalations (
    id BIGSERIAL PRIMARY KEY,
    hotel_id BIGINT NOT NULL,
    source_type VARCHAR(32) NOT NULL,
    source_id VARCHAR(80) NOT NULL,
    task_ref VARCHAR(80) NOT NULL,
    department VARCHAR(120) NOT NULL,
    room_number VARCHAR(40),
    title VARCHAR(240) NOT NULL,
    priority VARCHAR(24) NOT NULL DEFAULT 'normal',
    fulfiller_id BIGINT,
    fulfiller_name VARCHAR(120),
    blocker_reason VARCHAR(1000) NOT NULL,
    supervisor_note VARCHAR(1000),
    gm_note VARCHAR(1000),
    escalated_by VARCHAR(120),
    resolved_by VARCHAR(120),
    photo_url TEXT,
    status VARCHAR(32) NOT NULL DEFAULT 'PENDING',
    reassign_decision VARCHAR(24) NOT NULL DEFAULT 'PENDING',
    created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    resolved_at TIMESTAMP WITHOUT TIME ZONE,
    escalated_at TIMESTAMP WITHOUT TIME ZONE,
    CONSTRAINT fk_task_escalations_hotel FOREIGN KEY (hotel_id) REFERENCES hotels (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_task_esc_hotel_status ON task_escalations (hotel_id, status);
CREATE INDEX IF NOT EXISTS idx_task_esc_source ON task_escalations (hotel_id, source_type, source_id);

ALTER TABLE maintenance_issues ADD COLUMN IF NOT EXISTS completion_message VARCHAR(1000);
ALTER TABLE maintenance_issues ADD COLUMN IF NOT EXISTS completion_photo_url TEXT;
ALTER TABLE maintenance_issues ADD COLUMN IF NOT EXISTS blocker_reason VARCHAR(1000);
ALTER TABLE maintenance_issues ADD COLUMN IF NOT EXISTS blocker_decision VARCHAR(24);
