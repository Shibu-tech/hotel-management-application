DROP TABLE IF EXISTS task_reassignment_requests;

ALTER TABLE maintenance_issues ADD COLUMN IF NOT EXISTS reassign_requested BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE maintenance_issues ADD COLUMN IF NOT EXISTS reassign_reason VARCHAR(1000);
ALTER TABLE maintenance_issues ADD COLUMN IF NOT EXISTS reassigned_from_id BIGINT;
ALTER TABLE maintenance_issues ADD COLUMN IF NOT EXISTS reassigned_from_name VARCHAR(120);
CREATE INDEX IF NOT EXISTS idx_maint_issues_reassigned_from ON maintenance_issues (hotel_id, reassigned_from_id);
