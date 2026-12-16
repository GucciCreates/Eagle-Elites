-- Stops the office can manage: add, rename, move to another campus, hide and
-- (when nothing uses them) delete, from Setup › Stops.
--
-- Adds one column (pickup_points.active), a delete guard and the policies the
-- office needs. Changes no existing row: every stop stays visible. Re-runnable.
-- Undo: supabase/rollback/20261216000000_stop_setup_rollback.sql
BEGIN;

-- A hidden stop is no longer offered to new riders or new runs. Riders and
-- runs that already use it keep it.
ALTER TABLE public.pickup_points ADD COLUMN IF NOT EXISTS active BOOLEAN NOT NULL DEFAULT TRUE;

DO $$ BEGIN
  ALTER TABLE public.pickup_points
    ADD CONSTRAINT pickup_points_name_sensible CHECK (char_length(btrim(name)) BETWEEN 1 AND 80) NOT VALID;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Stop names and places are public (the sign-up form and the home page show
-- them), so reading stays open; only staff change them.
ALTER TABLE public.pickup_points ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Anyone reads stops" ON public.pickup_points;
CREATE POLICY "Anyone reads stops" ON public.pickup_points FOR SELECT USING (TRUE);
DROP POLICY IF EXISTS "Office adds stops" ON public.pickup_points;
CREATE POLICY "Office adds stops" ON public.pickup_points FOR INSERT TO authenticated WITH CHECK (public.is_privileged());
DROP POLICY IF EXISTS "Office edits stops" ON public.pickup_points;
CREATE POLICY "Office edits stops" ON public.pickup_points FOR UPDATE TO authenticated
  USING (public.is_privileged()) WITH CHECK (public.is_privileged());
DROP POLICY IF EXISTS "Office removes stops" ON public.pickup_points;
CREATE POLICY "Office removes stops" ON public.pickup_points FOR DELETE TO authenticated USING (public.is_privileged());

-- Accounts staff can look but not change stops or areas (as with runs).
DROP POLICY IF EXISTS "Staff area: operations insert" ON public.pickup_points;
CREATE POLICY "Staff area: operations insert" ON public.pickup_points AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (public.admin_may('operations'));
DROP POLICY IF EXISTS "Staff area: operations update" ON public.pickup_points;
CREATE POLICY "Staff area: operations update" ON public.pickup_points AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (public.admin_may('operations')) WITH CHECK (public.admin_may('operations'));
DROP POLICY IF EXISTS "Staff area: operations delete" ON public.pickup_points;
CREATE POLICY "Staff area: operations delete" ON public.pickup_points AS RESTRICTIVE FOR DELETE TO authenticated USING (public.admin_may('operations'));

DO $$
DECLARE t TEXT;
BEGIN
  IF to_regclass('public.pickup_zones') IS NULL THEN RETURN; END IF;
  FOREACH t IN ARRAY ARRAY['insert', 'update', 'delete'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS "Staff area: operations %s" ON public.pickup_zones', t);
  END LOOP;
  EXECUTE 'CREATE POLICY "Staff area: operations insert" ON public.pickup_zones AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (public.admin_may(''operations''))';
  EXECUTE 'CREATE POLICY "Staff area: operations update" ON public.pickup_zones AS RESTRICTIVE FOR UPDATE TO authenticated USING (public.admin_may(''operations'')) WITH CHECK (public.admin_may(''operations''))';
  EXECUTE 'CREATE POLICY "Staff area: operations delete" ON public.pickup_zones AS RESTRICTIVE FOR DELETE TO authenticated USING (public.admin_may(''operations''))';
END $$;

-- Deleting a stop someone uses would quietly wipe it from their timetable, so
-- it is refused: hide it instead. (Runs already refuse on their own.)
CREATE OR REPLACE FUNCTION public.pickup_points_delete_guard()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.profiles WHERE pickup_point_id = OLD.id)
    OR EXISTS (SELECT 1 FROM public.weekly_schedules WHERE pickup_point_id = OLD.id) THEN
    RAISE EXCEPTION 'Riders use this stop. Hide it instead of deleting it.' USING ERRCODE = 'P0001';
  END IF;
  IF to_regclass('public.run_riders') IS NOT NULL
    AND EXISTS (SELECT 1 FROM public.run_riders WHERE pickup_point_id = OLD.id) THEN
    RAISE EXCEPTION 'Riders use this stop. Hide it instead of deleting it.' USING ERRCODE = 'P0001';
  END IF;
  RETURN OLD;
END;
$$;
REVOKE ALL ON FUNCTION public.pickup_points_delete_guard() FROM PUBLIC;

DROP TRIGGER IF EXISTS pickup_points_delete_guard ON public.pickup_points;
CREATE TRIGGER pickup_points_delete_guard BEFORE DELETE ON public.pickup_points
  FOR EACH ROW EXECUTE FUNCTION public.pickup_points_delete_guard();

COMMIT;
