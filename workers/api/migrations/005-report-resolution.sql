-- Additive migration: preserve reports/photos and their legacy shared ID sequence.
CREATE OR REPLACE VIEW report_catalog AS
 SELECT id, accident_type AS type, description, latitude, longitude, image_url, photo_key, user_id FROM auth_reports
 UNION ALL
 SELECT id, accident_type AS type, description, latitude, longitude, image_url, photo_key, NULL::text AS user_id FROM user_reports;
CREATE TABLE IF NOT EXISTS report_moderation (
 report_id INTEGER PRIMARY KEY,
 status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','resolved')),
 round INTEGER NOT NULL DEFAULT 1 CHECK (round > 0),
 vote_count INTEGER NOT NULL DEFAULT 0 CHECK (vote_count >= 0),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS report_resolution_votes (
 report_id INTEGER NOT NULL REFERENCES report_moderation(report_id),
 round INTEGER NOT NULL,
 user_id TEXT NOT NULL REFERENCES auth_user(id) ON DELETE RESTRICT,
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 PRIMARY KEY (report_id,round,user_id)
);
CREATE TABLE IF NOT EXISTS report_moderators (
 user_id TEXT PRIMARY KEY REFERENCES auth_user(id) ON DELETE RESTRICT,
 created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- No accounts receive moderation access automatically.
CREATE TABLE IF NOT EXISTS report_moderation_events (
 id BIGSERIAL PRIMARY KEY,
 report_id INTEGER NOT NULL REFERENCES report_moderation(report_id),
 round INTEGER NOT NULL,
 action TEXT NOT NULL CHECK (action IN ('owner_resolved','community_resolved','moderator_resolved','moderator_restored')),
 actor_id TEXT NOT NULL REFERENCES auth_user(id) ON DELETE RESTRICT,
 reason TEXT NOT NULL DEFAULT '',
 created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
