ALTER TABLE rooms
    ADD COLUMN IF NOT EXISTS maintenance_readiness VARCHAR(40) NOT NULL DEFAULT 'ready';
