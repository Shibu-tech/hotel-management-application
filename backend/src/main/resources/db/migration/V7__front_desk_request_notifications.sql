-- ==============================================================================
-- Migration V7: Front Desk / Guest Unread Message Notification Tracking
-- Non-destructive, idempotent SQL migration for PostgreSQL 16+ (Neon / Local)
-- ==============================================================================

ALTER TABLE front_desk_requests ADD COLUMN IF NOT EXISTS last_reply_sender VARCHAR(24);
ALTER TABLE front_desk_requests ADD COLUMN IF NOT EXISTS fd_unread BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE front_desk_requests ADD COLUMN IF NOT EXISTS guest_unread BOOLEAN NOT NULL DEFAULT FALSE;
