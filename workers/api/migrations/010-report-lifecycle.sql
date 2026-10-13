-- Preserve legacy rows. Unknown historical timestamps stay NULL; do not make
-- old incidents look newly reported. Future legacy writes get a server timestamp.
ALTER TABLE user_reports ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ;
ALTER TABLE user_reports ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE auth_reports ADD COLUMN IF NOT EXISTS dedupe_key TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS auth_reports_dedupe_idx ON auth_reports(dedupe_key);
CREATE INDEX IF NOT EXISTS auth_reports_created_idx ON auth_reports(created_at DESC);
CREATE OR REPLACE FUNCTION report_valid_until(kind TEXT, created TIMESTAMPTZ)
RETURNS TIMESTAMPTZ LANGUAGE sql IMMUTABLE AS $$
 SELECT created + CASE kind WHEN '塞車' THEN interval '1 hour'
 WHEN '車禍' THEN interval '2 hours' WHEN '施工' THEN interval '24 hours'
 WHEN '障礙物' THEN interval '6 hours' ELSE interval '2 hours' END
$$;
CREATE OR REPLACE VIEW report_catalog AS
 SELECT id, CASE WHEN accident_type IN ('車禍','施工','障礙物','塞車','其他') THEN accident_type ELSE '其他' END AS type,
 description, latitude, longitude, image_url, photo_key, user_id,
 created_at, report_valid_until(accident_type,created_at) AS expires_at FROM auth_reports
 UNION ALL
 SELECT id, CASE WHEN accident_type IN ('車禍','施工','障礙物','塞車','其他') THEN accident_type ELSE '其他' END AS type,
 description, latitude, longitude, image_url, photo_key, NULL::text AS user_id,
 created_at, report_valid_until(accident_type,created_at) AS expires_at FROM user_reports;
ALTER TABLE report_moderation DROP CONSTRAINT IF EXISTS report_moderation_status_check;
ALTER TABLE report_moderation ADD CONSTRAINT report_moderation_status_check CHECK(status IN ('active','pending','resolved'));
-- Free text reports require explicit moderation before becoming road alerts.
INSERT INTO report_moderation(report_id,status) SELECT id,'pending' FROM report_catalog WHERE type='其他' ON CONFLICT DO NOTHING;
CREATE OR REPLACE FUNCTION queue_other_report() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.accident_type='其他' THEN
  INSERT INTO report_moderation(report_id,status) VALUES(NEW.id,'pending') ON CONFLICT DO NOTHING;
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS auth_report_review ON auth_reports;
CREATE TRIGGER auth_report_review AFTER INSERT ON auth_reports FOR EACH ROW EXECUTE FUNCTION queue_other_report();
