-- ---------------------------------------------------------------------------
-- Live van location follows the trip (owner's decision, 2026-12-04).
--
-- A van's location is only stored and shown while its trip is running: the
-- latest trip_events row for that driver, date and leg is 'on_the_way',
-- 'arriving' or 'problem' (a van with a problem stays on the map, so riders
-- and the office can see where it stopped). When 'arrived' is recorded the
-- location is deleted. No trip event yet, or 'arrived' = no location.
--
-- Builds on 20261205000000_safety_and_seats.sql (van_locations) and
-- 20261127030000_driver_operations.sql (trip_events). Deletes only
-- van_locations rows of trips that have ended; nothing else.
-- Re-runnable. Undo: supabase/rollback/20261208000000_van_location_trip_gate_rollback.sql
-- ---------------------------------------------------------------------------

-- Internal: is this driver's trip running on that date and leg? Answers for
-- any driver, so no app user can call it; only the functions below (and the
-- tidy-up at the end) use it.
CREATE OR REPLACE FUNCTION public.van_trip_running(p_driver UUID, p_date DATE, p_leg TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE((
    SELECT kind IN ('on_the_way', 'arriving', 'problem')
    FROM public.trip_events
    WHERE driver_id = p_driver AND trip_date = p_date AND leg = p_leg
    ORDER BY created_at DESC, id DESC
    LIMIT 1
  ), FALSE);
$$;

REVOKE ALL ON FUNCTION public.van_trip_running(UUID, DATE, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.van_trip_running(UUID, DATE, TEXT) TO service_role;

-- What a signed-in user may ask: only staff, the driver themselves, or a rider
-- on that driver's van that day get the real answer. Anyone else gets FALSE,
-- so it can't be used to watch another driver's trips.
CREATE OR REPLACE FUNCTION public.van_trip_live(p_driver UUID, p_date DATE, p_leg TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT (
    public.is_privileged()
    OR p_driver = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.daily_assignments da
      WHERE da.student_id = auth.uid()
        AND da.driver_id = p_driver
        AND da.assignment_date = p_date
        AND da.attendance_status IS DISTINCT FROM 'absent'
    )
  ) AND public.van_trip_running(p_driver, p_date, p_leg);
$$;

REVOKE ALL ON FUNCTION public.van_trip_live(UUID, DATE, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.van_trip_live(UUID, DATE, TEXT) TO authenticated, service_role;

-- Drivers can only send a location while their trip is running. Staff are
-- not limited. The server still sets the date and time, never the phone.
CREATE OR REPLACE FUNCTION public.van_locations_stamp()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at := NOW();
  NEW.trip_date := (NOW() AT TIME ZONE 'Asia/Karachi')::DATE;
  IF NOT public.is_privileged() AND NOT public.van_trip_live(NEW.driver_id, NEW.trip_date, NEW.leg) THEN
    RAISE EXCEPTION 'No trip is running, so the location was not shared.' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS van_locations_stamp ON public.van_locations;
CREATE TRIGGER van_locations_stamp
  BEFORE INSERT OR UPDATE ON public.van_locations
  FOR EACH ROW EXECUTE FUNCTION public.van_locations_stamp();

-- Riders see their van only while its trip is running (and the position is fresh).
DROP POLICY IF EXISTS "Riders see their van" ON public.van_locations;
CREATE POLICY "Riders see their van"
  ON public.van_locations FOR SELECT TO authenticated
  USING (
    updated_at > NOW() - INTERVAL '10 minutes'
    AND public.van_trip_live(van_locations.driver_id, van_locations.trip_date, van_locations.leg)
    AND EXISTS (
      SELECT 1 FROM public.daily_assignments da
      WHERE da.student_id = auth.uid()
        AND da.driver_id = van_locations.driver_id
        AND da.assignment_date = van_locations.trip_date
        AND da.attendance_status IS DISTINCT FROM 'absent'
    )
  );

-- 'arrived' ends the trip: remove that van's location.
CREATE OR REPLACE FUNCTION public.trip_events_clear_location()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  DELETE FROM public.van_locations
  WHERE driver_id = NEW.driver_id AND trip_date = NEW.trip_date AND leg = NEW.leg;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trip_events_clear_location ON public.trip_events;
CREATE TRIGGER trip_events_clear_location
  AFTER INSERT ON public.trip_events
  FOR EACH ROW WHEN (NEW.kind = 'arrived')
  EXECUTE FUNCTION public.trip_events_clear_location();

-- Tidy up: locations left over from trips that have already ended. Uses the
-- internal check, so the result doesn't depend on who runs this file.
DELETE FROM public.van_locations v
WHERE NOT public.van_trip_running(v.driver_id, v.trip_date, v.leg);
