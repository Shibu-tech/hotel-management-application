CREATE TABLE IF NOT EXISTS maintenance_issues (
    id BIGSERIAL PRIMARY KEY,
    hotel_id BIGINT NOT NULL,
    room_number VARCHAR(40) NOT NULL,
    stay_ref VARCHAR(80),
    guest_name VARCHAR(120),
    guest_email VARCHAR(160),
    guest_phone VARCHAR(60),
    issue_ref VARCHAR(60) NOT NULL,
    category VARCHAR(100) NOT NULL,
    subcategory VARCHAR(120),
    title VARCHAR(240) NOT NULL,
    description VARCHAR(2000) NOT NULL,
    priority VARCHAR(20) NOT NULL DEFAULT 'normal',
    photo_url TEXT,
    status VARCHAR(40) NOT NULL DEFAULT 'Unassigned',
    assignee_id BIGINT,
    assignee_employee_code VARCHAR(40),
    assignee_name VARCHAR(120),
    timeline_json TEXT,
    active_for_guest BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_maint_issues_hotel FOREIGN KEY (hotel_id) REFERENCES hotels (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_maint_issues_hotel_room ON maintenance_issues (hotel_id, room_number);
CREATE INDEX IF NOT EXISTS idx_maint_issues_stay_active ON maintenance_issues (hotel_id, room_number, stay_ref, active_for_guest);
CREATE INDEX IF NOT EXISTS idx_maint_issues_assignee ON maintenance_issues (hotel_id, assignee_id);
CREATE INDEX IF NOT EXISTS idx_maint_issues_ref ON maintenance_issues (hotel_id, issue_ref);
