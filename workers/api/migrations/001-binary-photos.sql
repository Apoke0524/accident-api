-- Additive and rerunnable; legacy Java inserts can continue without these fields.
ALTER TABLE user_reports ADD COLUMN IF NOT EXISTS request_key UUID;
ALTER TABLE user_reports ADD COLUMN IF NOT EXISTS request_hash TEXT;
ALTER TABLE user_reports ADD COLUMN IF NOT EXISTS photo_key TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS user_reports_request_key ON user_reports (request_key);
-- Retain original images for rollback; migration tools must never print these values.
CREATE TABLE IF NOT EXISTS report_photo_backups (
    report_id INTEGER PRIMARY KEY,
    original_image TEXT NOT NULL,
    migrated_reference TEXT NOT NULL,
    sha256 TEXT NOT NULL,
    saved_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
