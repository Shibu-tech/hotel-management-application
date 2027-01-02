CREATE TABLE IF NOT EXISTS maintenance_categories (
    id BIGSERIAL PRIMARY KEY,
    hotel_id BIGINT NOT NULL,
    name VARCHAR(100) NOT NULL,
    created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_maint_cat_hotel FOREIGN KEY (hotel_id) REFERENCES hotels (id) ON DELETE CASCADE,
    CONSTRAINT uk_maint_cat_hotel_name UNIQUE (hotel_id, name)
);
CREATE INDEX IF NOT EXISTS idx_maint_cat_hotel ON maintenance_categories (hotel_id);
