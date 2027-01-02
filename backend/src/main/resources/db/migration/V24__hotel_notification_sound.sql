-- Per-hotel Admin notification sound configuration
ALTER TABLE hotels ADD COLUMN IF NOT EXISTS notification_sound_id VARCHAR(80) NOT NULL DEFAULT 'chime';
ALTER TABLE hotels ADD COLUMN IF NOT EXISTS custom_sound_url VARCHAR(255);
ALTER TABLE hotels ADD COLUMN IF NOT EXISTS custom_sound_name VARCHAR(160);
