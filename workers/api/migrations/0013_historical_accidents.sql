-- Additive import storage. Existing accounts, rides, reports and legacy accident_data are untouched.
CREATE TABLE IF NOT EXISTS historical_accident_datasets (
    id text PRIMARY KEY,
    city text NOT NULL CHECK (city = 'TPE'),
    source_url text NOT NULL,
    period_start date NOT NULL,
    period_end date NOT NULL CHECK (period_end >= period_start),
    source_sha256 text NOT NULL CHECK (source_sha256 ~ '^[a-f0-9]{64}$'),
    expected_count integer NOT NULL CHECK (expected_count > 0),
    mapped_count integer NOT NULL CHECK (mapped_count >= 0 AND mapped_count <= expected_count),
    quality jsonb NOT NULL,
    complete boolean NOT NULL DEFAULT false,
    captured_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS historical_accident_records (
    dataset_id text NOT NULL REFERENCES historical_accident_datasets(id),
    event_id text NOT NULL CHECK (event_id ~ '^tdx-tpe-[a-f0-9]{64}$'),
    accident_type text NOT NULL CHECK (accident_type IN ('A1','A2')),
    occurred_at timestamptz NOT NULL,
    latitude double precision,
    longitude double precision,
    address text NOT NULL,
    weather_code integer,
    coordinate_issue text CHECK (coordinate_issue IN ('missingCoordinate','outsideCoordinateBounds')),
    PRIMARY KEY (dataset_id,event_id),
    CHECK (coordinate_issue IS NOT NULL OR (latitude IS NOT NULL AND longitude IS NOT NULL AND
        latitude BETWEEN 24.95 AND 25.25 AND longitude BETWEEN 121.45 AND 121.68))
);
CREATE INDEX IF NOT EXISTS historical_accident_date_idx ON historical_accident_records(dataset_id,occurred_at);
