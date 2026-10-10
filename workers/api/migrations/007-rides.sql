CREATE TABLE IF NOT EXISTS rider_trip (
 id UUID PRIMARY KEY,
 user_id TEXT NOT NULL REFERENCES auth_user(id) ON DELETE CASCADE,
 started_at TIMESTAMPTZ NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 expires_at TIMESTAMPTZ NOT NULL DEFAULT (now() + interval '10 days'),
 ended_at TIMESTAMPTZ,
 permission TEXT NOT NULL CHECK (permission IN ('granted','denied','unsupported','gps_only')),
 status TEXT NOT NULL DEFAULT 'recording' CHECK (status IN ('recording','complete','interrupted')),
 summary JSONB NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX IF NOT EXISTS rider_trip_owner ON rider_trip(user_id,created_at DESC);
CREATE INDEX IF NOT EXISTS rider_trip_expiry ON rider_trip(expires_at);
CREATE TABLE IF NOT EXISTS rider_trip_chunk (
 trip_id UUID NOT NULL REFERENCES rider_trip(id) ON DELETE CASCADE,
 sequence INTEGER NOT NULL CHECK (sequence BETWEEN 0 AND 479),
 payload JSONB NOT NULL,
 PRIMARY KEY (trip_id,sequence)
);
