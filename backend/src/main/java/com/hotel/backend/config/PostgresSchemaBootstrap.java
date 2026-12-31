package com.hotel.backend.config;

import com.hotel.backend.service.StayDurationHelper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.BeansException;
import org.springframework.beans.factory.config.BeanPostProcessor;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;

import javax.sql.DataSource;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.Statement;

/**
 * Guarantees idempotent PostgreSQL schema migrations (departments, room_types,
 * guest_id_types, room_service_requests, dishes, guest_orders, and stay/ID columns on rooms)
 * run BEFORE Hibernate validates entities, even when cloud hosts override
 * spring.sql.init.mode=never or start against a branch missing newer tables/columns.
 * Skips H2 test databases.
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE)
public class PostgresSchemaBootstrap implements BeanPostProcessor {

    private static final Logger log = LoggerFactory.getLogger(PostgresSchemaBootstrap.class);
    private volatile boolean initialized = false;

    @Override
    public Object postProcessAfterInitialization(Object bean, String beanName) throws BeansException {
        if (bean instanceof DataSource dataSource && !initialized) {
            synchronized (this) {
                if (!initialized) {
                    applyPostgresMigrations(dataSource);
                    initialized = true;
                }
            }
        }
        return bean;
    }

    private void applyPostgresMigrations(DataSource dataSource) {
        try (Connection conn = dataSource.getConnection()) {
            String product = conn.getMetaData().getDatabaseProductName();
            if (product == null || !product.toLowerCase().contains("postgres")) {
                return;
            }
            try (Statement st = conn.createStatement()) {
                // Base core tables (needed when booting against a completely fresh empty PostgreSQL database)
                st.execute("""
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
                        )
                        """);
                st.execute("CREATE UNIQUE INDEX IF NOT EXISTS idx_hotel_slug ON hotels (slug)");

                // V1 columns & departments
                st.execute("ALTER TABLE hotels ADD COLUMN IF NOT EXISTS contact_email VARCHAR(150)");
                st.execute("ALTER TABLE hotels ADD COLUMN IF NOT EXISTS contact_phone VARCHAR(40)");
                st.execute("ALTER TABLE hotels ADD COLUMN IF NOT EXISTS address VARCHAR(255)");
                st.execute("ALTER TABLE hotels ADD COLUMN IF NOT EXISTS fd_categories_seeded BOOLEAN NOT NULL DEFAULT FALSE");
                st.execute("ALTER TABLE hotels ADD COLUMN IF NOT EXISTS enabled_staff_roles VARCHAR(120) DEFAULT 'FRONT_DESK,SUPERVISOR,FULFILLER'");
                st.execute("ALTER TABLE hotels ADD COLUMN IF NOT EXISTS notification_sound_id VARCHAR(80) NOT NULL DEFAULT 'chime'");
                st.execute("ALTER TABLE hotels ADD COLUMN IF NOT EXISTS custom_sound_url VARCHAR(255)");
                st.execute("ALTER TABLE hotels ADD COLUMN IF NOT EXISTS custom_sound_name VARCHAR(160)");

                st.execute("""
                        CREATE TABLE IF NOT EXISTS departments (
                            id BIGSERIAL PRIMARY KEY,
                            hotel_id BIGINT NOT NULL,
                            name VARCHAR(100) NOT NULL,
                            active BOOLEAN NOT NULL DEFAULT TRUE,
                            created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
                            updated_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
                            CONSTRAINT fk_departments_hotel FOREIGN KEY (hotel_id) REFERENCES hotels (id) ON DELETE CASCADE,
                            CONSTRAINT uk_department_hotel_name UNIQUE (hotel_id, name)
                        )
                        """);
                st.execute("CREATE INDEX IF NOT EXISTS idx_department_hotel ON departments (hotel_id)");

                st.execute("""
                        CREATE TABLE IF NOT EXISTS users (
                            id BIGSERIAL PRIMARY KEY,
                            email VARCHAR(150) NOT NULL,
                            password VARCHAR(255) NOT NULL,
                            full_name VARCHAR(120) NOT NULL,
                            role VARCHAR(32) NOT NULL,
                            employee_code VARCHAR(40),
                            active BOOLEAN NOT NULL DEFAULT TRUE,
                            gender VARCHAR(20),
                            duty_status VARCHAR(24) NOT NULL DEFAULT 'ON_DUTY',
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
                        )
                        """);
                st.execute("CREATE UNIQUE INDEX IF NOT EXISTS idx_user_email ON users (email)");
                st.execute("CREATE INDEX IF NOT EXISTS idx_user_hotel_id ON users (hotel_id)");
                st.execute("CREATE INDEX IF NOT EXISTS idx_user_role ON users (role)");

                st.execute("""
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
                        )
                        """);
                st.execute("CREATE INDEX IF NOT EXISTS idx_floor_hotel ON floors (hotel_id)");

                st.execute("""
                        CREATE TABLE IF NOT EXISTS rooms (
                            id BIGSERIAL PRIMARY KEY,
                            room_number VARCHAR(40) NOT NULL,
                            floor INTEGER NOT NULL,
                            type_tag VARCHAR(40),
                            type_full VARCHAR(100),
                            badge_status VARCHAR(60),
                            readiness VARCHAR(60) NOT NULL DEFAULT 'ready',
                            maintenance_readiness VARCHAR(40) NOT NULL DEFAULT 'ready',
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
                            room_service_stay_id UUID,
                            hotel_id BIGINT NOT NULL,
                            created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
                            updated_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
                            CONSTRAINT fk_rooms_hotel FOREIGN KEY (hotel_id) REFERENCES hotels (id) ON DELETE CASCADE,
                            CONSTRAINT uk_hotel_room_number UNIQUE (hotel_id, room_number)
                        )
                        """);
                st.execute("CREATE INDEX IF NOT EXISTS idx_room_hotel_floor ON rooms (hotel_id, floor)");

                st.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS employee_code VARCHAR(40)");
                st.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS department_id BIGINT");
                st.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS gender VARCHAR(20)");
                st.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS duty_status VARCHAR(24) NOT NULL DEFAULT 'ON_DUTY'");
                st.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN NOT NULL DEFAULT FALSE");
                st.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS failed_login_attempts INTEGER NOT NULL DEFAULT 0");
                st.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS locked_until TIMESTAMP WITHOUT TIME ZONE");
                st.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS token_version BIGINT NOT NULL DEFAULT 0");
                st.execute("""
                        DO $$
                        BEGIN
                            IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_users_department') THEN
                                ALTER TABLE users ADD CONSTRAINT fk_users_department
                                    FOREIGN KEY (department_id) REFERENCES departments (id) ON DELETE SET NULL;
                            END IF;
                        END $$
                        """);
                st.execute("CREATE INDEX IF NOT EXISTS idx_user_department_id ON users (department_id)");
                st.execute("CREATE INDEX IF NOT EXISTS idx_user_employee_code ON users (employee_code)");

                // V2 room_types
                st.execute("""
                        CREATE TABLE IF NOT EXISTS room_types (
                            id BIGSERIAL PRIMARY KEY,
                            hotel_id BIGINT NOT NULL,
                            tag VARCHAR(20) NOT NULL,
                            name VARCHAR(100) NOT NULL,
                            price NUMERIC(12, 2) NOT NULL DEFAULT 0,
                            max_guests INTEGER,
                            created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
                            updated_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
                            CONSTRAINT fk_room_types_hotel FOREIGN KEY (hotel_id) REFERENCES hotels (id) ON DELETE CASCADE,
                            CONSTRAINT uk_room_type_hotel_tag UNIQUE (hotel_id, tag)
                        )
                        """);
                st.execute("CREATE INDEX IF NOT EXISTS idx_room_type_hotel ON room_types (hotel_id)");
                st.execute("ALTER TABLE room_types ADD COLUMN IF NOT EXISTS max_guests INTEGER");

                st.execute("""
                        INSERT INTO room_types (hotel_id, tag, name, price)
                        SELECT DISTINCT ON (r.hotel_id, UPPER(r.type_tag))
                               r.hotel_id,
                               UPPER(r.type_tag),
                               COALESCE(NULLIF(TRIM(r.type_full), ''), UPPER(r.type_tag)),
                               0
                        FROM rooms r
                        WHERE r.type_tag IS NOT NULL AND TRIM(r.type_tag) <> ''
                        ORDER BY r.hotel_id, UPPER(r.type_tag), r.type_full
                        ON CONFLICT (hotel_id, tag) DO NOTHING
                        """);

                // V3 guest_id_types & rooms stay/ID/early-check-in columns
                st.execute("""
                        CREATE TABLE IF NOT EXISTS guest_id_types (
                            id BIGSERIAL PRIMARY KEY,
                            hotel_id BIGINT NOT NULL,
                            name VARCHAR(80) NOT NULL,
                            created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
                            CONSTRAINT fk_guest_id_types_hotel FOREIGN KEY (hotel_id) REFERENCES hotels (id) ON DELETE CASCADE,
                            CONSTRAINT uk_guest_id_type_hotel_name UNIQUE (hotel_id, name)
                        )
                        """);
                st.execute("CREATE INDEX IF NOT EXISTS idx_guest_id_type_hotel ON guest_id_types (hotel_id)");

                st.execute("ALTER TABLE rooms ADD COLUMN IF NOT EXISTS id_doc_type VARCHAR(80)");
                st.execute("ALTER TABLE rooms ADD COLUMN IF NOT EXISTS id_doc_number VARCHAR(100)");
                st.execute("ALTER TABLE rooms ADD COLUMN IF NOT EXISTS id_verified BOOLEAN NOT NULL DEFAULT FALSE");
                st.execute("ALTER TABLE rooms ADD COLUMN IF NOT EXISTS early_check_in BOOLEAN NOT NULL DEFAULT FALSE");
                st.execute(
                        "ALTER TABLE rooms ADD COLUMN IF NOT EXISTS early_check_in_fee NUMERIC(12, 2) NOT NULL DEFAULT 0");
                st.execute("ALTER TABLE rooms ADD COLUMN IF NOT EXISTS dnd_duration VARCHAR(120)");
                st.execute("ALTER TABLE rooms ADD COLUMN IF NOT EXISTS dnd_until TIMESTAMP WITH TIME ZONE");
                st.execute("CREATE INDEX IF NOT EXISTS idx_rooms_dnd_until ON rooms (dnd_until) WHERE dnd = TRUE AND dnd_until IS NOT NULL");
                st.execute("ALTER TABLE rooms ADD COLUMN IF NOT EXISTS dnd_instructions VARCHAR(1000)");
                st.execute("""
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
                        )
                        """);
                st.execute("CREATE INDEX IF NOT EXISTS idx_room_dnd_log_hotel_room ON room_dnd_logs (hotel_id, room_number, created_at)");
                st.execute("UPDATE rooms SET cleaning_category = 'checkout' WHERE cleaning_category = 'post_departure'");
                st.execute("UPDATE rooms SET cleaning_category = NULL, cleaner_assigned = NULL WHERE (occupied = TRUE OR LOWER(readiness) = 'ready') AND cleaning_category IN ('post_departure', 'checkout')");
                st.execute("UPDATE rooms SET cleaning_category = NULL, cleaner_assigned = NULL WHERE occupied = FALSE AND cleaning_category = 'guest_request'");

                // V13 Android/FCM device tokens for background push notifications
                st.execute("""
                        CREATE TABLE IF NOT EXISTS user_device_tokens (
                            id BIGSERIAL PRIMARY KEY,
                            user_id BIGINT NOT NULL,
                            hotel_id BIGINT,
                            fcm_token VARCHAR(512) NOT NULL UNIQUE,
                            platform VARCHAR(30) NOT NULL DEFAULT 'android',
                            created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
                            updated_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
                            CONSTRAINT fk_device_tokens_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
                        )
                        """);
                st.execute("CREATE INDEX IF NOT EXISTS idx_device_tokens_user ON user_device_tokens (user_id)");
                st.execute("CREATE INDEX IF NOT EXISTS idx_device_tokens_hotel ON user_device_tokens (hotel_id)");

                st.execute("""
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
                        )
                        """);
                st.execute("CREATE INDEX IF NOT EXISTS idx_room_reservations_hotel_room ON room_reservations (hotel_id, room_number, status)");
                st.execute("CREATE INDEX IF NOT EXISTS idx_room_reservations_hotel_status ON room_reservations (hotel_id, status)");

                st.execute("""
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
                        )
                        """);
                st.execute("CREATE INDEX IF NOT EXISTS idx_folio_payments_hotel_room ON folio_payments (hotel_id, room_number)");
                st.execute("CREATE INDEX IF NOT EXISTS idx_folio_payments_stay_ref ON folio_payments (hotel_id, stay_ref)");

                // V10 hierarchical multi-tenant service visibility tables
                st.execute("""
                        CREATE TABLE IF NOT EXISTS platform_services (
                            service_key VARCHAR(64) PRIMARY KEY,
                            display_name VARCHAR(120) NOT NULL,
                            description VARCHAR(500),
                            category VARCHAR(60) NOT NULL DEFAULT 'Operations',
                            sort_order INTEGER NOT NULL DEFAULT 0,
                            globally_enabled BOOLEAN NOT NULL DEFAULT TRUE,
                            updated_by VARCHAR(150),
                            updated_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP
                        )
                        """);
                st.execute("""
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
                        )
                        """);
                st.execute("CREATE INDEX IF NOT EXISTS idx_hsp_hotel ON hotel_service_permissions (hotel_id)");
                st.execute("CREATE INDEX IF NOT EXISTS idx_hsp_service ON hotel_service_permissions (service_key)");
                st.execute("""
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
                        )
                        """);
                st.execute("CREATE INDEX IF NOT EXISTS idx_rsm_service ON role_service_mappings (service_key)");
                st.execute("CREATE INDEX IF NOT EXISTS idx_rsm_role ON role_service_mappings (role_name)");
                st.execute("DELETE FROM role_service_mappings WHERE service_key IN ('FOLIO_EXPRESS_CHECKOUT', 'ROOM_CELEBRATION')");
                st.execute("DELETE FROM hotel_service_permissions WHERE service_key IN ('FOLIO_EXPRESS_CHECKOUT', 'ROOM_CELEBRATION')");
                st.execute("DELETE FROM platform_services WHERE service_key IN ('FOLIO_EXPRESS_CHECKOUT', 'ROOM_CELEBRATION')");

                st.execute("""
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
                        )
                        """);
                st.execute("CREATE INDEX IF NOT EXISTS idx_room_service_stay ON room_service_requests(hotel_id, room_number, stay_ref)");
                st.execute("CREATE INDEX IF NOT EXISTS idx_room_service_department ON room_service_requests(hotel_id, department_id, created_at)");

                st.execute("""
                        CREATE TABLE IF NOT EXISTS guest_portal_sessions (
                            jti VARCHAR(36) PRIMARY KEY,
                            hotel_id BIGINT NOT NULL,
                            room_number VARCHAR(40) NOT NULL,
                            stay_ref VARCHAR(80) NOT NULL,
                            expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
                            revoked_at TIMESTAMP WITH TIME ZONE
                        )
                        """);
                st.execute("CREATE INDEX IF NOT EXISTS idx_guest_portal_sessions_stay ON guest_portal_sessions (hotel_id, room_number, stay_ref)");

                st.execute("""
                        CREATE TABLE IF NOT EXISTS room_service_events (
                            request_id UUID NOT NULL REFERENCES room_service_requests(id) ON DELETE CASCADE,
                            event_order INTEGER NOT NULL,
                            event_status VARCHAR(24) NOT NULL,
                            event_time TIMESTAMP WITH TIME ZONE NOT NULL,
                            actor VARCHAR(120) NOT NULL,
                            note VARCHAR(500),
                            PRIMARY KEY (request_id, event_order)
                        )
                        """);

                st.execute("""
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
                        )
                        """);
                st.execute("CREATE INDEX IF NOT EXISTS idx_dishes_hotel_id ON dishes (hotel_id)");
                st.execute("CREATE INDEX IF NOT EXISTS idx_dishes_hotel_category ON dishes (hotel_id, category)");
                st.execute("CREATE INDEX IF NOT EXISTS idx_dishes_hotel_available ON dishes (hotel_id, is_available)");

                st.execute("""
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
                        )
                        """);
                st.execute("CREATE INDEX IF NOT EXISTS idx_guest_orders_hotel_room ON guest_orders (hotel_id, room_number)");
                st.execute("CREATE INDEX IF NOT EXISTS idx_guest_orders_stay_active ON guest_orders (hotel_id, room_number, stay_ref, active_for_guest)");
                st.execute("CREATE INDEX IF NOT EXISTS idx_guest_orders_ref ON guest_orders (hotel_id, order_ref)");

                st.execute("""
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
                        )
                        """);
                st.execute("CREATE INDEX IF NOT EXISTS idx_guest_svc_charges_stay ON guest_service_charges (hotel_id, room_number, stay_ref)");

                st.execute("""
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
                        )
                        """);
                st.execute("CREATE INDEX IF NOT EXISTS idx_maint_issues_hotel_room ON maintenance_issues (hotel_id, room_number)");
                st.execute("CREATE INDEX IF NOT EXISTS idx_maint_issues_stay_active ON maintenance_issues (hotel_id, room_number, stay_ref, active_for_guest)");
                st.execute("CREATE INDEX IF NOT EXISTS idx_maint_issues_assignee ON maintenance_issues (hotel_id, assignee_id)");
                st.execute("CREATE INDEX IF NOT EXISTS idx_maint_issues_ref ON maintenance_issues (hotel_id, issue_ref)");

                // Hierarchical role policies (Super Admin -> GM, GM -> Front Desk / Supervisor / Fulfiller)
                st.execute("""
                        CREATE TABLE IF NOT EXISTS role_policies (
                            id BIGSERIAL PRIMARY KEY,
                            hotel_id BIGINT NULL,
                            target_role VARCHAR(32) NOT NULL,
                            department_name VARCHAR(100) NULL,
                            title VARCHAR(200) NOT NULL,
                            content_html TEXT NOT NULL,
                            sort_order INT NOT NULL DEFAULT 0,
                            published BOOLEAN NOT NULL DEFAULT TRUE,
                            created_by_name VARCHAR(120),
                            created_by_role VARCHAR(32),
                            created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
                            updated_at TIMESTAMP WITHOUT TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
                            CONSTRAINT fk_role_policies_hotel FOREIGN KEY (hotel_id) REFERENCES hotels (id) ON DELETE CASCADE
                        )
                        """);
                st.execute("CREATE INDEX IF NOT EXISTS idx_role_policies_hotel_role ON role_policies (hotel_id, target_role)");
                st.execute("CREATE INDEX IF NOT EXISTS idx_role_policies_target_role ON role_policies (target_role)");

                st.execute("""
                        UPDATE rooms r
                        SET maintenance_readiness = COALESCE((
                            SELECT CASE
                                WHEN BOOL_OR(LOWER(mi.status) = 'in progress') THEN 'cleaning'
                                WHEN BOOL_OR(LOWER(mi.status) = 'awaiting inspection') THEN 'inspection_pending'
                                ELSE 'dirty'
                            END
                            FROM maintenance_issues mi
                            WHERE mi.hotel_id = r.hotel_id
                              AND mi.room_number = r.room_number
                              AND LOWER(mi.status) NOT IN ('completed', 'cancelled')
                        ), 'ready')
                        """);

                st.execute("""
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
                        )
                        """);
                st.execute("CREATE INDEX IF NOT EXISTS idx_vip_guests_hotel_status ON vip_guests (hotel_id, status)");
                st.execute("CREATE INDEX IF NOT EXISTS idx_vip_guests_hotel_room ON vip_guests (hotel_id, room_number)");
                st.execute("CREATE INDEX IF NOT EXISTS idx_vip_guests_stay_ref ON vip_guests (hotel_id, stay_ref)");

                st.execute("""
                        CREATE TABLE IF NOT EXISTS front_desk_request_categories (
                            id BIGSERIAL PRIMARY KEY,
                            hotel_id BIGINT NOT NULL,
                            name VARCHAR(100) NOT NULL,
                            created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
                            CONSTRAINT fk_fd_req_cat_hotel FOREIGN KEY (hotel_id) REFERENCES hotels (id) ON DELETE CASCADE,
                            CONSTRAINT uk_fd_req_cat_hotel_name UNIQUE (hotel_id, name)
                        )
                        """);
                st.execute("CREATE INDEX IF NOT EXISTS idx_fd_req_cat_hotel ON front_desk_request_categories (hotel_id)");

                st.execute("""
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
                            created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
                            updated_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
                            CONSTRAINT fk_fd_req_hotel FOREIGN KEY (hotel_id) REFERENCES hotels (id) ON DELETE CASCADE
                        )
                        """);
                st.execute("CREATE INDEX IF NOT EXISTS idx_fd_req_hotel_created ON front_desk_requests (hotel_id, created_at)");
                st.execute("CREATE INDEX IF NOT EXISTS idx_fd_req_stay ON front_desk_requests (hotel_id, room_number, stay_ref)");
                st.execute("CREATE INDEX IF NOT EXISTS idx_fd_req_ref ON front_desk_requests (hotel_id, request_ref)");
                st.execute("ALTER TABLE front_desk_requests ADD COLUMN IF NOT EXISTS last_reply_sender VARCHAR(24)");
                st.execute("ALTER TABLE front_desk_requests ADD COLUMN IF NOT EXISTS fd_unread BOOLEAN NOT NULL DEFAULT TRUE");
                st.execute("ALTER TABLE front_desk_requests ADD COLUMN IF NOT EXISTS guest_unread BOOLEAN NOT NULL DEFAULT FALSE");
                st.execute("ALTER TABLE front_desk_requests ADD COLUMN IF NOT EXISTS is_vip BOOLEAN NOT NULL DEFAULT FALSE");
                st.execute("ALTER TABLE front_desk_requests ADD COLUMN IF NOT EXISTS priority VARCHAR(16) NOT NULL DEFAULT 'NORMAL'");
                st.execute("ALTER TABLE front_desk_requests ADD COLUMN IF NOT EXISTS is_seen BOOLEAN NOT NULL DEFAULT FALSE");
                st.execute("UPDATE front_desk_requests SET is_seen = TRUE WHERE fd_unread = FALSE AND is_seen = FALSE");

                st.execute("""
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
                        )
                        """);
                st.execute("CREATE INDEX IF NOT EXISTS idx_fd_notif_hotel_unread ON front_desk_notifications (hotel_id, is_read, created_at)");
                st.execute("CREATE INDEX IF NOT EXISTS idx_fd_notif_req ON front_desk_notifications (hotel_id, request_id)");

                // Guest Reminders & Lost & Found tables
                st.execute("""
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
                        )
                        """);
                st.execute("ALTER TABLE guest_reminders ADD COLUMN IF NOT EXISTS requested_at_ms BIGINT");
                st.execute("ALTER TABLE guest_reminders ADD COLUMN IF NOT EXISTS alert_at_ms BIGINT");
                st.execute("ALTER TABLE guest_reminders ADD COLUMN IF NOT EXISTS alarm_fired_at_ms BIGINT");
                st.execute("CREATE INDEX IF NOT EXISTS idx_guest_reminder_hotel ON guest_reminders (hotel_id)");
                st.execute("CREATE INDEX IF NOT EXISTS idx_guest_reminder_hotel_room ON guest_reminders (hotel_id, room_number)");
                st.execute("CREATE INDEX IF NOT EXISTS idx_guest_reminder_status ON guest_reminders (hotel_id, status)");

                st.execute("""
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
                        )
                        """);
                st.execute("CREATE INDEX IF NOT EXISTS idx_lf_items_hotel ON lost_found_items (hotel_id)");
                st.execute("CREATE INDEX IF NOT EXISTS idx_lf_items_sensitive ON lost_found_items (hotel_id, sensitive)");

                st.execute("""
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
                        )
                        """);
                st.execute("CREATE INDEX IF NOT EXISTS idx_lf_claims_hotel ON lost_found_claims (hotel_id)");
                st.execute("CREATE INDEX IF NOT EXISTS idx_lf_claims_item ON lost_found_claims (item_id)");

                st.execute("""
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
                        )
                        """);
                st.execute("CREATE INDEX IF NOT EXISTS idx_lost_reports_hotel ON guest_lost_reports (hotel_id)");
                st.execute("CREATE INDEX IF NOT EXISTS idx_lost_reports_hotel_room ON guest_lost_reports (hotel_id, room_number)");

                // V17 SLA Targets & authoritative request/response/delivery timestamps
                st.execute("""
                        CREATE TABLE IF NOT EXISTS sla_targets (
                            id BIGSERIAL PRIMARY KEY,
                            hotel_id BIGINT NOT NULL,
                            department_key VARCHAR(40) NOT NULL,
                            display_name VARCHAR(80) NOT NULL,
                            response_target_seconds INTEGER NOT NULL DEFAULT 120,
                            fulfilment_target_seconds INTEGER NOT NULL DEFAULT 600,
                            goal_percent INTEGER NOT NULL DEFAULT 95,
                            updated_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
                            CONSTRAINT fk_sla_targets_hotel FOREIGN KEY (hotel_id) REFERENCES hotels (id) ON DELETE CASCADE,
                            CONSTRAINT uk_sla_targets_hotel_dept UNIQUE (hotel_id, department_key)
                        )
                        """);
                st.execute("CREATE INDEX IF NOT EXISTS idx_sla_targets_hotel ON sla_targets (hotel_id)");
                st.execute("ALTER TABLE room_service_requests ADD COLUMN IF NOT EXISTS acknowledged_at TIMESTAMP WITH TIME ZONE");
                st.execute("ALTER TABLE room_service_requests ADD COLUMN IF NOT EXISTS delivered_at TIMESTAMP WITH TIME ZONE");
                st.execute("ALTER TABLE guest_orders ADD COLUMN IF NOT EXISTS acknowledged_at TIMESTAMP WITHOUT TIME ZONE");
                st.execute("ALTER TABLE guest_orders ADD COLUMN IF NOT EXISTS delivered_at TIMESTAMP WITHOUT TIME ZONE");
                st.execute("ALTER TABLE maintenance_issues ADD COLUMN IF NOT EXISTS acknowledged_at TIMESTAMP WITHOUT TIME ZONE");
                st.execute("ALTER TABLE maintenance_issues ADD COLUMN IF NOT EXISTS delivered_at TIMESTAMP WITHOUT TIME ZONE");
                st.execute("ALTER TABLE front_desk_requests ADD COLUMN IF NOT EXISTS acknowledged_at TIMESTAMP WITHOUT TIME ZONE");
                st.execute("ALTER TABLE front_desk_requests ADD COLUMN IF NOT EXISTS delivered_at TIMESTAMP WITHOUT TIME ZONE");

                // V18 Task Escalations & Review fields
                st.execute("""
                        CREATE TABLE IF NOT EXISTS task_escalations (
                            id BIGSERIAL PRIMARY KEY,
                            hotel_id BIGINT NOT NULL,
                            source_type VARCHAR(32) NOT NULL,
                            source_id VARCHAR(80) NOT NULL,
                            task_ref VARCHAR(80) NOT NULL,
                            department VARCHAR(120) NOT NULL,
                            room_number VARCHAR(40),
                            title VARCHAR(240) NOT NULL,
                            priority VARCHAR(24) NOT NULL DEFAULT 'normal',
                            fulfiller_id BIGINT,
                            fulfiller_name VARCHAR(120),
                            blocker_reason VARCHAR(1000) NOT NULL,
                            supervisor_note VARCHAR(1000),
                            gm_note VARCHAR(1000),
                            escalated_by VARCHAR(120),
                            resolved_by VARCHAR(120),
                            photo_url TEXT,
                            status VARCHAR(32) NOT NULL DEFAULT 'PENDING',
                            reassign_decision VARCHAR(24) NOT NULL DEFAULT 'PENDING',
                            created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
                            updated_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
                            resolved_at TIMESTAMP WITHOUT TIME ZONE,
                            escalated_at TIMESTAMP WITHOUT TIME ZONE,
                            CONSTRAINT fk_task_escalations_hotel FOREIGN KEY (hotel_id) REFERENCES hotels (id) ON DELETE CASCADE
                        )
                        """);
                st.execute("CREATE INDEX IF NOT EXISTS idx_task_esc_hotel_status ON task_escalations (hotel_id, status)");
                st.execute("CREATE INDEX IF NOT EXISTS idx_task_esc_source ON task_escalations (hotel_id, source_type, source_id)");

                // V25 task_reassignment_requests
                st.execute("""
                        CREATE TABLE IF NOT EXISTS task_reassignment_requests (
                            id BIGSERIAL PRIMARY KEY,
                            hotel_id BIGINT NOT NULL,
                            source_type VARCHAR(32) NOT NULL DEFAULT 'GENERAL',
                            source_id VARCHAR(80) NOT NULL,
                            task_ref VARCHAR(80) NOT NULL,
                            task_title VARCHAR(240) NOT NULL,
                            category VARCHAR(80),
                            department VARCHAR(120) NOT NULL,
                            room_number VARCHAR(40),
                            floor_label VARCHAR(40),
                            priority VARCHAR(24) NOT NULL DEFAULT 'normal',
                            requester_id BIGINT,
                            requester_employee_code VARCHAR(40),
                            requester_name VARCHAR(120) NOT NULL,
                            reason VARCHAR(1000) NOT NULL,
                            status VARCHAR(24) NOT NULL DEFAULT 'PENDING',
                            new_assignee_id BIGINT,
                            new_assignee_code VARCHAR(40),
                            new_assignee_name VARCHAR(120),
                            supervisor_note VARCHAR(1000),
                            reviewed_by VARCHAR(120),
                            created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
                            updated_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
                            reviewed_at TIMESTAMP WITHOUT TIME ZONE,
                            CONSTRAINT fk_task_reassign_hotel FOREIGN KEY (hotel_id) REFERENCES hotels (id) ON DELETE CASCADE
                        )
                        """);
                st.execute("CREATE INDEX IF NOT EXISTS idx_task_reassign_hotel_status ON task_reassignment_requests (hotel_id, status)");
                st.execute("CREATE INDEX IF NOT EXISTS idx_task_reassign_source ON task_reassignment_requests (hotel_id, source_type, source_id)");
                st.execute("ALTER TABLE maintenance_issues ADD COLUMN IF NOT EXISTS completion_message VARCHAR(1000)");
                st.execute("ALTER TABLE maintenance_issues ADD COLUMN IF NOT EXISTS completion_photo_url TEXT");
                st.execute("ALTER TABLE maintenance_issues ADD COLUMN IF NOT EXISTS blocker_reason VARCHAR(1000)");
                st.execute("ALTER TABLE maintenance_issues ADD COLUMN IF NOT EXISTS blocker_decision VARCHAR(24)");
            }
            org.springframework.jdbc.datasource.init.ScriptUtils.executeSqlScript(conn,
                    new org.springframework.core.io.ClassPathResource("db/migration/V11__room_service_catalog.sql"));
            org.springframework.jdbc.datasource.init.ScriptUtils.executeSqlScript(conn,
                    new org.springframework.core.io.ClassPathResource("db/migration/V21__service_categories.sql"));
            org.springframework.jdbc.datasource.init.ScriptUtils.executeSqlScript(conn,
                    new org.springframework.core.io.ClassPathResource("db/migration/V19__room_service_quantity.sql"));
            org.springframework.jdbc.datasource.init.ScriptUtils.executeSqlScript(conn,
                    new org.springframework.core.io.ClassPathResource("db/migration/V20__inspection_photos.sql"));
            backfillActiveStayDurationsAndFolios(conn);
            org.springframework.jdbc.datasource.init.ScriptUtils.executeSqlScript(conn,
                    new org.springframework.core.io.ClassPathResource("db/migration/V13__room_service_folio.sql"));
            log.info("Verified PostgreSQL schema migrations and stay folio backfill for room_types, guest_id_types, rooms, room_service_requests, room_service_events, dishes, guest_orders, vip_guests, front_desk_requests, and front_desk_notifications.");
        } catch (Exception ex) {
            log.warn("Could not apply PostgreSQL schema bootstrap automatically: {}", ex.getMessage());
        }
    }

    /**
     * Repairs previously stored active stays whose duration was omitted or whose
     * folio_balance did not reflect (room_types.price * nights + early_check_in_fee).
     */
    private void backfillActiveStayDurationsAndFolios(Connection conn) {
        String selectSql = """
                SELECT r.id,
                       r.duration,
                       r.check_in_date,
                       r.check_out_date,
                       r.guests_count,
                       r.folio_balance,
                       r.early_check_in,
                       r.early_check_in_fee,
                       rt.price AS nightly_price
                FROM rooms r
                LEFT JOIN room_types rt
                  ON rt.hotel_id = r.hotel_id
                 AND UPPER(rt.tag) = UPPER(r.type_tag)
                WHERE r.occupied = TRUE
                   OR UPPER(COALESCE(r.badge_status, '')) = 'EXPECTED'
                """;
        String updateSql = "UPDATE rooms SET duration = ?, folio_balance = ? WHERE id = ?";

        try (PreparedStatement psSelect = conn.prepareStatement(selectSql);
             PreparedStatement psUpdate = conn.prepareStatement(updateSql);
             ResultSet rs = psSelect.executeQuery()) {
            int updatedCount = 0;
            while (rs.next()) {
                long roomId = rs.getLong("id");
                String rawDuration = rs.getString("duration");
                String checkIn = rs.getString("check_in_date");
                String checkOut = rs.getString("check_out_date");
                int guestsCount = rs.getInt("guests_count");
                if (rs.wasNull() || guestsCount <= 0) guestsCount = 1;

                String currentFolio = rs.getString("folio_balance");
                boolean earlyCheckIn = rs.getBoolean("early_check_in");
                BigDecimal earlyFee = rs.getBigDecimal("early_check_in_fee");
                if (earlyFee == null || !earlyCheckIn) earlyFee = BigDecimal.ZERO;
                BigDecimal nightlyPrice = rs.getBigDecimal("nightly_price");

                int nights = StayDurationHelper.resolveNights(null, rawDuration, checkIn, checkOut);
                String nextDuration = (rawDuration == null || rawDuration.isBlank()
                        || StayDurationHelper.parseNightsFromDuration(rawDuration) == null
                        || !StayDurationHelper.parseNightsFromDuration(rawDuration).equals(nights))
                        ? StayDurationHelper.formatDuration(nights, guestsCount)
                        : rawDuration;

                String nextFolio = currentFolio;
                if (nightlyPrice != null && nightlyPrice.signum() > 0) {
                    String lowerFolio = currentFolio != null ? currentFolio.toLowerCase() : "";
                    boolean explicitlySettled = lowerFolio.contains("settled") || lowerFolio.contains("house account");
                    if (!explicitlySettled) {
                        BigDecimal expectedRoomTariff = nightlyPrice.multiply(BigDecimal.valueOf(nights))
                                .setScale(2, RoundingMode.HALF_UP);
                        BigDecimal expectedTotal = expectedRoomTariff.add(earlyFee).setScale(2, RoundingMode.HALF_UP);
                        BigDecimal storedAmt = StayDurationHelper.parseMoney(currentFolio);
                        boolean partialEarlySettlement = earlyCheckIn && earlyFee.signum() > 0 && storedAmt != null
                                && (storedAmt.compareTo(earlyFee.setScale(2, RoundingMode.HALF_UP)) == 0
                                || storedAmt.compareTo(expectedRoomTariff) == 0);
                        if (!partialEarlySettlement && (storedAmt == null || storedAmt.signum() <= 0 || storedAmt.compareTo(expectedTotal) < 0)) {
                            nextFolio = StayDurationHelper.formatInr(expectedTotal);
                        }
                    }
                }

                boolean durationChanged = !java.util.Objects.equals(rawDuration, nextDuration);
                boolean folioChanged = !java.util.Objects.equals(currentFolio, nextFolio);
                if (durationChanged || folioChanged) {
                    psUpdate.setString(1, nextDuration);
                    psUpdate.setString(2, nextFolio);
                    psUpdate.setLong(3, roomId);
                    psUpdate.addBatch();
                    updatedCount++;
                }
            }
            if (updatedCount > 0) {
                psUpdate.executeBatch();
                log.info("Backfilled duration / multi-night folio balance on {} active PostgreSQL room record(s).", updatedCount);
            }
        } catch (Exception ex) {
            log.warn("Could not backfill active room durations/folios: {}", ex.getMessage());
        }
    }
}
