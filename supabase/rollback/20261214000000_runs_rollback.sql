-- Undo 20261214000000_runs.sql: removes runs, their trips and rides, and puts
-- the earlier trigger functions back.
--
-- Undo 20261215000000_score.sql first: it reads the rides this removes.
--
-- THIS DELETES the timetable and every ride recorded on a run. The day rows in
-- daily_assignments (who rode, who was absent) stay.
BEGIN;

DROP POLICY IF EXISTS "Office adds stops" ON public.pickup_points;
DROP TRIGGER IF EXISTS trip_events_a_mark_trip ON public.trip_events;
DROP TRIGGER IF EXISTS daily_assignments_late_cancel_runs ON public.daily_assignments;
DROP TRIGGER IF EXISTS daily_assignments_confirm_runs ON public.daily_assignments;
DROP TRIGGER IF EXISTS ride_skips_take_back ON public.ride_skips;
DROP TRIGGER IF EXISTS weekly_schedules_move_rider ON public.weekly_schedules;
DROP TRIGGER IF EXISTS weekly_schedules_a_run_times ON public.weekly_schedules;
DROP TRIGGER IF EXISTS vehicle_checks_clear_guard ON public.vehicle_checks;
DROP TRIGGER IF EXISTS run_riders_sync ON public.run_riders;

DROP TRIGGER IF EXISTS daily_assignments_guard_update ON public.daily_assignments;
CREATE TRIGGER daily_assignments_guard_update BEFORE UPDATE ON public.daily_assignments
  FOR EACH ROW EXECUTE FUNCTION public.daily_assignments_guard_update();
DROP TRIGGER IF EXISTS daily_assignments_pickup_times ON public.daily_assignments;
CREATE TRIGGER daily_assignments_pickup_times BEFORE UPDATE ON public.daily_assignments
  FOR EACH ROW EXECUTE FUNCTION public.daily_assignments_pickup_times();
DROP TRIGGER IF EXISTS daily_assignments_give_freed_seat ON public.daily_assignments;
CREATE TRIGGER daily_assignments_give_freed_seat AFTER DELETE ON public.daily_assignments
  FOR EACH ROW EXECUTE FUNCTION public.daily_assignments_give_freed_seat();

CREATE OR REPLACE FUNCTION public.ride_ratings_fill_trip()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF public.is_privileged() AND (NEW.driver_id IS NOT NULL OR NEW.coaster_id IS NOT NULL) THEN
    RETURN NEW;
  END IF;
  SELECT da.driver_id, da.coaster_id INTO NEW.driver_id, NEW.coaster_id
  FROM public.daily_assignments da
  WHERE da.student_id = NEW.student_id AND da.assignment_date = NEW.trip_date
  LIMIT 1;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.validate_schedule_times()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_group UUID;
  v_dow INT;
BEGIN
  IF public.is_privileged() THEN
    RETURN NEW;
  END IF;
  SELECT departure_group_id INTO v_group FROM public.profiles WHERE id = NEW.student_id;
  v_dow := EXTRACT(ISODOW FROM public.schedule_row_date(NEW.week_start, NEW.day_of_week))::INT;

  IF (TG_OP = 'INSERT' OR NEW.morning_departure IS DISTINCT FROM OLD.morning_departure)
     AND NOT public.is_allowed_time_on(v_group, 'arrival', NEW.morning_departure, v_dow) THEN
    RAISE EXCEPTION 'Arrival time % is not an available option.', NEW.morning_departure
      USING ERRCODE = 'check_violation';
  END IF;
  IF (TG_OP = 'INSERT' OR NEW.evening_departure IS DISTINCT FROM OLD.evening_departure)
     AND NOT public.is_allowed_time_on(v_group, 'departure', NEW.evening_departure, v_dow) THEN
    RAISE EXCEPTION 'Departure time % is not an available option.', NEW.evening_departure
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.weekly_schedules_guard()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now TIMESTAMP := NOW() AT TIME ZONE 'Asia/Karachi';
  v_date DATE;
  v_pickup_changed BOOLEAN;
  v_return_changed BOOLEAN;
