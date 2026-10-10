CREATE TABLE IF NOT EXISTS rider_trip_report (
 trip_id UUID PRIMARY KEY REFERENCES rider_trip(id) ON DELETE CASCADE,
 analysis JSONB NOT NULL,
 coach JSONB,
 coach_status TEXT NOT NULL DEFAULT 'idle' CHECK (coach_status IN ('idle','pending','ready','unavailable','quota')),
 lease_until TIMESTAMPTZ,
 updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
