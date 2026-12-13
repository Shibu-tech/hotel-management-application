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
 * Guarantees idempotent PostgreSQL schema migrations (room_types, guest_id_types,
 * and stay/ID columns on rooms) run BEFORE Hibernate validates entities, even when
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
                st.execute("""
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
                st.execute("ALTER TABLE rooms ADD COLUMN IF NOT EXISTS early_check_in_fee NUMERIC(12, 2) NOT NULL DEFAULT 0");
            }
            log.info("Verified PostgreSQL schema migrations for room_types, guest_id_types, and rooms.");
        } catch (Exception ex) {
            log.warn("Could not apply PostgreSQL schema bootstrap automatically: {}", ex.getMessage());
        }
    }
}
