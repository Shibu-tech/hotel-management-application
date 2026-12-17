-- ==============================================================================
-- Migration V10: Hierarchical Multi-Tenant Service Visibility & Role Dependencies
-- Non-destructive, idempotent SQL migration for PostgreSQL 16+ (Neon / Local)
-- ==============================================================================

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

-- Seed canonical 10 Master Services idempotently
INSERT INTO platform_services (service_key, display_name, description, category, sort_order, globally_enabled)
VALUES
    ('EVENT_CELEBRATION', 'Event Celebration', 'Banquets, weddings, galas, and custom celebration bookings across Guest Portal and hotel planning teams.', 'Celebrations & Events', 1, TRUE),
    ('ROOM_SERVICE', 'Room Service', 'In-room celebrations, housekeeping room-service requests, and linen/towel refresh workflows.', 'Room Experience', 2, TRUE),
    ('DINING', 'Dining', 'In-room gourmet dining ordering, kitchen menu catalog, and Food & Beverages fulfillment pipeline.', 'Culinary', 3, TRUE),
    ('MAINTENANCE', 'Maintenance & Technical Support', 'Guest issue reporting and Engineering / Maintenance dispatch & repair queues.', 'Engineering', 4, TRUE),
    ('SPA', 'Spa', 'Wellness therapies, medical/therapy dispatch, concierge bookings, and spa staff schedules.', 'Wellness & Spa', 5, TRUE),
    ('FRONT_DESK_REQUEST', 'Front Desk Request', 'Direct Front Desk service tickets, guest messaging, custom request categories, and GM escalations.', 'Front Office', 6, TRUE),
    ('REMINDER', 'Reminder', 'Guest wake-up calls, transfers, scheduled alarms, and Front Desk reminder notifications.', 'Front Office', 7, TRUE),
    ('DND', 'Do Not Disturb (DND)', 'Live bidirectional guest privacy DND controls synchronized with Front Desk Rooms.', 'Room Experience', 8, TRUE),
    ('LOST_AND_FOUND', 'Lost and Found', 'Missing item reports, found item catalog, verification claims, and Front Desk custody workflows.', 'Custody & Desk', 9, TRUE)
ON CONFLICT (service_key) DO NOTHING;

-- Backfill hotel_service_permissions for every existing hotel idempotently
INSERT INTO hotel_service_permissions (hotel_id, service_key, super_admin_allowed, gm_enabled, updated_by)
SELECT h.id, ps.service_key, TRUE, TRUE, 'Migration V10'
FROM hotels h
CROSS JOIN platform_services ps
ON CONFLICT (hotel_id, service_key) DO NOTHING;

