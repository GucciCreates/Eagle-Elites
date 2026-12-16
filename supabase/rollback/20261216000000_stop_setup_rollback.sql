-- Undoes 20261216000000_stop_setup.sql. Hidden stops become visible again
-- (the column goes). The "Office adds stops" policy stays: runs need it.
BEGIN;
DROP TRIGGER IF EXISTS pickup_points_delete_guard ON public.pickup_points;
DROP FUNCTION IF EXISTS public.pickup_points_delete_guard();
DROP POLICY IF EXISTS "Office edits stops" ON public.pickup_points;
DROP POLICY IF EXISTS "Office removes stops" ON public.pickup_points;
DROP POLICY IF EXISTS "Staff area: operations insert" ON public.pickup_points;
DROP POLICY IF EXISTS "Staff area: operations update" ON public.pickup_points;
DROP POLICY IF EXISTS "Staff area: operations delete" ON public.pickup_points;
DO $$ BEGIN
  IF to_regclass('public.pickup_zones') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Staff area: operations insert" ON public.pickup_zones;
    DROP POLICY IF EXISTS "Staff area: operations update" ON public.pickup_zones;
    DROP POLICY IF EXISTS "Staff area: operations delete" ON public.pickup_zones;
  END IF;
END $$;
ALTER TABLE public.pickup_points DROP CONSTRAINT IF EXISTS pickup_points_name_sensible;
ALTER TABLE public.pickup_points DROP COLUMN IF EXISTS active;
COMMIT;
