-- ==============================================================================
-- Hotel Management Multi-Tenant Application Database Schema
-- Target Database: PostgreSQL 16+ (Hosted on Neon AWS ap-southeast-1)
-- ==============================================================================

-- 1. HOTELS (Tenant Partition Root)
CREATE TABLE IF NOT EXISTS hotels (
    id BIGSERIAL PRIMARY KEY,
    name VARCHAR(120) NOT NULL,
    slug VARCHAR(80) NOT NULL,
    active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_hotel_slug ON hotels (slug);

-- 2. USERS (Multi-Tenant Staff, Admins, and Guests)
-- Note: Global platform ADMIN users have hotel_id = NULL.
-- Tenant-specific roles (GENERAL_MANAGER, SUPERVISOR, FRONT_DESK, FULFILLER, GUEST) have hotel_id referencing hotels(id).
CREATE TABLE IF NOT EXISTS users (
    id BIGSERIAL PRIMARY KEY,
    email VARCHAR(160) NOT NULL,
    password VARCHAR(255) NOT NULL,
    full_name VARCHAR(120) NOT NULL,
    role VARCHAR(40) NOT NULL,
    active BOOLEAN NOT NULL DEFAULT TRUE,
    hotel_id BIGINT,
    created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_users_hotel FOREIGN KEY (hotel_id) REFERENCES hotels (id) ON DELETE CASCADE,
    CONSTRAINT chk_user_role CHECK (role IN ('ADMIN', 'GENERAL_MANAGER', 'SUPERVISOR', 'FRONT_DESK', 'FULFILLER', 'GUEST'))
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_user_email ON users (email);
CREATE INDEX IF NOT EXISTS idx_user_hotel_id ON users (hotel_id);
CREATE INDEX IF NOT EXISTS idx_user_role ON users (role);

-- 3. FLOORS (Hotel Floor Level Configuration)
CREATE TABLE IF NOT EXISTS floors (
    id BIGSERIAL PRIMARY KEY,
    floor_number INTEGER NOT NULL,
    name VARCHAR(100) NOT NULL,
    wing VARCHAR(80),
    hotel_id BIGINT NOT NULL,
    created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_floors_hotel FOREIGN KEY (hotel_id) REFERENCES hotels (id) ON DELETE CASCADE,
    CONSTRAINT uk_hotel_floor_number UNIQUE (hotel_id, floor_number)
);

CREATE INDEX IF NOT EXISTS idx_floor_hotel ON floors (hotel_id);

-- 4. ROOMS (Room Inventory & Live Stay Status)
CREATE TABLE IF NOT EXISTS rooms (
    id BIGSERIAL PRIMARY KEY,
    room_number VARCHAR(40) NOT NULL,
    floor INTEGER NOT NULL,
    type_tag VARCHAR(40),
    type_full VARCHAR(100),
    badge_status VARCHAR(60),
    readiness VARCHAR(60) NOT NULL DEFAULT 'READY',
    occupied BOOLEAN NOT NULL DEFAULT FALSE,
    vip BOOLEAN NOT NULL DEFAULT FALSE,
    vip_tier VARCHAR(60),
    dnd BOOLEAN NOT NULL DEFAULT FALSE,
    cleaner_assigned VARCHAR(120),
    cleaning_category VARCHAR(60),
    duration VARCHAR(60),
    pin VARCHAR(20),
    folio_balance VARCHAR(60),
    preferences VARCHAR(255),
    guest_name VARCHAR(120),
    guest_email VARCHAR(160),
    guest_phone VARCHAR(60),
    id_doc_type VARCHAR(80),
    id_doc_number VARCHAR(100),
    id_verified BOOLEAN NOT NULL DEFAULT FALSE,
    early_check_in BOOLEAN NOT NULL DEFAULT FALSE,
    early_check_in_fee NUMERIC(12, 2) NOT NULL DEFAULT 0,
    guests_count INTEGER DEFAULT 1,
    check_in_date VARCHAR(60),
    check_out_date VARCHAR(60),
    booking_ref VARCHAR(80),
    hotel_id BIGINT NOT NULL,
    created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_rooms_hotel FOREIGN KEY (hotel_id) REFERENCES hotels (id) ON DELETE CASCADE,
    CONSTRAINT uk_hotel_room_number UNIQUE (hotel_id, room_number)
);

CREATE INDEX IF NOT EXISTS idx_room_hotel_floor ON rooms (hotel_id, floor);

-- 5. ROOM TYPES (Hotel-Scoped Room Types with Fixed Nightly Price)
CREATE TABLE IF NOT EXISTS room_types (
    id BIGSERIAL PRIMARY KEY,
    hotel_id BIGINT NOT NULL,
    tag VARCHAR(20) NOT NULL,
    name VARCHAR(100) NOT NULL,
    price NUMERIC(12, 2) NOT NULL DEFAULT 0,
    created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_room_types_hotel FOREIGN KEY (hotel_id) REFERENCES hotels (id) ON DELETE CASCADE,
    CONSTRAINT uk_room_type_hotel_tag UNIQUE (hotel_id, tag)
);

CREATE INDEX IF NOT EXISTS idx_room_type_hotel ON room_types (hotel_id);

-- 6. GUEST ID TYPES (Configurable ID Document Types for Stays)
CREATE TABLE IF NOT EXISTS guest_id_types (
    id BIGSERIAL PRIMARY KEY,
    hotel_id BIGINT NOT NULL,
    name VARCHAR(80) NOT NULL,
    created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_guest_id_types_hotel FOREIGN KEY (hotel_id) REFERENCES hotels (id) ON DELETE CASCADE,
    CONSTRAINT uk_guest_id_type_hotel_name UNIQUE (hotel_id, name)
);

CREATE INDEX IF NOT EXISTS idx_guest_id_type_hotel ON guest_id_types (hotel_id);

-- 7. DISHES (Hotel-Scoped Dining Menu Catalog)
CREATE TABLE IF NOT EXISTS dishes (
    id BIGSERIAL PRIMARY KEY,
    hotel_id BIGINT NOT NULL,
    dish_name VARCHAR(150) NOT NULL,
    category VARCHAR(80) NOT NULL,
    cuisine VARCHAR(80),
    price NUMERIC(10, 2) NOT NULL CHECK (price >= 0),
    dietary_classification VARCHAR(32) NOT NULL DEFAULT 'veg',
    description VARCHAR(1000),
    image_url VARCHAR(500),
    ingredients VARCHAR(1000),
    allergens VARCHAR(500),
    meal_times VARCHAR(200),
    is_available BOOLEAN NOT NULL DEFAULT TRUE,
    supports_spice_level BOOLEAN NOT NULL DEFAULT FALSE,
    supports_portion_size BOOLEAN NOT NULL DEFAULT FALSE,
    prep_notes_allowed BOOLEAN NOT NULL DEFAULT TRUE,
    rating DOUBLE PRECISION DEFAULT 4.8,
    rating_count INTEGER DEFAULT 1,
    created_by VARCHAR(150),
    created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_dishes_hotel FOREIGN KEY (hotel_id) REFERENCES hotels (id) ON DELETE CASCADE,
    CONSTRAINT chk_dish_dietary CHECK (dietary_classification IN ('veg', 'non_veg', 'vegan'))
);

CREATE INDEX IF NOT EXISTS idx_dishes_hotel_id ON dishes (hotel_id);
CREATE INDEX IF NOT EXISTS idx_dishes_hotel_category ON dishes (hotel_id, category);
CREATE INDEX IF NOT EXISTS idx_dishes_hotel_available ON dishes (hotel_id, is_available);

-- 8. GUEST ORDERS (Persisted Guest Portal Orders & Folio Billing)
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

-- 9. VIP GUESTS (Persisted VIP Registry, Room/Food Preferences, & Stay Links)
CREATE TABLE IF NOT EXISTS vip_guests (
    id BIGSERIAL PRIMARY KEY,
    hotel_id BIGINT NOT NULL,
    member_code VARCHAR(40) NOT NULL,
    guest_name VARCHAR(120) NOT NULL,
    guest_email VARCHAR(160),
    guest_phone VARCHAR(60),
    room_number VARCHAR(40),
    type_tag VARCHAR(40),
    type_full VARCHAR(100),
    stay_ref VARCHAR(80),
    vip_tag VARCHAR(60) NOT NULL DEFAULT 'VIP',
    room_preferences VARCHAR(1000),
    food_preferences VARCHAR(1000),
    notes VARCHAR(2000),
    verified_by VARCHAR(120),
    gm_protocol VARCHAR(255),
    status VARCHAR(32) NOT NULL DEFAULT 'ACTIVE',
    check_in_date VARCHAR(60),
    check_out_date VARCHAR(60),
    duration VARCHAR(60),
    folio_balance VARCHAR(60),
    created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_vip_guests_hotel FOREIGN KEY (hotel_id) REFERENCES hotels (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_vip_guests_hotel_status ON vip_guests (hotel_id, status);
CREATE INDEX IF NOT EXISTS idx_vip_guests_hotel_room ON vip_guests (hotel_id, room_number);
CREATE INDEX IF NOT EXISTS idx_vip_guests_stay_ref ON vip_guests (hotel_id, stay_ref);
