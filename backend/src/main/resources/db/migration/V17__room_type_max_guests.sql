-- Optional maximum occupancy (number of persons) limit per Room Type.
-- NULL means Standard / Unlimited Capacity (default).
ALTER TABLE room_types ADD COLUMN IF NOT EXISTS max_guests INTEGER;
