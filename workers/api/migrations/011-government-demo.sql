-- Additive demo workflow. Existing moderation status/votes remain independent.
CREATE TABLE IF NOT EXISTS government_demo_admin (
 slot SMALLINT PRIMARY KEY DEFAULT 1 CHECK(slot=1),
 user_id TEXT NOT NULL UNIQUE REFERENCES auth_user(id) ON DELETE RESTRICT,
 login_name TEXT NOT NULL UNIQUE CHECK(login_name ~ '^[a-z][a-z0-9_-]{2,31}$'),
 created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- No identity gains access during migration; provision one dedicated account separately.
CREATE TABLE IF NOT EXISTS government_report_progress (
 report_id INTEGER PRIMARY KEY REFERENCES report_moderation(report_id),
 stage TEXT NOT NULL DEFAULT 'none' CHECK(stage IN ('none','accepted','processing','closed')),
 revision INTEGER NOT NULL DEFAULT 0 CHECK(revision>=0),
 updated_at TIMESTAMPTZ,
 before_close TEXT CHECK(before_close IN ('none','accepted','processing')),
 closed_by TEXT REFERENCES auth_user(id) ON DELETE RESTRICT
);
CREATE TABLE IF NOT EXISTS government_report_events (
 id BIGSERIAL PRIMARY KEY,
 report_id INTEGER NOT NULL REFERENCES government_report_progress(report_id),
 action TEXT NOT NULL CHECK(action IN ('update','undo_close')),
 old_stage TEXT NOT NULL CHECK(old_stage IN ('none','accepted','processing','closed')),
 new_stage TEXT NOT NULL CHECK(new_stage IN ('none','accepted','processing','closed')),
 actor_id TEXT NOT NULL REFERENCES auth_user(id) ON DELETE RESTRICT,
 internal_note TEXT NOT NULL DEFAULT '' CHECK(length(internal_note)<=1000),
 public_message TEXT NOT NULL DEFAULT '' CHECK(length(public_message)<=1000),
 correction_reason TEXT NOT NULL DEFAULT '' CHECK(length(correction_reason)<=500),
 created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS government_events_report ON government_report_events(report_id,id DESC);
-- Latest effective removal source supports the separate owner-removed inbox.
CREATE INDEX IF NOT EXISTS moderation_events_report_latest ON report_moderation_events(report_id,id DESC);
CREATE OR REPLACE VIEW government_report_source AS
 SELECT id,location_name,situation FROM auth_reports
 UNION ALL SELECT id,location_name,situation FROM user_reports;
-- Use only an explicit city + known district in the reported address. No geocoding guesses.
CREATE OR REPLACE FUNCTION government_address_region(address TEXT) RETURNS JSONB
LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE clean TEXT;city TEXT;district TEXT;parts TEXT[];
BEGIN
 clean:=regexp_replace(coalesce(address,''),'^[[:space:]]*([0-9]{3,6}[[:space:]]*)?','');
 parts:=regexp_match(clean,'^(臺北市|台北市|高雄市)(.{1,5}?區)?');
 IF parts IS NULL THEN RETURN jsonb_build_object('county',NULL,'district',NULL);END IF;
 city:=replace(parts[1],'台北','臺北');district:=parts[2];
 IF city='臺北市' AND NOT coalesce(district=ANY(ARRAY['中正區','大同區','中山區','松山區','大安區','萬華區','信義區','士林區','北投區','內湖區','南港區','文山區']),false) THEN district:=NULL;END IF;
 IF city='高雄市' AND NOT coalesce(district=ANY(ARRAY['楠梓區','左營區','鼓山區','三民區','鹽埕區','前金區','新興區','苓雅區','前鎮區','旗津區','小港區','鳳山區','大寮區','鳥松區','林園區','仁武區','大樹區','大社區','岡山區','路竹區','橋頭區','燕巢區','田寮區','阿蓮區','梓官區','彌陀區','永安區','湖內區','旗山區','美濃區','內門區','六龜區','杉林區','甲仙區','桃源區','那瑪夏區','茂林區']),false) THEN district:=NULL;END IF;
 RETURN jsonb_build_object('county',city,'district',district);
END $$;
