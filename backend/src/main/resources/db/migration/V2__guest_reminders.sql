-- ==============================================================================
-- Migration V2: Guest Reminders Table (Guest Portal -> Front Desk)
-- Non-destructive, idempotent SQL migration for PostgreSQL 16+ (Neon / Local)
-- ==============================================================================

CREATE TABLE IF NOT EXISTS guest_reminders (
    id BIGSERIAL PRIMARY KEY,
    hotel_id BIGINT NOT NULL,
    room_number VARCHAR(40) NOT NULL,
    guest_name VARCHAR(120) NOT NULL,
    booking_ref VARCHAR(80),
    title VARCHAR(160) NOT NULL,
    description VARCHAR(1000),
    special_instructions VARCHAR(1000),
    due_date VARCHAR(60),
    due_time VARCHAR(60),
    due_date_time VARCHAR(120),
    status VARCHAR(30) NOT NULL DEFAULT 'pending',
    priority VARCHAR(30) NOT NULL DEFAULT 'normal',
    category VARCHAR(60),
    created_by VARCHAR(120),
    assigned_to VARCHAR(120),
    lead_minutes INTEGER DEFAULT 15,
    case_ref VARCHAR(60),
    alarm_state VARCHAR(30) DEFAULT 'scheduled',
    snooze_count INTEGER DEFAULT 0,
    created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_guest_reminders_hotel FOREIGN KEY (hotel_id) REFERENCES hotels (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_guest_reminder_hotel ON guest_reminders (hotel_id);
CREATE INDEX IF NOT EXISTS idx_guest_reminder_hotel_room ON guest_reminders (hotel_id, room_number);
CREATE INDEX IF NOT EXISTS idx_guest_reminder_status ON guest_reminders (hotel_id, status);
