ALTER TABLE rider_profile ADD COLUMN IF NOT EXISTS fuel_option_id TEXT NOT NULL DEFAULT '';
ALTER TABLE rider_profile ADD COLUMN IF NOT EXISTS fuel_economy_kml DOUBLE PRECISION;
DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='rider_profile_fuel_range') THEN
  ALTER TABLE rider_profile ADD CONSTRAINT rider_profile_fuel_range CHECK (fuel_economy_kml IS NULL OR (fuel_economy_kml >= 5 AND fuel_economy_kml <= 150));
 END IF;
END $$;
