package com.hotel.backend.config;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.BeansException;
import org.springframework.beans.factory.config.BeanPostProcessor;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;

import javax.sql.DataSource;
import java.sql.Connection;
import java.sql.Statement;

/**
 * Guarantees idempotent PostgreSQL schema migrations (room_types,
 * guest_id_types,
 * and stay/ID columns on rooms) run BEFORE Hibernate validates entities, even
 * when
 * cloud hosts override spring.sql.init.mode=never. Skips H2 test databases.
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
                st.execute(
                        """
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
                                )
                                """);
                st.execute("CREATE INDEX IF NOT EXISTS idx_room_type_hotel ON room_types (hotel_id)");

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

                st.execute(
                        """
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
            }
            log.info("Verified PostgreSQL schema migrations for room_types, guest_id_types, rooms, room_service_requests, room_service_events, dishes, and guest_orders.");
        } catch (Exception ex) {
            log.warn("Could not apply PostgreSQL schema bootstrap automatically: {}", ex.getMessage());
        }
    }
}