-- Seed canonical Role-to-Service Dependency Mappings idempotently
INSERT INTO role_service_mappings (service_key, role_name, department_scope, module_key, module_label, route_pattern)
VALUES
    ('EVENT_CELEBRATION', 'GUEST', NULL, 'guest_events_celebrations', 'Events & Celebrations Catalog', '/guest/services/events_celebrations'),
    ('EVENT_CELEBRATION', 'GENERAL_MANAGER', NULL, 'gm_events_config', 'Events & Celebrations Configuration', '/gm/dual-sla#events'),
    ('EVENT_CELEBRATION', 'SUPERVISOR', 'Food & Beverages', 'sup_fnb_events', 'Banquet & Event Catering Tasks', '/supervisor/queue'),
    ('EVENT_CELEBRATION', 'FULFILLER', 'Food & Beverages', 'ful_fnb_events', 'Event & Celebration Execution', '/fulfiller/tasks'),

    ('ROOM_SERVICE', 'GUEST', NULL, 'guest_room_service', 'Room Celebration & Care', '/api/guest-auth/room-service/**'),
    ('ROOM_SERVICE', 'FRONT_DESK', NULL, 'fd_guest_cleaning_requests', 'On Guest Request Cleaning Filter', '/front-desk/rooms#guest_request'),
    ('ROOM_SERVICE', 'SUPERVISOR', 'Housekeeping', 'sup_hk_room_service', 'Housekeeping Service & Celebration Queue', '/api/hotels/*/room-service/**'),
    ('ROOM_SERVICE', 'FULFILLER', 'Housekeeping', 'ful_hk_tasks', 'Housekeeping Task Fulfillment', '/fulfiller/tasks'),

    ('DINING', 'GUEST', NULL, 'guest_dining', 'In-Room Dining & Menu', '/api/guest-auth/orders/**'),
    ('DINING', 'GENERAL_MANAGER', NULL, 'gm_dining_menu', 'Dining & Kitchen Menu Management', '/api/hotels/*/dishes/**'),
    ('DINING', 'SUPERVISOR', 'Food & Beverages', 'sup_fnb_orders', 'F&B Menu & Live Orders', '/api/hotels/*/orders/**'),
    ('DINING', 'FULFILLER', 'Food & Beverages', 'ful_fnb_tasks', 'Kitchen & Delivery Fulfillment', '/fulfiller/tasks'),

    ('MAINTENANCE', 'GUEST', NULL, 'guest_maintenance', 'Maintenance & Technical Support', '/api/guest-auth/maintenance-issues/**'),
    ('MAINTENANCE', 'SUPERVISOR', 'Maintenance & Engineering', 'sup_maint_queue', 'Maintenance Issue Dispatch', '/api/hotels/*/maintenance-issues/**'),
    ('MAINTENANCE', 'FULFILLER', 'Maintenance & Engineering', 'ful_maint_tasks', 'Engineering Repair Queue', '/fulfiller/tasks'),

    ('SPA', 'GUEST', NULL, 'guest_spa', 'Spa, Concierge & Recreation', '/guest/services/spa'),
    ('SPA', 'SUPERVISOR', 'Wellness', 'sup_wellness_queue', 'Spa & Medical/Therapy Dispatch', '/supervisor/medical_therapy'),
    ('SPA', 'FULFILLER', 'Wellness', 'ful_wellness_tasks', 'Wellness & Spa Treatment Queue', '/fulfiller/tasks'),

    ('FRONT_DESK_REQUEST', 'GUEST', NULL, 'guest_front_desk_requests', 'Front Desk Requests & Messaging', '/api/guest-auth/front-desk-requests/**'),
    ('FRONT_DESK_REQUEST', 'FRONT_DESK', NULL, 'fd_requests_tab', 'Front Desk Requests Module', '/api/hotels/*/front-desk-requests/**'),
    ('FRONT_DESK_REQUEST', 'GENERAL_MANAGER', NULL, 'gm_escalations', 'GM Escalated Guest Requests', '/gm/escalations'),

    ('REMINDER', 'GUEST', NULL, 'guest_reminders', 'Reminders & Wake-Up Calls', '/api/guest-reminders/**'),
    ('REMINDER', 'FRONT_DESK', NULL, 'fd_reminders_tab', 'Front Desk Alarms & Reminders', '/api/hotels/*/reminders/**'),

    ('DND', 'GUEST', NULL, 'guest_dnd', 'Guest Do Not Disturb Control', '/api/guest-auth/dnd'),
    ('DND', 'FRONT_DESK', NULL, 'fd_room_dnd', 'Front Desk DND Filter & Controls', '/api/hotels/*/rooms/*/dnd'),

    ('LOST_AND_FOUND', 'GUEST', NULL, 'guest_lost_found', 'Lost & Found Portal', '/api/guest-lost-found/**'),
    ('LOST_AND_FOUND', 'FRONT_DESK', NULL, 'fd_lost_found_tab', 'Front Desk Lost & Found Custody', '/api/hotels/*/lost-found/**')
ON CONFLICT (service_key, role_name, module_key) DO NOTHING;

-- Migrate legacy ROOM_CELEBRATION hotel toggles to ROOM_SERVICE before cleanup
INSERT INTO hotel_service_permissions (hotel_id, service_key, super_admin_allowed, gm_enabled, updated_by)
SELECT hotel_id, 'ROOM_SERVICE', super_admin_allowed, gm_enabled, updated_by
FROM hotel_service_permissions
WHERE service_key = 'ROOM_CELEBRATION'
ON CONFLICT (hotel_id, service_key) DO NOTHING;

-- Cleanup legacy FOLIO_EXPRESS_CHECKOUT and ROOM_CELEBRATION rows
DELETE FROM role_service_mappings WHERE service_key IN ('FOLIO_EXPRESS_CHECKOUT', 'ROOM_CELEBRATION');
DELETE FROM hotel_service_permissions WHERE service_key IN ('FOLIO_EXPRESS_CHECKOUT', 'ROOM_CELEBRATION');
DELETE FROM platform_services WHERE service_key IN ('FOLIO_EXPRESS_CHECKOUT', 'ROOM_CELEBRATION');
