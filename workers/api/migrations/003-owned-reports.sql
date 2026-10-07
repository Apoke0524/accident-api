-- Isolate authenticated writes from the legacy Java API's public CRUD table.
-- Use the existing sequence so public integer IDs never collide across the two tables.
DO $$ BEGIN
 IF pg_get_serial_sequence('user_reports','id') IS NULL THEN
  RAISE EXCEPTION 'Existing report ID sequence is required; do not guess a replacement';
 END IF;
END $$;
CREATE TABLE IF NOT EXISTS auth_reports (
 id INTEGER PRIMARY KEY,
 accident_type TEXT NOT NULL, location_name TEXT, situation TEXT, description TEXT,
 image_url TEXT NOT NULL DEFAULT '', photo_key TEXT, latitude DOUBLE PRECISION NOT NULL,
 longitude DOUBLE PRECISION NOT NULL, request_key UUID UNIQUE, request_hash TEXT,
 user_id TEXT NOT NULL REFERENCES auth_user(id) ON DELETE RESTRICT,
 created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
DO $$ BEGIN
 EXECUTE format('ALTER TABLE auth_reports ALTER COLUMN id SET DEFAULT nextval(%L::regclass)',pg_get_serial_sequence('user_reports','id'));
END $$;
CREATE INDEX IF NOT EXISTS auth_reports_user_idx ON auth_reports(user_id);
