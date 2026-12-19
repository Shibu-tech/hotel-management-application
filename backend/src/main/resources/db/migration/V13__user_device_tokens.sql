CREATE TABLE IF NOT EXISTS user_device_tokens (
    id BIGSERIAL PRIMARY KEY,
    user_id BIGINT NOT NULL,
    hotel_id BIGINT,
    fcm_token VARCHAR(512) NOT NULL UNIQUE,
    platform VARCHAR(30) NOT NULL DEFAULT 'android',
    created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_device_tokens_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_device_tokens_user ON user_device_tokens (user_id);
CREATE INDEX IF NOT EXISTS idx_device_tokens_hotel ON user_device_tokens (hotel_id);
