-- ==============================================================================
-- Migration V4: Hotel-Scoped Guest Dining Orders & Folio Integration
-- Non-destructive, idempotent SQL migration for PostgreSQL 16+ (Neon / Local)
-- Orders remain permanently in hotel DB even after guest checkout; active_for_guest
-- controls visibility in the Guest Portal only during the active stay.
-- ==============================================================================

CREATE TABLE IF NOT EXISTS guest_orders (
    id BIGSERIAL PRIMARY KEY,
    hotel_id BIGINT NOT NULL,
    room_number VARCHAR(40) NOT NULL,
    stay_ref VARCHAR(80),
    guest_name VARCHAR(120),
    guest_email VARCHAR(160),
    guest_phone VARCHAR(60),
    order_ref VARCHAR(60) NOT NULL,
    items_summary VARCHAR(1000) NOT NULL,
    items_json TEXT,
    subtotal_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
    tax_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
    final_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
    status VARCHAR(40) NOT NULL DEFAULT 'Order Placed',
    notes VARCHAR(1000),
    requested_service_at VARCHAR(80),
    active_for_guest BOOLEAN NOT NULL DEFAULT TRUE,
    added_to_folio BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_guest_orders_hotel FOREIGN KEY (hotel_id) REFERENCES hotels (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_guest_orders_hotel_room ON guest_orders (hotel_id, room_number);
CREATE INDEX IF NOT EXISTS idx_guest_orders_stay_active ON guest_orders (hotel_id, room_number, stay_ref, active_for_guest);
CREATE INDEX IF NOT EXISTS idx_guest_orders_ref ON guest_orders (hotel_id, order_ref);
