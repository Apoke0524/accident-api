CREATE TABLE IF NOT EXISTS rider_profile (
    user_id TEXT PRIMARY KEY REFERENCES auth_user(id) ON DELETE CASCADE,
    commute_out TEXT NOT NULL DEFAULT '',
    commute_back TEXT NOT NULL DEFAULT '',
    motorcycle_brand TEXT NOT NULL DEFAULT '',
    motorcycle_model TEXT NOT NULL DEFAULT '',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
