-- Persistent folio payment records (Cash, UPI, Cash + UPI split, and UPI Transaction ID)
-- so paid bills and mid-stay partial payments survive refreshes and SSE syncs.
CREATE TABLE IF NOT EXISTS folio_payments (
    id BIGSERIAL PRIMARY KEY,
    hotel_id BIGINT NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    room_number VARCHAR(40) NOT NULL,
    stay_ref VARCHAR(80),
    item_label VARCHAR(255) NOT NULL,
    amount NUMERIC(12, 2) NOT NULL,
    payment_method VARCHAR(32) NOT NULL,
    cash_amount NUMERIC(12, 2),
    upi_amount NUMERIC(12, 2),
    upi_transaction_id VARCHAR(120),
    paid_at_label VARCHAR(60),
    created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_folio_payments_hotel_room ON folio_payments (hotel_id, room_number);
CREATE INDEX IF NOT EXISTS idx_folio_payments_stay_ref ON folio_payments (hotel_id, stay_ref);