BEGIN
  IF public.is_privileged() THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    NEW.id := OLD.id;
    NEW.student_id := OLD.student_id;
    NEW.week_start := OLD.week_start;
    NEW.day_of_week := OLD.day_of_week;
  END IF;

  v_date := public.schedule_row_date(NEW.week_start, NEW.day_of_week);
  IF v_date IS NULL THEN
    RAISE EXCEPTION 'Unknown day %.', NEW.day_of_week USING ERRCODE = 'check_violation';
  END IF;

  v_pickup_changed := TG_OP = 'INSERT'
    OR NEW.morning_departure IS DISTINCT FROM OLD.morning_departure
    OR NEW.pickup_point_id IS DISTINCT FROM OLD.pickup_point_id;
  v_return_changed := (TG_OP = 'INSERT' AND NEW.evening_departure IS NOT NULL)
    OR (TG_OP = 'UPDATE' AND NEW.evening_departure IS DISTINCT FROM OLD.evening_departure);

  IF v_pickup_changed AND v_now >= public.schedule_time_closes_at(v_date, 'arrival', NEW.morning_departure) THEN
    RAISE EXCEPTION 'Pickup for this day closed at % the day before.',
      to_char(public.schedule_time_closes_at(v_date, 'arrival', NULL), 'FMHH12:MI AM')
      USING ERRCODE = 'check_violation';
  END IF;

  IF v_return_changed AND (
       v_now >= public.schedule_time_closes_at(v_date, 'departure', NEW.evening_departure)
       OR (TG_OP = 'UPDATE' AND OLD.evening_departure IS NOT NULL
           AND v_now >= public.schedule_time_closes_at(v_date, 'departure', OLD.evening_departure))
     ) THEN
    RAISE EXCEPTION 'Return times for this day are closed.' USING ERRCODE = 'check_violation';
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.change_count := 0;
    NEW.last_changed_at := NULL;
  ELSIF v_pickup_changed OR v_return_changed THEN
    NEW.change_count := COALESCE(OLD.change_count, 0) + 1;
    NEW.last_changed_at := NOW();
  ELSE
    NEW.change_count := OLD.change_count;
    NEW.last_changed_at := OLD.last_changed_at;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.ride_skips_free_seat()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  DELETE FROM public.daily_assignments
  WHERE student_id = NEW.student_id
    AND assignment_date = NEW.skip_date
    AND attendance_status IS NULL;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.seat_pauses_free_seats()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  DELETE FROM public.daily_assignments
  WHERE student_id = NEW.student_id
    AND assignment_date BETWEEN NEW.start_date AND NEW.end_date
    AND assignment_date > (NOW() AT TIME ZONE 'Asia/Karachi')::DATE
    AND attendance_status IS NULL;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.holidays_cancel_trips()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  DELETE FROM public.daily_assignments
  WHERE assignment_date = NEW.date
    AND attendance_status IS NULL;
  RETURN NEW;
END;
$$;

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

DROP POLICY IF EXISTS "Students read their trip events" ON public.trip_events;
CREATE POLICY "Students read their trip events"
  ON public.trip_events FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.daily_assignments d
      WHERE d.student_id = auth.uid()
        AND d.driver_id = trip_events.driver_id
        AND d.assignment_date = trip_events.trip_date
    )
  );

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

DROP POLICY IF EXISTS "Admins clear vehicle checks" ON public.vehicle_checks;
ALTER TABLE public.vehicle_checks DROP COLUMN IF EXISTS cleared_at, DROP COLUMN IF EXISTS cleared_by, DROP COLUMN IF EXISTS cleared_note;
ALTER TABLE public.van_locations DROP COLUMN IF EXISTS trip_id;
DELETE FROM public.trip_events WHERE kind = 'campus';
ALTER TABLE public.trip_events DROP CONSTRAINT IF EXISTS trip_events_campus_needs_place;
ALTER TABLE public.trip_events DROP COLUMN IF EXISTS trip_id, DROP COLUMN IF EXISTS route_id;
ALTER TABLE public.trip_events DROP CONSTRAINT IF EXISTS trip_events_kind_check;
ALTER TABLE public.trip_events ADD CONSTRAINT trip_events_kind_check CHECK (kind IN ('on_the_way', 'arriving', 'arrived', 'problem'));
ALTER TABLE public.weekly_schedules DROP COLUMN IF EXISTS morning_run_id, DROP COLUMN IF EXISTS evening_run_id;

DROP TABLE IF EXISTS public.run_riders, public.run_trips, public.run_stops, public.runs CASCADE;

DO $$ DECLARE f REGPROCEDURE; BEGIN
  FOR f IN SELECT oid::REGPROCEDURE FROM pg_proc WHERE pronamespace = 'public'::REGNAMESPACE AND proname IN (
    'pk_today', 'run_switch', 'drives_trip', 'rides_trip', 'sees_trip_van', 'trip_seats_left', 'is_day_off', 'run_stops_check', 'runs_keep_leg', 'run_time_for', 'check_run_choice', 'weekly_schedules_run_times', 'place_rider', 'weekly_schedules_move_rider', 'run_stops_new_time', 'run_riders_guard', 'sync_ride_day', 'run_riders_sync', 'run_trips_sync', 'daily_assignments_confirm_runs', 'skip_run_rides', 'ride_skips_take_back', 'late_cancel_runs', 'trip_events_mark_trip', 'vehicle_checks_clear_guard', 'trip_start_block', 'driver_day', 'walk_on_search', 'add_walk_on', 'remove_walk_on', 'publish_runs', 'save_run', 'my_run_driver'
  ) LOOP
    EXECUTE 'DROP FUNCTION ' || f || ' CASCADE';
  END LOOP;
END $$;

COMMIT;
