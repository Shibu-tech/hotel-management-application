-- ==============================================================================
-- Migration V3: Guest Reminder Lead-Time Timers (requested_at_ms, alert_at_ms)
-- Non-destructive, idempotent SQL migration for PostgreSQL 16+ (Neon / Local)
-- ==============================================================================

ALTER TABLE guest_reminders ADD COLUMN IF NOT EXISTS requested_at_ms BIGINT;
ALTER TABLE guest_reminders ADD COLUMN IF NOT EXISTS alert_at_ms BIGINT;
ALTER TABLE guest_reminders ADD COLUMN IF NOT EXISTS alarm_fired_at_ms BIGINT;
