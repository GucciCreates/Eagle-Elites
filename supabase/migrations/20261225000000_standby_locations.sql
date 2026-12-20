-- ---------------------------------------------------------------------------
-- Sector Board Version 3: Standby locations for vans and drivers.
--
-- Adds optional standby location columns to coasters and drivers so the Sector
-- Board can automatically pick the closest free van with enough seats when a
-- shift needs an extra or replacement vehicle.
--
--   standby_home_route_id   parked near a pickup home route (morning proximity)
--   standby_sector_id       parked near a campus sector (evening proximity)
--   standby_label           optional landmark note (e.g. "Barrier 2", "E-9 gate")
--   standby_lat / lng       optional GPS coordinates for exact km distance
--
-- Safe to re-run. Changes no existing row.
-- Undo: supabase/rollback/20261225000000_standby_locations_rollback.sql
-- ---------------------------------------------------------------------------
BEGIN;

ALTER TABLE public.coasters
  ADD COLUMN IF NOT EXISTS standby_home_route_id UUID REFERENCES public.home_routes(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS standby_sector_id UUID REFERENCES public.sectors(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS standby_label TEXT CHECK (standby_label IS NULL OR char_length(standby_label) <= 120),
  ADD COLUMN IF NOT EXISTS standby_lat DOUBLE PRECISION CHECK (standby_lat IS NULL OR standby_lat BETWEEN -90 AND 90),
  ADD COLUMN IF NOT EXISTS standby_lng DOUBLE PRECISION CHECK (standby_lng IS NULL OR standby_lng BETWEEN -180 AND 180);

ALTER TABLE public.drivers
  ADD COLUMN IF NOT EXISTS standby_home_route_id UUID REFERENCES public.home_routes(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS standby_sector_id UUID REFERENCES public.sectors(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS standby_label TEXT CHECK (standby_label IS NULL OR char_length(standby_label) <= 120),
  ADD COLUMN IF NOT EXISTS standby_lat DOUBLE PRECISION CHECK (standby_lat IS NULL OR standby_lat BETWEEN -90 AND 90),
  ADD COLUMN IF NOT EXISTS standby_lng DOUBLE PRECISION CHECK (standby_lng IS NULL OR standby_lng BETWEEN -180 AND 180);

NOTIFY pgrst, 'reload schema';
COMMIT;
