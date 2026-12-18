ALTER TABLE rooms ADD COLUMN IF NOT EXISTS dnd_until TIMESTAMP WITH TIME ZONE;
CREATE INDEX IF NOT EXISTS idx_rooms_dnd_until ON rooms (dnd_until)
    WHERE dnd = TRUE AND dnd_until IS NOT NULL;
