-- Non-overlapping date-range reservations so a room can hold future Arriving bookings
-- without globally blocking open date gaps before or after them.
CREATE TABLE IF NOT EXISTS room_reservations (
    id BIGSERIAL PRIMARY KEY,
    hotel_id BIGINT NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    room_number VARCHAR(40) NOT NULL,
    booking_ref VARCHAR(80) NOT NULL,
    guest_name VARCHAR(120) NOT NULL,
    guest_email VARCHAR(160),
    guest_phone VARCHAR(60),
    type_tag VARCHAR(40),
    type_full VARCHAR(100),
    check_in_date VARCHAR(60) NOT NULL,
    check_out_date VARCHAR(60) NOT NULL,
    nights INTEGER NOT NULL DEFAULT 1,
    duration VARCHAR(60),
    folio_balance VARCHAR(60),
    id_doc_type VARCHAR(80),
    id_doc_number VARCHAR(100),
    id_verified BOOLEAN NOT NULL DEFAULT FALSE,
    vip BOOLEAN NOT NULL DEFAULT FALSE,
    vip_tier VARCHAR(60),
    status VARCHAR(32) NOT NULL DEFAULT 'EXPECTED',
    created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uk_room_reservations_hotel_ref UNIQUE (hotel_id, booking_ref)
);

CREATE INDEX IF NOT EXISTS idx_room_reservations_hotel_room ON room_reservations (hotel_id, room_number, status);
CREATE INDEX IF NOT EXISTS idx_room_reservations_hotel_status ON room_reservations (hotel_id, status);
