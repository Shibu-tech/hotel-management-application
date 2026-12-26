package com.hotel.backend.config;

import jakarta.annotation.PostConstruct;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.BeansException;
import org.springframework.beans.factory.config.BeanDefinition;
import org.springframework.beans.factory.config.BeanFactoryPostProcessor;
import org.springframework.beans.factory.config.ConfigurableListableBeanFactory;
import org.springframework.stereotype.Component;

import javax.sql.DataSource;
import java.sql.Connection;
import java.sql.DatabaseMetaData;
import java.sql.ResultSet;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

/**
 * Ensures PostgreSQL spa pricing tables exist before Hibernate ddl-auto=validate
 * runs entity validation at startup. When running against fresh H2 create-drop tests
 * (before the hotels table exists), Hibernate creates all tables automatically.
 */
@Component
public class SpaSchemaInitializer implements BeanFactoryPostProcessor {

    @Override
    public void postProcessBeanFactory(ConfigurableListableBeanFactory beanFactory) throws BeansException {
        if (beanFactory.containsBeanDefinition("entityManagerFactory")) {
            BeanDefinition emfDef = beanFactory.getBeanDefinition("entityManagerFactory");
            List<String> deps = emfDef.getDependsOn() != null
                    ? new ArrayList<>(Arrays.asList(emfDef.getDependsOn()))
                    : new ArrayList<>();
            if (!deps.contains("spaSchemaMigrator")) {
                deps.add("spaSchemaMigrator");
                emfDef.setDependsOn(deps.toArray(new String[0]));
            }
        }
    }

    @Component("spaSchemaMigrator")
    public static class SpaSchemaMigrator {

        private static final Logger log = LoggerFactory.getLogger(SpaSchemaMigrator.class);
        private final DataSource dataSource;

        public SpaSchemaMigrator(DataSource dataSource) {
            this.dataSource = dataSource;
        }

        @PostConstruct
        public void ensureSpaTables() {
            try (Connection conn = dataSource.getConnection()) {
                if (!tableExists(conn, "hotels")) {
                    return;
                }
                try (Statement st = conn.createStatement()) {
                    if (tableExists(conn, "users")) {
                        st.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS gender VARCHAR(20)");
                        st.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS duty_status VARCHAR(24) NOT NULL DEFAULT 'ON_DUTY'");
                    }
                    if (tableExists(conn, "room_service_requests")) {
                        st.execute("ALTER TABLE room_service_requests ADD COLUMN IF NOT EXISTS appointment_date DATE");
                        st.execute("ALTER TABLE room_service_requests ADD COLUMN IF NOT EXISTS slot_start_mins INTEGER");
                        st.execute("ALTER TABLE room_service_requests ADD COLUMN IF NOT EXISTS slot_end_mins INTEGER");
                        st.execute("ALTER TABLE room_service_requests ADD COLUMN IF NOT EXISTS female_therapists_requested INTEGER");
                        st.execute("ALTER TABLE room_service_requests ADD COLUMN IF NOT EXISTS male_therapists_requested INTEGER");
                    }
                    st.execute("""
                        CREATE TABLE IF NOT EXISTS hotel_spa_configs (
                            id BIGSERIAL PRIMARY KEY,
                            hotel_id BIGINT NOT NULL UNIQUE,
                            catalog_seeded BOOLEAN NOT NULL DEFAULT FALSE,
                            catalog_version BIGINT NOT NULL DEFAULT 1,
                            categories_json TEXT,
                            updated_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
                            CONSTRAINT fk_hotel_spa_configs_hotel FOREIGN KEY (hotel_id) REFERENCES hotels (id) ON DELETE CASCADE
                        )
                        """);
                    st.execute("ALTER TABLE hotel_spa_configs ADD COLUMN IF NOT EXISTS categories_json TEXT");
                    st.execute("""
                        CREATE TABLE IF NOT EXISTS spa_services (
                            id BIGSERIAL PRIMARY KEY,
                            hotel_id BIGINT NOT NULL,
                            source_key VARCHAR(64),
                            name VARCHAR(150) NOT NULL,
                            category VARCHAR(80) NOT NULL,
                            duration_label VARCHAR(40) NOT NULL,
                            duration_mins INTEGER NOT NULL DEFAULT 60,
                            description VARCHAR(1000),
                            image_url TEXT,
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
                        )
                        """);
                    st.execute("CREATE INDEX IF NOT EXISTS idx_spa_services_hotel ON spa_services (hotel_id)");
                    st.execute("CREATE INDEX IF NOT EXISTS idx_spa_services_hotel_avail ON spa_services (hotel_id, available)");
                    st.execute("ALTER TABLE spa_services ALTER COLUMN image_url TYPE TEXT");
                    st.execute("""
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
                        )
                        """);
                    st.execute("CREATE INDEX IF NOT EXISTS idx_spa_room_prices_service ON spa_service_room_prices (spa_service_id)");
                }
            } catch (Exception ex) {
                log.warn("Spa schema pre-check skipped or deferred: {}", ex.getMessage());
            }
        }

        private boolean tableExists(Connection conn, String targetName) throws Exception {
            DatabaseMetaData meta = conn.getMetaData();
            try (ResultSet rs = meta.getTables(null, null, "%", new String[]{"TABLE"})) {
                while (rs.next()) {
                    String name = rs.getString("TABLE_NAME");
                    if (name != null && name.equalsIgnoreCase(targetName)) {
                        return true;
                    }
                }
            }
            return false;
        }
    }
}
