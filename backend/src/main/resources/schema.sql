-- ==============================================================================
-- Hotel Management Multi-Tenant Application Database Schema
-- Target Database: PostgreSQL 16+ (Local / Neon)
-- ==============================================================================

-- 1. HOTELS (Tenant Partition Root)
CREATE TABLE IF NOT EXISTS hotels (
    id BIGSERIAL PRIMARY KEY,
    name VARCHAR(120) NOT NULL,
    slug VARCHAR(80) NOT NULL,
    contact_email VARCHAR(150),
    contact_phone VARCHAR(40),
    address VARCHAR(255),
    active BOOLEAN NOT NULL DEFAULT TRUE,
    fd_categories_seeded BOOLEAN NOT NULL DEFAULT FALSE,
    enabled_staff_roles VARCHAR(120) DEFAULT 'FRONT_DESK,SUPERVISOR,FULFILLER',
    created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_hotel_slug ON hotels (slug);

-- 2. DEPARTMENTS (Dynamic Hotel-Scoped Departments)
CREATE TABLE IF NOT EXISTS departments (
    id BIGSERIAL PRIMARY KEY,
    hotel_id BIGINT NOT NULL,
    name VARCHAR(100) NOT NULL,
    active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_departments_hotel FOREIGN KEY (hotel_id) REFERENCES hotels (id) ON DELETE CASCADE,
    CONSTRAINT uk_department_hotel_name UNIQUE (hotel_id, name)
);

CREATE INDEX IF NOT EXISTS idx_department_hotel ON departments (hotel_id);

-- 3. USERS (Multi-Tenant Platform Admin, Staff, and Guests)
CREATE TABLE IF NOT EXISTS users (
    id BIGSERIAL PRIMARY KEY,
    email VARCHAR(150) NOT NULL,
    password VARCHAR(255) NOT NULL,
    full_name VARCHAR(120) NOT NULL,
    role VARCHAR(32) NOT NULL,
    employee_code VARCHAR(40),
    active BOOLEAN NOT NULL DEFAULT TRUE,
    must_change_password BOOLEAN NOT NULL DEFAULT FALSE,
    failed_login_attempts INTEGER NOT NULL DEFAULT 0,
    locked_until TIMESTAMP WITHOUT TIME ZONE,
    token_version BIGINT NOT NULL DEFAULT 0,
    hotel_id BIGINT,
    department_id BIGINT,
    created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_users_hotel FOREIGN KEY (hotel_id) REFERENCES hotels (id) ON DELETE CASCADE,
    CONSTRAINT fk_users_department FOREIGN KEY (department_id) REFERENCES departments (id) ON DELETE SET NULL,
    CONSTRAINT chk_user_role CHECK (role IN ('ADMIN', 'GENERAL_MANAGER', 'SUPERVISOR', 'FRONT_DESK', 'FULFILLER', 'GUEST'))
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_user_email ON users (email);
CREATE INDEX IF NOT EXISTS idx_user_hotel_id ON users (hotel_id);
CREATE INDEX IF NOT EXISTS idx_user_role ON users (role);
CREATE INDEX IF NOT EXISTS idx_user_department_id ON users (department_id);
CREATE INDEX IF NOT EXISTS idx_user_employee_code ON users (employee_code);

-- 4. FLOORS (Hotel Floor Level Configuration)
CREATE TABLE IF NOT EXISTS floors (
    id BIGSERIAL PRIMARY KEY,
    floor_number INTEGER NOT NULL,
    name VARCHAR(100) NOT NULL,
    wing VARCHAR(120),
    hotel_id BIGINT NOT NULL,
    created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_floors_hotel FOREIGN KEY (hotel_id) REFERENCES hotels (id) ON DELETE CASCADE,
    CONSTRAINT uk_hotel_floor_number UNIQUE (hotel_id, floor_number)
);

CREATE INDEX IF NOT EXISTS idx_floor_hotel ON floors (hotel_id);

-- 5. ROOMS (Room Inventory & Live Stay Status)
CREATE TABLE IF NOT EXISTS rooms (
    id BIGSERIAL PRIMARY KEY,
    room_number VARCHAR(40) NOT NULL,
    floor INTEGER NOT NULL,
    type_tag VARCHAR(40),
    type_full VARCHAR(100),
    badge_status VARCHAR(60),
    readiness VARCHAR(60) NOT NULL DEFAULT 'ready',
    occupied BOOLEAN NOT NULL DEFAULT FALSE,
    vip BOOLEAN NOT NULL DEFAULT FALSE,
    vip_tier VARCHAR(60),
    dnd BOOLEAN NOT NULL DEFAULT FALSE,
    dnd_duration VARCHAR(120),
    dnd_instructions VARCHAR(1000),
    cleaner_assigned VARCHAR(120),
    cleaning_category VARCHAR(60),
    duration VARCHAR(60),
    pin VARCHAR(20),
    folio_balance VARCHAR(60),
    preferences VARCHAR(1000),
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

-- 6. ROOM TYPES (Hotel-Scoped Room Types with Fixed Nightly Price)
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

-- 7. GUEST ID TYPES (Configurable ID Document Types for Stays)
CREATE TABLE IF NOT EXISTS guest_id_types (
    id BIGSERIAL PRIMARY KEY,
    hotel_id BIGINT NOT NULL,
    name VARCHAR(80) NOT NULL,
    created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_guest_id_types_hotel FOREIGN KEY (hotel_id) REFERENCES hotels (id) ON DELETE CASCADE,
    CONSTRAINT uk_guest_id_type_hotel_name UNIQUE (hotel_id, name)
);

CREATE INDEX IF NOT EXISTS idx_guest_id_type_hotel ON guest_id_types (hotel_id);

-- 8. Durable guest room service requests and their ordered workflow events.
CREATE TABLE IF NOT EXISTS room_service_requests (
    id UUID PRIMARY KEY,
    hotel_id BIGINT NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    department_id BIGINT NOT NULL,
    room_number VARCHAR(20) NOT NULL,
    stay_ref VARCHAR(60) NOT NULL,
    title VARCHAR(240) NOT NULL,
    description VARCHAR(4000) NOT NULL,
    requested_for VARCHAR(100) NOT NULL,
    status VARCHAR(24) NOT NULL,
    assignee_id BIGINT,
    assignee_name VARCHAR(120),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    version BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_room_service_stay
    ON room_service_requests(hotel_id, room_number, stay_ref);
CREATE INDEX IF NOT EXISTS idx_room_service_department
    ON room_service_requests(hotel_id, department_id, created_at);

CREATE TABLE IF NOT EXISTS room_service_events (
    request_id UUID NOT NULL REFERENCES room_service_requests(id) ON DELETE CASCADE,
    event_order INTEGER NOT NULL,
    event_status VARCHAR(24) NOT NULL,
    event_time TIMESTAMP WITH TIME ZONE NOT NULL,
    actor VARCHAR(120) NOT NULL,
    note VARCHAR(500),
    PRIMARY KEY (request_id, event_order)
);

-- 9. GUEST ORDERS (Persisted Guest Portal Orders & Folio Billing)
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

-- 10. VIP GUESTS (Persisted VIP Registry, Room/Food Preferences, & Stay Links)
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

-- 11. FRONT DESK REQUEST CATEGORIES & REQUESTS
CREATE TABLE IF NOT EXISTS front_desk_request_categories (
    id BIGSERIAL PRIMARY KEY,
    hotel_id BIGINT NOT NULL,
    name VARCHAR(100) NOT NULL,
    created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_fd_req_cat_hotel FOREIGN KEY (hotel_id) REFERENCES hotels (id) ON DELETE CASCADE,
    CONSTRAINT uk_fd_req_cat_hotel_name UNIQUE (hotel_id, name)
);

CREATE INDEX IF NOT EXISTS idx_fd_req_cat_hotel ON front_desk_request_categories (hotel_id);

CREATE TABLE IF NOT EXISTS front_desk_requests (
    id BIGSERIAL PRIMARY KEY,
    hotel_id BIGINT NOT NULL,
    request_ref VARCHAR(40) NOT NULL,
    room_number VARCHAR(40),
    stay_ref VARCHAR(80),
    guest_name VARCHAR(120) NOT NULL,
    guest_phone VARCHAR(60),
    guest_email VARCHAR(160),
    source VARCHAR(32) NOT NULL DEFAULT 'GUEST_PORTAL',
    category VARCHAR(100) NOT NULL,
    preferred_date_time VARCHAR(120),
    description VARCHAR(4000) NOT NULL,
    additional_instructions VARCHAR(1000),
    attachments_json TEXT,
    status VARCHAR(32) NOT NULL DEFAULT 'Submitted',
    routed_to VARCHAR(100),
    assignee_name VARCHAR(120),
    sla_window VARCHAR(80),
    routing_instructions VARCHAR(1000),
    resolution_notes VARCHAR(2000),
    escalation_reason VARCHAR(1000),
    history_json TEXT,
    replies_json TEXT,
    last_reply_sender VARCHAR(24),
    fd_unread BOOLEAN NOT NULL DEFAULT TRUE,
    guest_unread BOOLEAN NOT NULL DEFAULT FALSE,
    is_vip BOOLEAN NOT NULL DEFAULT FALSE,
    priority VARCHAR(16) NOT NULL DEFAULT 'NORMAL',
    is_seen BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_fd_req_hotel FOREIGN KEY (hotel_id) REFERENCES hotels (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_fd_req_hotel_created ON front_desk_requests (hotel_id, created_at);
CREATE INDEX IF NOT EXISTS idx_fd_req_stay ON front_desk_requests (hotel_id, room_number, stay_ref);
CREATE INDEX IF NOT EXISTS idx_fd_req_ref ON front_desk_requests (hotel_id, request_ref);

CREATE TABLE IF NOT EXISTS front_desk_notifications (
    id BIGSERIAL PRIMARY KEY,
    hotel_id BIGINT NOT NULL,
    request_id BIGINT,
    category VARCHAR(48) NOT NULL DEFAULT 'GENERAL',
    title VARCHAR(200) NOT NULL,
    message VARCHAR(2000) NOT NULL,
    room_number VARCHAR(40),
    guest_name VARCHAR(120),
    action_tab VARCHAR(40) NOT NULL DEFAULT 'requests',
    is_read BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_fd_notif_hotel FOREIGN KEY (hotel_id) REFERENCES hotels (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_fd_notif_hotel_unread ON front_desk_notifications (hotel_id, is_read, created_at);
CREATE INDEX IF NOT EXISTS idx_fd_notif_req ON front_desk_notifications (hotel_id, request_id);

-- 12. GUEST REMINDERS (Guest Portal & Front Desk Scheduled Reminders)
CREATE TABLE IF NOT EXISTS guest_reminders (
    id BIGSERIAL PRIMARY KEY,
    hotel_id BIGINT NOT NULL,
    room_number VARCHAR(40) NOT NULL,
    guest_name VARCHAR(120) NOT NULL,
    booking_ref VARCHAR(80),
    title VARCHAR(160) NOT NULL,
    description VARCHAR(1000),
    special_instructions VARCHAR(1000),
    due_date VARCHAR(60),
    due_time VARCHAR(60),
    due_date_time VARCHAR(120),
    status VARCHAR(30) NOT NULL DEFAULT 'pending',
    priority VARCHAR(30) NOT NULL DEFAULT 'normal',
    category VARCHAR(60),
    created_by VARCHAR(120),
    assigned_to VARCHAR(120),
    lead_minutes INTEGER DEFAULT 15,
    requested_at_ms BIGINT,
    alert_at_ms BIGINT,
    case_ref VARCHAR(60),
    alarm_state VARCHAR(30) DEFAULT 'scheduled',
    alarm_fired_at_ms BIGINT,
    snooze_count INTEGER DEFAULT 0,
    created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_guest_reminders_hotel FOREIGN KEY (hotel_id) REFERENCES hotels (id) ON DELETE CASCADE
);

ALTER TABLE guest_reminders ADD COLUMN IF NOT EXISTS requested_at_ms BIGINT;
ALTER TABLE guest_reminders ADD COLUMN IF NOT EXISTS alert_at_ms BIGINT;
ALTER TABLE guest_reminders ADD COLUMN IF NOT EXISTS alarm_fired_at_ms BIGINT;

CREATE INDEX IF NOT EXISTS idx_guest_reminder_hotel ON guest_reminders (hotel_id);
CREATE INDEX IF NOT EXISTS idx_guest_reminder_hotel_room ON guest_reminders (hotel_id, room_number);
CREATE INDEX IF NOT EXISTS idx_guest_reminder_status ON guest_reminders (hotel_id, status);

-- 13. LOST & FOUND (Inventory Items, Guest Claims, and Missing Item Reports)
CREATE TABLE IF NOT EXISTS lost_found_items (
    id BIGSERIAL PRIMARY KEY,
    hotel_id BIGINT NOT NULL,
    name VARCHAR(200) NOT NULL,
    category VARCHAR(80) NOT NULL DEFAULT 'Other',
    found_location VARCHAR(200) NOT NULL,
    found_date VARCHAR(80) NOT NULL,
    sensitive BOOLEAN NOT NULL DEFAULT FALSE,
    photo TEXT,
    logged_by VARCHAR(120) DEFAULT 'Front Desk',
    lifecycle_status VARCHAR(60) NOT NULL DEFAULT 'Logged / Published',
    claimed BOOLEAN NOT NULL DEFAULT FALSE,
    claimed_room VARCHAR(40),
    claimed_by_name VARCHAR(120),
    created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_lost_found_items_hotel FOREIGN KEY (hotel_id) REFERENCES hotels (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_lf_items_hotel ON lost_found_items (hotel_id);
CREATE INDEX IF NOT EXISTS idx_lf_items_sensitive ON lost_found_items (hotel_id, sensitive);

CREATE TABLE IF NOT EXISTS lost_found_claims (
    id BIGSERIAL PRIMARY KEY,
    hotel_id BIGINT NOT NULL,
    item_id BIGINT NOT NULL,
    item_name VARCHAR(200) NOT NULL,
    guest_name VARCHAR(120) NOT NULL,
    room_number VARCHAR(40) NOT NULL,
    booking_ref VARCHAR(80),
    claim_ref VARCHAR(60),
    claim_message VARCHAR(1000),
    claimed_date VARCHAR(80) NOT NULL,
    status VARCHAR(40) NOT NULL DEFAULT 'pending_verification',
    id_type VARCHAR(120) DEFAULT 'Room Key & Photo ID Verification',
    created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_lf_claims_hotel FOREIGN KEY (hotel_id) REFERENCES hotels (id) ON DELETE CASCADE,
    CONSTRAINT fk_lf_claims_item FOREIGN KEY (item_id) REFERENCES lost_found_items (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_lf_claims_hotel ON lost_found_claims (hotel_id);
CREATE INDEX IF NOT EXISTS idx_lf_claims_item ON lost_found_claims (item_id);

CREATE TABLE IF NOT EXISTS guest_lost_reports (
    id BIGSERIAL PRIMARY KEY,
    hotel_id BIGINT NOT NULL,
    ref VARCHAR(60) NOT NULL,
    room_number VARCHAR(40) NOT NULL,
    guest_name VARCHAR(120) NOT NULL,
    guest_phone VARCHAR(60),
    booking_ref VARCHAR(80),
    item_name VARCHAR(200) NOT NULL,
    category VARCHAR(80) NOT NULL DEFAULT 'Other Items',
    description VARCHAR(1200) NOT NULL,
    date_lost VARCHAR(80),
    time_lost VARCHAR(60),
    last_location VARCHAR(200),
    photo_url TEXT,
    additional_info VARCHAR(1000),
    status VARCHAR(40) NOT NULL DEFAULT 'Reported',
    submitted_at VARCHAR(80) NOT NULL,
    staff_notes VARCHAR(1000),
    matched_found_item_id BIGINT,
    history_json TEXT,
    created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_guest_lost_reports_hotel FOREIGN KEY (hotel_id) REFERENCES hotels (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_lost_reports_hotel ON guest_lost_reports (hotel_id);
CREATE INDEX IF NOT EXISTS idx_lost_reports_hotel_room ON guest_lost_reports (hotel_id, room_number);

CREATE TABLE IF NOT EXISTS room_dnd_logs (
    id BIGSERIAL PRIMARY KEY,
    hotel_id BIGINT NOT NULL,
    room_number VARCHAR(40) NOT NULL,
    stay_ref VARCHAR(80),
    guest_name VARCHAR(120),
    active BOOLEAN NOT NULL,
    duration VARCHAR(120),
    instructions VARCHAR(1000),
    updated_by VARCHAR(120) NOT NULL,
    created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_room_dnd_log_hotel FOREIGN KEY (hotel_id) REFERENCES hotels (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_room_dnd_log_hotel_room ON room_dnd_logs (hotel_id, room_number, created_at);

-- 14. HIERARCHICAL SERVICE VISIBILITY & ROLE MODULE DEPENDENCIES
CREATE TABLE IF NOT EXISTS platform_services (
    service_key VARCHAR(64) PRIMARY KEY,
    display_name VARCHAR(120) NOT NULL,
    description VARCHAR(500),
    category VARCHAR(60) NOT NULL DEFAULT 'Operations',
    sort_order INTEGER NOT NULL DEFAULT 0,
    globally_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    updated_by VARCHAR(150),
    updated_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS hotel_service_permissions (
    id BIGSERIAL PRIMARY KEY,
    hotel_id BIGINT NOT NULL,
    service_key VARCHAR(64) NOT NULL,
    super_admin_allowed BOOLEAN NOT NULL DEFAULT TRUE,
    gm_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    updated_by VARCHAR(150),
    updated_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_hsp_hotel FOREIGN KEY (hotel_id) REFERENCES hotels (id) ON DELETE CASCADE,
    CONSTRAINT fk_hsp_service FOREIGN KEY (service_key) REFERENCES platform_services (service_key) ON DELETE CASCADE,
    CONSTRAINT uk_hsp_hotel_service UNIQUE (hotel_id, service_key)
);

CREATE INDEX IF NOT EXISTS idx_hsp_hotel ON hotel_service_permissions (hotel_id);
CREATE INDEX IF NOT EXISTS idx_hsp_service ON hotel_service_permissions (service_key);

CREATE TABLE IF NOT EXISTS role_service_mappings (
    id BIGSERIAL PRIMARY KEY,
    service_key VARCHAR(64) NOT NULL,
    role_name VARCHAR(40) NOT NULL,
    department_scope VARCHAR(80),
    module_key VARCHAR(80) NOT NULL,
    module_label VARCHAR(140) NOT NULL,
    route_pattern VARCHAR(200),
    CONSTRAINT fk_rsm_service FOREIGN KEY (service_key) REFERENCES platform_services (service_key) ON DELETE CASCADE,
    CONSTRAINT uk_rsm_service_role_module UNIQUE (service_key, role_name, module_key)
);

CREATE INDEX IF NOT EXISTS idx_rsm_service ON role_service_mappings (service_key);
CREATE INDEX IF NOT EXISTS idx_rsm_role ON role_service_mappings (role_name);

CREATE TABLE IF NOT EXISTS room_service_catalog (
    id UUID PRIMARY KEY,
    hotel_id BIGINT NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    category VARCHAR(16) NOT NULL,
    name VARCHAR(120) NOT NULL,
    description VARCHAR(2000) NOT NULL,
    specs VARCHAR(1000) NOT NULL,
    photos TEXT NOT NULL,
    mode VARCHAR(16) NOT NULL,
    price_minor INTEGER NOT NULL CHECK (price_minor >= 0),
    free_uses INTEGER NOT NULL CHECK (free_uses >= 0),
    cycle VARCHAR(8) NOT NULL,
    active BOOLEAN NOT NULL,
    archived BOOLEAN NOT NULL DEFAULT FALSE
);
CREATE INDEX IF NOT EXISTS idx_room_catalog_hotel ON room_service_catalog(hotel_id);
ALTER TABLE rooms ADD COLUMN IF NOT EXISTS room_service_stay_id UUID;
ALTER TABLE room_service_requests ADD COLUMN IF NOT EXISTS catalog_service_id UUID;
ALTER TABLE room_service_requests ADD COLUMN IF NOT EXISTS billing_stay_id UUID;
ALTER TABLE room_service_requests ADD COLUMN IF NOT EXISTS usage_day DATE;
ALTER TABLE room_service_requests ADD COLUMN IF NOT EXISTS charge_minor INTEGER NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS idx_room_service_usage ON room_service_requests(hotel_id, billing_stay_id, catalog_service_id, usage_day);

-- 15. Persistent, individually revocable guest portal sessions
CREATE TABLE IF NOT EXISTS guest_portal_sessions (
    jti VARCHAR(36) PRIMARY KEY,
    hotel_id BIGINT NOT NULL,
    room_number VARCHAR(40) NOT NULL,
    stay_ref VARCHAR(80) NOT NULL,
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
    revoked_at TIMESTAMP WITH TIME ZONE
);
CREATE INDEX IF NOT EXISTS idx_guest_portal_sessions_stay
    ON guest_portal_sessions (hotel_id, room_number, stay_ref);

-- 16. HOTEL SPA CONFIGS (Catalog initialization & version tracking)
CREATE TABLE IF NOT EXISTS hotel_spa_configs (
    id BIGSERIAL PRIMARY KEY,
    hotel_id BIGINT NOT NULL UNIQUE,
    catalog_seeded BOOLEAN NOT NULL DEFAULT FALSE,
    catalog_version BIGINT NOT NULL DEFAULT 1,
    categories_json TEXT,
    updated_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_hotel_spa_configs_hotel FOREIGN KEY (hotel_id) REFERENCES hotels (id) ON DELETE CASCADE
);

ALTER TABLE hotel_spa_configs ADD COLUMN IF NOT EXISTS categories_json TEXT;

-- 17. SPA SERVICES (Hotel-Scoped Treatments with Uniform or Room-Type-Specific Pricing)
CREATE TABLE IF NOT EXISTS spa_services (
    id BIGSERIAL PRIMARY KEY,
    hotel_id BIGINT NOT NULL,
    source_key VARCHAR(64),
    name VARCHAR(150) NOT NULL,
    category VARCHAR(80) NOT NULL,
    duration_label VARCHAR(40) NOT NULL,
    duration_mins INTEGER NOT NULL DEFAULT 60,
    description VARCHAR(1000),
    image_url VARCHAR(500),
    pricing_mode VARCHAR(32) NOT NULL DEFAULT 'UNIFORM',
    uniform_price NUMERIC(12, 2) NOT NULL,
    uniform_couple_price NUMERIC(12, 2) NOT NULL DEFAULT 0,
    supports_couple BOOLEAN NOT NULL DEFAULT TRUE,
    available BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_spa_services_hotel FOREIGN KEY (hotel_id) REFERENCES hotels (id) ON DELETE CASCADE,
    CONSTRAINT uk_spa_service_hotel_source UNIQUE (hotel_id, source_key),
    CONSTRAINT chk_spa_pricing_mode CHECK (pricing_mode IN ('UNIFORM', 'ROOM_TYPE_SPECIFIC'))
);

CREATE INDEX IF NOT EXISTS idx_spa_services_hotel ON spa_services (hotel_id);
CREATE INDEX IF NOT EXISTS idx_spa_services_hotel_avail ON spa_services (hotel_id, available);

-- 18. SPA SERVICE ROOM TYPE PRICES (Case 2 Custom Add-on Pricing per Room Type)
CREATE TABLE IF NOT EXISTS spa_service_room_prices (
    id BIGSERIAL PRIMARY KEY,
    spa_service_id BIGINT NOT NULL,
    room_type VARCHAR(100) NOT NULL,
    normalized_room_type VARCHAR(100) NOT NULL,
    single_price NUMERIC(12, 2) NOT NULL,
    couple_price NUMERIC(12, 2) NOT NULL DEFAULT 0,
    active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_spa_room_prices_service FOREIGN KEY (spa_service_id) REFERENCES spa_services (id) ON DELETE CASCADE,
    CONSTRAINT uk_spa_room_price_type UNIQUE (spa_service_id, normalized_room_type)
);

CREATE INDEX IF NOT EXISTS idx_spa_room_prices_service ON spa_service_room_prices (spa_service_id);

-- 19. DISHES (In-Room Dining Menu Catalog)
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

-- 20. GUEST SERVICE CHARGES (Folio Ledger Charges)
CREATE TABLE IF NOT EXISTS guest_service_charges (
    id BIGSERIAL PRIMARY KEY,
    hotel_id BIGINT NOT NULL,
    room_number VARCHAR(40) NOT NULL,
    stay_ref VARCHAR(80),
    reference VARCHAR(60),
    label VARCHAR(240) NOT NULL,
    amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
    created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_guest_svc_charges_hotel FOREIGN KEY (hotel_id) REFERENCES hotels (id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_guest_svc_charges_stay ON guest_service_charges (hotel_id, room_number, stay_ref);

-- 21. MAINTENANCE ISSUES (Engineering & Technical Support Tickets)
CREATE TABLE IF NOT EXISTS maintenance_issues (
    id BIGSERIAL PRIMARY KEY,
    hotel_id BIGINT NOT NULL,
    room_number VARCHAR(40) NOT NULL,
    stay_ref VARCHAR(80),
    guest_name VARCHAR(120),
    guest_email VARCHAR(160),
    guest_phone VARCHAR(60),
    issue_ref VARCHAR(60) NOT NULL,
    category VARCHAR(100) NOT NULL,
    subcategory VARCHAR(120),
    title VARCHAR(240) NOT NULL,
    description VARCHAR(2000) NOT NULL,
    priority VARCHAR(20) NOT NULL DEFAULT 'normal',
    photo_url TEXT,
    status VARCHAR(40) NOT NULL DEFAULT 'Unassigned',
    assignee_id BIGINT,
    assignee_employee_code VARCHAR(40),
    assignee_name VARCHAR(120),
    timeline_json TEXT,
    active_for_guest BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_maint_issues_hotel FOREIGN KEY (hotel_id) REFERENCES hotels (id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_maint_issues_hotel_room ON maintenance_issues (hotel_id, room_number);
CREATE INDEX IF NOT EXISTS idx_maint_issues_stay_active ON maintenance_issues (hotel_id, room_number, stay_ref, active_for_guest);
CREATE INDEX IF NOT EXISTS idx_maint_issues_assignee ON maintenance_issues (hotel_id, assignee_id);
CREATE INDEX IF NOT EXISTS idx_maint_issues_ref ON maintenance_issues (hotel_id, issue_ref);
ALTER TABLE room_service_requests ADD COLUMN IF NOT EXISTS folio_posted BOOLEAN NOT NULL DEFAULT FALSE;
