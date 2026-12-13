-- Durable guest room service requests and their ordered workflow events.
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
