-- Staff gender and duty availability status for automated Spa therapist routing
ALTER TABLE users ADD COLUMN IF NOT EXISTS gender VARCHAR(20);
ALTER TABLE users ADD COLUMN IF NOT EXISTS duty_status VARCHAR(24) NOT NULL DEFAULT 'ON_DUTY';
