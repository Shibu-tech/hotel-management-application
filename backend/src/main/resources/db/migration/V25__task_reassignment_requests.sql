CREATE TABLE IF NOT EXISTS task_reassignment_requests (
    id BIGSERIAL PRIMARY KEY,
    hotel_id BIGINT NOT NULL,
    source_type VARCHAR(32) NOT NULL DEFAULT 'GENERAL',
    source_id VARCHAR(80) NOT NULL,
    task_ref VARCHAR(80) NOT NULL,
    task_title VARCHAR(240) NOT NULL,
    category VARCHAR(80),
    department VARCHAR(120) NOT NULL,
    room_number VARCHAR(40),
    floor_label VARCHAR(40),
    priority VARCHAR(24) NOT NULL DEFAULT 'normal',
    requester_id BIGINT,
    requester_employee_code VARCHAR(40),
    requester_name VARCHAR(120) NOT NULL,
    reason VARCHAR(1000) NOT NULL,
    status VARCHAR(24) NOT NULL DEFAULT 'PENDING',
    new_assignee_id BIGINT,
    new_assignee_code VARCHAR(40),
    new_assignee_name VARCHAR(120),
    supervisor_note VARCHAR(1000),
    reviewed_by VARCHAR(120),
    created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    reviewed_at TIMESTAMP WITHOUT TIME ZONE,
    CONSTRAINT fk_task_reassign_hotel FOREIGN KEY (hotel_id) REFERENCES hotels (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_task_reassign_hotel_status ON task_reassignment_requests (hotel_id, status);
CREATE INDEX IF NOT EXISTS idx_task_reassign_source ON task_reassignment_requests (hotel_id, source_type, source_id);
