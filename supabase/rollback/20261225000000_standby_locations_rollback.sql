-- Undoes 20261225000000_standby_locations.sql.
BEGIN;

ALTER TABLE public.coasters
  DROP COLUMN IF EXISTS standby_home_route_id,
  DROP COLUMN IF EXISTS standby_sector_id,
  DROP COLUMN IF EXISTS standby_label,
  DROP COLUMN IF EXISTS standby_lat,
  DROP COLUMN IF EXISTS standby_lng;

ALTER TABLE public.drivers
  DROP COLUMN IF EXISTS standby_home_route_id,
  DROP COLUMN IF EXISTS standby_sector_id,
  DROP COLUMN IF EXISTS standby_label,
  DROP COLUMN IF EXISTS standby_lat,
  DROP COLUMN IF EXISTS standby_lng;

NOTIFY pgrst, 'reload schema';
COMMIT;
