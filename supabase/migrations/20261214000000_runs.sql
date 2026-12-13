-- ---------------------------------------------------------------------------
-- Real runs: a van can do several morning and several return runs a day, with
-- different riders each time (agreed 2026-12-13).
--
--   runs        the office's timetable: "Morning 1", which days it goes
--   run_stops   its stops and campuses, in order, with a time for each stop
--   run_trips   one van (and driver) on a run on one date
--   run_riders  who rides it, one row per student, date and leg
--
-- A time means "be at your stop by then"; on returns, "be at the gate by then".
-- The morning and the return are recorded separately.
--
-- The old one-row-per-day table, daily_assignments, is kept up to date from
-- run_riders, so every screen that still reads it keeps working. Until the
-- office creates a run, nothing changes: these tables are simply empty.
--
-- Adds tables, columns and functions, and replaces some trigger functions.
-- Does NOT change or delete any existing row. Safe to re-run.
-- Undo: supabase/rollback/20261214000000_runs_rollback.sql
-- ---------------------------------------------------------------------------
BEGIN;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 60),
  leg TEXT NOT NULL CHECK (leg IN ('morning', 'evening')),
  -- ISO weekdays, 1 = Monday … 7 = Sunday. Empty = every day.
  weekdays SMALLINT[] CHECK (weekdays IS NULL OR (weekdays <@ ARRAY[1, 2, 3, 4, 5, 6, 7]::SMALLINT[] AND cardinality(weekdays) BETWEEN 1 AND 7)),
  active BOOLEAN NOT NULL DEFAULT true,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- A campus is one of the website's routes: Air University has two.
CREATE TABLE IF NOT EXISTS public.run_stops (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id UUID NOT NULL REFERENCES public.runs(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('stop', 'campus')),
  pickup_point_id UUID REFERENCES public.pickup_points(id) ON DELETE RESTRICT,
  route_id UUID REFERENCES public.routes(id) ON DELETE RESTRICT,
  position SMALLINT NOT NULL DEFAULT 0,
  stop_time TIME,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT run_stops_one_place CHECK (
    (kind = 'stop' AND pickup_point_id IS NOT NULL AND route_id IS NULL)
    OR (kind = 'campus' AND route_id IS NOT NULL AND pickup_point_id IS NULL)
  ),
  CONSTRAINT run_stops_stop_once UNIQUE (run_id, pickup_point_id),
  CONSTRAINT run_stops_campus_once UNIQUE (run_id, route_id)
);
CREATE INDEX IF NOT EXISTS run_stops_run_idx ON public.run_stops (run_id, position);

CREATE TABLE IF NOT EXISTS public.run_trips (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id UUID NOT NULL REFERENCES public.runs(id) ON DELETE RESTRICT,
  run_date DATE NOT NULL,
  -- Copied from the run, so past days don't change when the office edits it.
  leg TEXT NOT NULL CHECK (leg IN ('morning', 'evening')),
  name TEXT NOT NULL,
  starts_at TIME,
  coaster_id UUID REFERENCES public.coasters(id) ON DELETE SET NULL,
  driver_id UUID REFERENCES public.drivers(id) ON DELETE SET NULL,
  driver_name TEXT,
  driver_contact TEXT,
  started_at TIMESTAMPTZ,
  finished_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT run_trips_van_once UNIQUE (run_id, run_date, coaster_id)
);
CREATE INDEX IF NOT EXISTS run_trips_driver_day_idx ON public.run_trips (driver_id, run_date);
CREATE INDEX IF NOT EXISTS run_trips_day_idx ON public.run_trips (run_date);

-- status:
--   booked   expected on this run
--   skipped  said "not riding" in time, or the seat is paused
--   boarded  got on
--   missed   the driver waited and they didn't come
--   told     said they weren't coming after the cutoff (in the app or by phone)
-- trip_id empty = picked this run, and the office hasn't given it a van yet.
CREATE TABLE IF NOT EXISTS public.run_riders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  run_date DATE NOT NULL,
  leg TEXT NOT NULL CHECK (leg IN ('morning', 'evening')),
  run_id UUID NOT NULL REFERENCES public.runs(id) ON DELETE RESTRICT,
  trip_id UUID REFERENCES public.run_trips(id) ON DELETE SET NULL,
  route_id UUID REFERENCES public.routes(id) ON DELETE SET NULL,
  pickup_point_id UUID REFERENCES public.pickup_points(id) ON DELETE SET NULL,
  stop_name TEXT,
  stop_time TIME,
  status TEXT NOT NULL DEFAULT 'booked' CHECK (status IN ('booked', 'skipped', 'boarded', 'missed', 'told')),
  told_reason TEXT CHECK (told_reason IS NULL OR char_length(told_reason) <= 300),
  seat_confirmed BOOLEAN NOT NULL DEFAULT false,
  confirmed_at TIMESTAMPTZ,
  walk_on BOOLEAN NOT NULL DEFAULT false,
  -- What the row was before a driver added them as a walk-on (to undo it).
  before_walk_on JSONB,
  van_arrived_at TIMESTAMPTZ,
  boarded_at TIMESTAMPTZ,
  dropped_at TIMESTAMPTZ,
  marked_at TIMESTAMPTZ,
  marked_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT run_riders_one_per_leg UNIQUE (student_id, run_date, leg),
  CONSTRAINT run_riders_dropped_was_on CHECK (dropped_at IS NULL OR status = 'boarded')
);
CREATE INDEX IF NOT EXISTS run_riders_trip_idx ON public.run_riders (trip_id);
CREATE INDEX IF NOT EXISTS run_riders_day_idx ON public.run_riders (run_date, leg);

-- The run a student picked for each day. Their stop is pickup_point_id.
ALTER TABLE public.weekly_schedules
  ADD COLUMN IF NOT EXISTS morning_run_id UUID REFERENCES public.runs(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS evening_run_id UUID REFERENCES public.runs(id) ON DELETE SET NULL;

ALTER TABLE public.trip_events
  ADD COLUMN IF NOT EXISTS trip_id UUID REFERENCES public.run_trips(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS route_id UUID REFERENCES public.routes(id) ON DELETE SET NULL;
-- 'campus': reached one campus of several (morning), or left one gate (return).
ALTER TABLE public.trip_events DROP CONSTRAINT IF EXISTS trip_events_kind_check;
ALTER TABLE public.trip_events
  ADD CONSTRAINT trip_events_kind_check CHECK (kind IN ('on_the_way', 'arriving', 'arrived', 'problem', 'campus'));
ALTER TABLE public.trip_events DROP CONSTRAINT IF EXISTS trip_events_campus_needs_place;
ALTER TABLE public.trip_events
  ADD CONSTRAINT trip_events_campus_needs_place CHECK (kind <> 'campus' OR (trip_id IS NOT NULL AND route_id IS NOT NULL));
CREATE INDEX IF NOT EXISTS trip_events_trip_idx ON public.trip_events (trip_id) WHERE trip_id IS NOT NULL;

ALTER TABLE public.van_locations
  ADD COLUMN IF NOT EXISTS trip_id UUID REFERENCES public.run_trips(id) ON DELETE CASCADE;

-- Bad brakes or tyres hold the van until the office clears it.
ALTER TABLE public.vehicle_checks
  ADD COLUMN IF NOT EXISTS cleared_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS cleared_by UUID,
  ADD COLUMN IF NOT EXISTS cleared_note TEXT CHECK (cleared_note IS NULL OR char_length(cleared_note) <= 300);

-- ---------------------------------------------------------------------------
-- Small helpers
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.pk_today()
RETURNS DATE LANGUAGE sql STABLE AS $$ SELECT (NOW() AT TIME ZONE 'Asia/Karachi')::DATE $$;

-- The functions below change rows on someone's behalf. While one is working,
-- these switches tell the table guards to let it through. They only last for
-- the current transaction, and app users can't turn them on themselves.
CREATE OR REPLACE FUNCTION public.run_switch(p_name TEXT, p_on BOOLEAN)
RETURNS VOID LANGUAGE sql AS $$ SELECT set_config('ee.' || p_name, CASE WHEN p_on THEN 'on' ELSE 'off' END, true) $$;
REVOKE ALL ON FUNCTION public.run_switch(TEXT, BOOLEAN) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.drives_trip(p_trip UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.is_active_driver(auth.uid())
    AND EXISTS (SELECT 1 FROM public.run_trips WHERE id = p_trip AND driver_id = auth.uid())
$$;

CREATE OR REPLACE FUNCTION public.rides_trip(p_trip UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.run_riders WHERE trip_id = p_trip AND student_id = auth.uid())
$$;

-- May this signed-in rider see the van right now? Only while the trip is
-- running, and until they get off.
CREATE OR REPLACE FUNCTION public.sees_trip_van(p_trip UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.run_riders r JOIN public.run_trips t ON t.id = r.trip_id
    WHERE r.trip_id = p_trip AND r.student_id = auth.uid()
      AND r.status IN ('booked', 'boarded') AND r.dropped_at IS NULL
      AND t.started_at IS NOT NULL AND t.finished_at IS NULL
  )
$$;

-- Seats still free on a van for one trip.
CREATE OR REPLACE FUNCTION public.trip_seats_left(p_trip UUID)
RETURNS INTEGER LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE((SELECT c.seat_capacity FROM public.run_trips t JOIN public.coasters c ON c.id = t.coaster_id WHERE t.id = p_trip), 28)
    - (SELECT COUNT(*)::INT FROM public.run_riders WHERE trip_id = p_trip AND status IN ('booked', 'boarded'))
$$;

CREATE OR REPLACE FUNCTION public.is_day_off(p_student UUID, p_date DATE)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.ride_skips WHERE student_id = p_student AND skip_date = p_date)
    OR EXISTS (SELECT 1 FROM public.seat_pauses WHERE student_id = p_student AND p_date BETWEEN start_date AND end_date)
$$;

DO $$ DECLARE f TEXT; BEGIN
  FOREACH f IN ARRAY ARRAY['drives_trip(uuid)', 'rides_trip(uuid)', 'sees_trip_van(uuid)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated, service_role', f);
  END LOOP;
  -- These answer about any student or van, so no app user may call them.
  FOREACH f IN ARRAY ARRAY['trip_seats_left(uuid)', 'is_day_off(uuid, date)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO service_role', f);
  END LOOP;
END $$;

-- ---------------------------------------------------------------------------
-- Who can read and change what
-- ---------------------------------------------------------------------------
DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['runs', 'run_stops', 'run_trips', 'run_riders'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM anon', t);
    EXECUTE format('DROP POLICY IF EXISTS "Admins manage %s" ON public.%I', t, t);
    EXECUTE format('CREATE POLICY "Admins manage %s" ON public.%I FOR ALL TO authenticated USING (public.is_privileged()) WITH CHECK (public.is_privileged())', t, t);
    -- Accounts staff can read, not change.
    EXECUTE format('DROP POLICY IF EXISTS "Staff area: operations insert" ON public.%I', t);
    EXECUTE format('CREATE POLICY "Staff area: operations insert" ON public.%I AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (public.admin_may(''operations''))', t);
    EXECUTE format('DROP POLICY IF EXISTS "Staff area: operations update" ON public.%I', t);
    EXECUTE format('CREATE POLICY "Staff area: operations update" ON public.%I AS RESTRICTIVE FOR UPDATE TO authenticated USING (public.admin_may(''operations'')) WITH CHECK (public.admin_may(''operations''))', t);
    EXECUTE format('DROP POLICY IF EXISTS "Staff area: operations delete" ON public.%I', t);
    EXECUTE format('CREATE POLICY "Staff area: operations delete" ON public.%I AS RESTRICTIVE FOR DELETE TO authenticated USING (public.admin_may(''operations''))', t);
  END LOOP;
END $$;

DROP POLICY IF EXISTS "Everyone signed in reads the timetable" ON public.runs;
CREATE POLICY "Everyone signed in reads the timetable" ON public.runs FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "Everyone signed in reads run stops" ON public.run_stops;
CREATE POLICY "Everyone signed in reads run stops" ON public.run_stops FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Drivers read own run trips" ON public.run_trips;
CREATE POLICY "Drivers read own run trips" ON public.run_trips FOR SELECT TO authenticated
  USING (driver_id = auth.uid() AND public.is_active_driver(auth.uid()));
DROP POLICY IF EXISTS "Riders read own run trips" ON public.run_trips;
CREATE POLICY "Riders read own run trips" ON public.run_trips FOR SELECT TO authenticated USING (public.rides_trip(id));

DROP POLICY IF EXISTS "Students read own rides" ON public.run_riders;
CREATE POLICY "Students read own rides" ON public.run_riders FOR SELECT TO authenticated USING (student_id = auth.uid());
DROP POLICY IF EXISTS "Students confirm own rides" ON public.run_riders;
CREATE POLICY "Students confirm own rides" ON public.run_riders FOR UPDATE TO authenticated
  USING (student_id = auth.uid()) WITH CHECK (student_id = auth.uid());
DROP POLICY IF EXISTS "Drivers read own riders" ON public.run_riders;
CREATE POLICY "Drivers read own riders" ON public.run_riders FOR SELECT TO authenticated USING (public.drives_trip(trip_id));
DROP POLICY IF EXISTS "Drivers tick own riders" ON public.run_riders;
CREATE POLICY "Drivers tick own riders" ON public.run_riders FOR UPDATE TO authenticated
  USING (public.drives_trip(trip_id)) WITH CHECK (public.drives_trip(trip_id));

-- The office can add a stop while it makes a run.
DROP POLICY IF EXISTS "Office adds stops" ON public.pickup_points;
CREATE POLICY "Office adds stops" ON public.pickup_points FOR INSERT TO authenticated WITH CHECK (public.is_privileged());

DROP POLICY IF EXISTS "Admins clear vehicle checks" ON public.vehicle_checks;
CREATE POLICY "Admins clear vehicle checks" ON public.vehicle_checks FOR UPDATE TO authenticated
  USING (public.is_privileged()) WITH CHECK (public.is_privileged());

-- ---------------------------------------------------------------------------
-- Timetable rules: each stop of a morning run, and each gate of a return run,
-- needs a time. (Drop-off times on the way home aren't promised to anyone.)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.run_stops_check()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_leg TEXT;
BEGIN
  SELECT leg INTO v_leg FROM public.runs WHERE id = NEW.run_id;
  IF NEW.stop_time IS NULL AND (v_leg, NEW.kind) IN (('morning', 'stop'), ('evening', 'campus')) THEN
    RAISE EXCEPTION '%', CASE WHEN v_leg = 'morning' THEN 'Set a time for this stop.' ELSE 'Set the time riders must be at this gate.' END
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS run_stops_check ON public.run_stops;
CREATE TRIGGER run_stops_check BEFORE INSERT OR UPDATE ON public.run_stops
  FOR EACH ROW EXECUTE FUNCTION public.run_stops_check();

-- A run can't turn from a morning into a return: past rides point at it.
CREATE OR REPLACE FUNCTION public.runs_keep_leg()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.leg <> OLD.leg THEN
    RAISE EXCEPTION 'Make a new run instead of changing this one between morning and return.' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS runs_keep_leg ON public.runs;
CREATE TRIGGER runs_keep_leg BEFORE UPDATE ON public.runs FOR EACH ROW EXECUTE FUNCTION public.runs_keep_leg();

-- When must this rider be at their stop (morning) or gate (return)?
-- Empty when the run doesn't serve them.
CREATE OR REPLACE FUNCTION public.run_time_for(p_run UUID, p_point UUID, p_route UUID)
RETURNS TIME LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE r.leg WHEN 'morning' THEN s.stop_time ELSE c.stop_time END
  FROM public.runs r
  LEFT JOIN public.run_stops s ON s.run_id = r.id AND s.pickup_point_id = p_point
  LEFT JOIN public.run_stops c ON c.run_id = r.id AND c.route_id = p_route
  WHERE r.id = p_run
$$;

-- ---------------------------------------------------------------------------
-- Picking a run for a day. The student sends the run; the server fills in the
-- time, so the older time columns always agree with it.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.check_run_choice(p_run UUID, p_leg TEXT, p_point UUID, p_route UUID, p_date DATE)
RETURNS TIME LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_run public.runs%ROWTYPE;
BEGIN
  SELECT * INTO v_run FROM public.runs WHERE id = p_run;
  IF NOT FOUND OR v_run.leg <> p_leg THEN
    RAISE EXCEPTION 'Please choose a run from the list.' USING ERRCODE = 'check_violation';
  END IF;
  IF NOT v_run.active OR (v_run.weekdays IS NOT NULL AND NOT EXTRACT(ISODOW FROM p_date)::SMALLINT = ANY (v_run.weekdays)) THEN
    RAISE EXCEPTION '% does not run that day.', v_run.name USING ERRCODE = 'check_violation';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.run_stops WHERE run_id = p_run AND pickup_point_id = p_point) THEN
    RAISE EXCEPTION '% does not serve your stop.', v_run.name USING ERRCODE = 'check_violation';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.run_stops WHERE run_id = p_run AND route_id = p_route) THEN
    RAISE EXCEPTION '% does not go to your campus.', v_run.name USING ERRCODE = 'check_violation';
  END IF;
  RETURN public.run_time_for(p_run, p_point, p_route);
END;
$$;

CREATE OR REPLACE FUNCTION public.weekly_schedules_run_times()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_date DATE := public.schedule_row_date(NEW.week_start, NEW.day_of_week);
  v_point UUID;
  v_route UUID;
  v_new BOOLEAN := TG_OP = 'INSERT';
BEGIN
  IF current_setting('ee.run_admin', true) = 'on' THEN RETURN NEW; END IF;
  -- A plain time picked without a run (an older screen): the run no longer applies.
  IF NOT v_new THEN
    IF NEW.morning_departure IS DISTINCT FROM OLD.morning_departure AND NEW.morning_run_id IS NOT DISTINCT FROM OLD.morning_run_id THEN
      NEW.morning_run_id := NULL;
    END IF;
    IF NEW.evening_departure IS DISTINCT FROM OLD.evening_departure AND NEW.evening_run_id IS NOT DISTINCT FROM OLD.evening_run_id THEN
      NEW.evening_run_id := NULL;
    END IF;
  END IF;
  -- A run taken away (switched to nothing, or deleted) leaves its time behind:
  -- both times are required, and the office uses it to suggest another run.
  IF NEW.morning_run_id IS NULL AND NEW.evening_run_id IS NULL THEN RETURN NEW; END IF;

  SELECT COALESCE(NEW.pickup_point_id, p.pickup_point_id), p.route_id INTO v_point, v_route
  FROM public.profiles p WHERE p.id = NEW.student_id;
  IF v_new OR NEW.morning_run_id IS DISTINCT FROM OLD.morning_run_id OR NEW.pickup_point_id IS DISTINCT FROM OLD.pickup_point_id THEN
    IF NEW.morning_run_id IS NOT NULL THEN
      NEW.morning_departure := public.check_run_choice(NEW.morning_run_id, 'morning', v_point, v_route, v_date);
    END IF;
  END IF;
  IF v_new OR NEW.evening_run_id IS DISTINCT FROM OLD.evening_run_id OR NEW.pickup_point_id IS DISTINCT FROM OLD.pickup_point_id THEN
    IF NEW.evening_run_id IS NOT NULL THEN
      NEW.evening_departure := public.check_run_choice(NEW.evening_run_id, 'evening', v_point, v_route, v_date);
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
-- "a_" so it works out the times before the cutoff and allowed-time checks.
DROP TRIGGER IF EXISTS weekly_schedules_a_run_times ON public.weekly_schedules;
CREATE TRIGGER weekly_schedules_a_run_times BEFORE INSERT OR UPDATE ON public.weekly_schedules
  FOR EACH ROW EXECUTE FUNCTION public.weekly_schedules_run_times();

-- As in 20261207000000_daily_time_rules.sql, except that a time coming from a
-- run was already checked against that run.
CREATE OR REPLACE FUNCTION public.validate_schedule_times()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_group UUID;
  v_dow INT;
BEGIN
  IF public.is_privileged() OR current_setting('ee.run_admin', true) = 'on' THEN
    RETURN NEW;
  END IF;
  SELECT departure_group_id INTO v_group FROM public.profiles WHERE id = NEW.student_id;
  v_dow := EXTRACT(ISODOW FROM public.schedule_row_date(NEW.week_start, NEW.day_of_week))::INT;

  IF NEW.morning_run_id IS NULL AND (TG_OP = 'INSERT' OR NEW.morning_departure IS DISTINCT FROM OLD.morning_departure)
     AND NOT public.is_allowed_time_on(v_group, 'arrival', NEW.morning_departure, v_dow) THEN
    RAISE EXCEPTION 'Arrival time % is not an available option.', NEW.morning_departure
      USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.evening_run_id IS NULL AND (TG_OP = 'INSERT' OR NEW.evening_departure IS DISTINCT FROM OLD.evening_departure)
     AND NOT public.is_allowed_time_on(v_group, 'departure', NEW.evening_departure, v_dow) THEN
    RAISE EXCEPTION 'Departure time % is not an available option.', NEW.evening_departure
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

-- As in 20261207000000_daily_time_rules.sql, except that changing the run
-- counts as changing the time, even if both runs have the same time.
CREATE OR REPLACE FUNCTION public.weekly_schedules_guard()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_now TIMESTAMP := NOW() AT TIME ZONE 'Asia/Karachi';
  v_date DATE;
  v_pickup_changed BOOLEAN;
  v_return_changed BOOLEAN;
BEGIN
  IF public.is_privileged() OR current_setting('ee.run_admin', true) = 'on' THEN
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
    OR NEW.morning_run_id IS DISTINCT FROM OLD.morning_run_id
    OR NEW.pickup_point_id IS DISTINCT FROM OLD.pickup_point_id;
  v_return_changed := (TG_OP = 'INSERT' AND NEW.evening_departure IS NOT NULL)
    OR (TG_OP = 'UPDATE' AND (NEW.evening_departure IS DISTINCT FROM OLD.evening_departure
                              OR NEW.evening_run_id IS DISTINCT FROM OLD.evening_run_id));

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

-- ---------------------------------------------------------------------------
-- Placing one student on their run for one date and leg.
-- Never touches a ride the driver has already dealt with.
-- p_trip: the office's choice of van; empty = first van with a seat, or wait.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.place_rider(p_student UUID, p_date DATE, p_leg TEXT, p_trip UUID DEFAULT NULL)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_was TEXT := COALESCE(current_setting('ee.run_admin', true), 'off');
  v_old public.run_riders%ROWTYPE;
  v_run UUID;
  v_point UUID;
  v_route UUID;
  v_off BOOLEAN;
  v_trip UUID := p_trip;
BEGIN
  SELECT * INTO v_old FROM public.run_riders WHERE student_id = p_student AND run_date = p_date AND leg = p_leg FOR UPDATE;
  IF v_old.id IS NOT NULL AND (v_old.status NOT IN ('booked', 'skipped') OR v_old.van_arrived_at IS NOT NULL) THEN RETURN; END IF;

  SELECT CASE p_leg WHEN 'morning' THEN w.morning_run_id ELSE w.evening_run_id END, COALESCE(w.pickup_point_id, p.pickup_point_id), p.route_id
  INTO v_run, v_point, v_route
  FROM public.profiles p
  JOIN public.weekly_schedules w ON w.student_id = p.id
    AND w.week_start = p_date - (EXTRACT(ISODOW FROM p_date)::INT - 1)
    AND lower(w.day_of_week) = lower(to_char(p_date, 'FMDay'))
  WHERE p.id = p_student AND p.status = 'active';

  PERFORM public.run_switch('run_admin', true);
  IF v_run IS NULL THEN
    DELETE FROM public.run_riders WHERE id = v_old.id;
    PERFORM public.run_switch('run_admin', v_was = 'on');
    RETURN;
  END IF;

  v_off := public.is_day_off(p_student, p_date);
  IF v_trip IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.run_trips WHERE id = v_trip AND run_id = v_run AND run_date = p_date) THEN
    RAISE EXCEPTION 'That van is not on this student''s run.' USING ERRCODE = 'check_violation';
  END IF;
  -- Keep the van they already have.
  IF v_trip IS NULL AND v_old.run_id = v_run AND v_old.trip_id IS NOT NULL
     AND (v_old.status = 'booked' OR v_off OR public.trip_seats_left(v_old.trip_id) > 0) THEN
    v_trip := v_old.trip_id;
  END IF;
  IF v_trip IS NULL THEN
    -- One at a time, so two students can't take the last seat together.
    PERFORM 1 FROM public.run_trips WHERE run_id = v_run AND run_date = p_date ORDER BY created_at, id FOR UPDATE;
    SELECT t.id INTO v_trip FROM public.run_trips t
    WHERE t.run_id = v_run AND t.run_date = p_date AND t.started_at IS NULL
      AND (v_off OR public.trip_seats_left(t.id) > 0)
    ORDER BY t.created_at, t.id LIMIT 1;
  END IF;

  INSERT INTO public.run_riders AS r (student_id, run_date, leg, run_id, trip_id, route_id, pickup_point_id, stop_name, stop_time, status)
  VALUES (p_student, p_date, p_leg, v_run, v_trip, v_route, v_point,
    (SELECT name FROM public.pickup_points WHERE id = v_point),
    public.run_time_for(v_run, v_point, v_route),
    CASE WHEN v_off THEN 'skipped' ELSE 'booked' END)
  ON CONFLICT (student_id, run_date, leg) DO UPDATE SET
    run_id = EXCLUDED.run_id, trip_id = EXCLUDED.trip_id, route_id = EXCLUDED.route_id, pickup_point_id = EXCLUDED.pickup_point_id,
    stop_name = EXCLUDED.stop_name, stop_time = EXCLUDED.stop_time, status = EXCLUDED.status,
    -- A different run has to be confirmed again.
    seat_confirmed = r.seat_confirmed AND r.run_id = EXCLUDED.run_id;
  PERFORM public.run_switch('run_admin', v_was = 'on');
END;
$$;
REVOKE ALL ON FUNCTION public.place_rider(UUID, DATE, TEXT, UUID) FROM PUBLIC, anon, authenticated;

-- A student changes their run after the office published that day (returns stay
-- open until that morning): move them straight away.
CREATE OR REPLACE FUNCTION public.weekly_schedules_move_rider()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_date DATE := public.schedule_row_date(NEW.week_start, NEW.day_of_week);
  v_leg TEXT;
BEGIN
  IF v_date < public.pk_today() OR current_setting('ee.run_admin', true) = 'on' THEN RETURN NULL; END IF;
  FOREACH v_leg IN ARRAY ARRAY['morning', 'evening'] LOOP
    IF TG_OP = 'INSERT' OR NEW.pickup_point_id IS DISTINCT FROM OLD.pickup_point_id
       OR (v_leg = 'morning' AND NEW.morning_run_id IS DISTINCT FROM OLD.morning_run_id)
       OR (v_leg = 'evening' AND NEW.evening_run_id IS DISTINCT FROM OLD.evening_run_id) THEN
      IF EXISTS (SELECT 1 FROM public.run_riders WHERE student_id = NEW.student_id AND run_date = v_date AND leg = v_leg)
         OR EXISTS (SELECT 1 FROM public.run_trips WHERE run_date = v_date AND leg = v_leg) THEN
        PERFORM public.place_rider(NEW.student_id, v_date, v_leg);
      END IF;
    END IF;
  END LOOP;
  RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS weekly_schedules_move_rider ON public.weekly_schedules;
CREATE TRIGGER weekly_schedules_move_rider AFTER INSERT OR UPDATE ON public.weekly_schedules
  FOR EACH ROW EXECUTE FUNCTION public.weekly_schedules_move_rider();

-- The office changes a stop's time: students' coming days show the new one.
CREATE OR REPLACE FUNCTION public.run_stops_new_time()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_leg TEXT; v_was TEXT := COALESCE(current_setting('ee.run_admin', true), 'off');
BEGIN
  SELECT leg INTO v_leg FROM public.runs WHERE id = NEW.run_id;
  PERFORM public.run_switch('run_admin', true);
  IF v_leg = 'morning' AND NEW.kind = 'stop' THEN
    UPDATE public.weekly_schedules w SET morning_departure = NEW.stop_time
    FROM public.profiles p
    WHERE p.id = w.student_id AND w.morning_run_id = NEW.run_id AND COALESCE(w.pickup_point_id, p.pickup_point_id) = NEW.pickup_point_id
      AND public.schedule_row_date(w.week_start, w.day_of_week) > public.pk_today();
    UPDATE public.run_riders SET stop_time = NEW.stop_time
    WHERE run_id = NEW.run_id AND pickup_point_id = NEW.pickup_point_id AND run_date > public.pk_today() AND status IN ('booked', 'skipped');
  ELSIF v_leg = 'evening' AND NEW.kind = 'campus' THEN
    UPDATE public.weekly_schedules w SET evening_departure = NEW.stop_time
    FROM public.profiles p
    WHERE p.id = w.student_id AND w.evening_run_id = NEW.run_id AND p.route_id = NEW.route_id
      AND public.schedule_row_date(w.week_start, w.day_of_week) > public.pk_today();
    UPDATE public.run_riders SET stop_time = NEW.stop_time
    WHERE run_id = NEW.run_id AND route_id = NEW.route_id AND run_date > public.pk_today() AND status IN ('booked', 'skipped');
  END IF;
  UPDATE public.run_trips t SET starts_at = (
    SELECT MIN(s.stop_time) FROM public.run_stops s
    WHERE s.run_id = t.run_id AND s.kind = CASE t.leg WHEN 'morning' THEN 'stop' ELSE 'campus' END)
  WHERE t.run_id = NEW.run_id AND t.run_date > public.pk_today() AND t.started_at IS NULL;
  PERFORM public.run_switch('run_admin', v_was = 'on');
  RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS run_stops_new_time ON public.run_stops;
CREATE TRIGGER run_stops_new_time AFTER UPDATE OF stop_time ON public.run_stops
  FOR EACH ROW WHEN (NEW.stop_time IS DISTINCT FROM OLD.stop_time) EXECUTE FUNCTION public.run_stops_new_time();

-- ---------------------------------------------------------------------------
-- run_riders: what each person may change, and honest times.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.run_riders_guard()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_new public.run_riders%ROWTYPE := NEW;
BEGIN
  IF current_setting('ee.run_admin', true) IS DISTINCT FROM 'on' AND NOT public.is_privileged() THEN
    IF public.drives_trip(OLD.trip_id) THEN
      -- The day itself, plus the next day for ticks that were waiting for signal.
      IF OLD.run_date NOT IN (public.pk_today(), public.pk_today() - 1) THEN
        RAISE EXCEPTION 'This trip is closed.' USING ERRCODE = 'insufficient_privilege';
      END IF;
      IF v_new.status IS DISTINCT FROM OLD.status AND (v_new.status = 'skipped' OR OLD.status = 'skipped') THEN
        RAISE EXCEPTION 'This student said they are not riding. Add them as a walk-on if they came.' USING ERRCODE = 'check_violation';
      END IF;
      NEW := OLD;
      NEW.status := v_new.status;
      NEW.told_reason := v_new.told_reason;
      NEW.van_arrived_at := v_new.van_arrived_at;
      NEW.boarded_at := v_new.boarded_at;
      NEW.dropped_at := v_new.dropped_at;
      NEW.marked_at := v_new.marked_at;
    ELSE
      -- The student: only "yes, I'm riding".
      NEW := OLD;
      IF OLD.status = 'booked' THEN NEW.seat_confirmed := v_new.seat_confirmed; END IF;
    END IF;
  END IF;

  -- The tap's own time counts, if it is from that day and not in the future.
  IF NEW.van_arrived_at IS DISTINCT FROM OLD.van_arrived_at AND NEW.van_arrived_at IS NOT NULL THEN
    NEW.van_arrived_at := CASE WHEN OLD.van_arrived_at IS NOT NULL AND NOT public.is_privileged() THEN OLD.van_arrived_at
                               ELSE public.trip_stamp_time(NEW.van_arrived_at, NEW.run_date) END;
  END IF;
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    NEW.marked_at := public.trip_stamp_time(CASE WHEN NEW.marked_at IS DISTINCT FROM OLD.marked_at THEN NEW.marked_at END, NEW.run_date);
    NEW.marked_by := auth.uid();
    NEW.boarded_at := CASE WHEN NEW.status = 'boarded' THEN public.trip_stamp_time(COALESCE(NEW.boarded_at, NEW.marked_at), NEW.run_date) END;
    IF NEW.status <> 'boarded' THEN NEW.dropped_at := NULL; END IF;
    IF NEW.status <> 'told' THEN NEW.told_reason := NULL; END IF;
  ELSE
    NEW.boarded_at := OLD.boarded_at;
  END IF;
  IF NEW.dropped_at IS DISTINCT FROM OLD.dropped_at AND NEW.dropped_at IS NOT NULL THEN
    NEW.dropped_at := public.trip_stamp_time(NEW.dropped_at, NEW.run_date);
  END IF;
  IF NEW.seat_confirmed IS DISTINCT FROM OLD.seat_confirmed THEN
    NEW.confirmed_at := CASE WHEN NEW.seat_confirmed THEN NOW() END;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS run_riders_guard ON public.run_riders;
CREATE TRIGGER run_riders_guard BEFORE UPDATE ON public.run_riders
  FOR EACH ROW EXECUTE FUNCTION public.run_riders_guard();

-- ---------------------------------------------------------------------------
-- Keep daily_assignments (one row per student per day) in step, for every
-- screen that still reads it. It follows the morning ride; on a day with only
-- a return it follows that. Missing the gate home is not an absence.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.sync_ride_day(p_student UUID, p_date DATE)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_was TEXT := COALESCE(current_setting('ee.run_sync', true), 'off');
  r public.run_riders%ROWTYPE;
  t public.run_trips%ROWTYPE;
  v_att TEXT;
BEGIN
  SELECT * INTO r FROM public.run_riders
  WHERE student_id = p_student AND run_date = p_date AND trip_id IS NOT NULL AND status <> 'skipped'
  ORDER BY (leg = 'morning') DESC LIMIT 1;
  PERFORM public.run_switch('run_sync', true);
  IF r.id IS NULL THEN
    DELETE FROM public.daily_assignments WHERE student_id = p_student AND assignment_date = p_date;
  ELSE
    SELECT * INTO t FROM public.run_trips WHERE id = r.trip_id;
    v_att := CASE WHEN r.status = 'boarded' THEN 'present' WHEN r.leg = 'morning' AND r.status IN ('missed', 'told') THEN 'absent' END;
    INSERT INTO public.daily_assignments AS d
      (student_id, assignment_date, route_id, coaster_id, driver_id, driver_name, driver_contact, seat_confirmed, confirmed_at,
       attendance_status, attendance_marked_at, attendance_marked_by, driver_arrived_at, picked_up_at, late_cancel_reason)
    VALUES
      (p_student, p_date, r.route_id, t.coaster_id, t.driver_id, COALESCE(t.driver_name, ''), COALESCE(t.driver_contact, ''), r.seat_confirmed, r.confirmed_at,
       v_att, CASE WHEN v_att IS NOT NULL THEN r.marked_at END, CASE WHEN v_att IS NOT NULL THEN r.marked_by END,
       r.van_arrived_at, r.boarded_at, CASE WHEN v_att = 'absent' AND r.status = 'told' THEN COALESCE(r.told_reason, 'Told the driver') END)
    ON CONFLICT (student_id, assignment_date) DO UPDATE SET
      route_id = EXCLUDED.route_id, coaster_id = EXCLUDED.coaster_id, driver_id = EXCLUDED.driver_id,
      driver_name = EXCLUDED.driver_name, driver_contact = EXCLUDED.driver_contact,
      seat_confirmed = EXCLUDED.seat_confirmed, confirmed_at = EXCLUDED.confirmed_at,
      attendance_status = EXCLUDED.attendance_status, attendance_marked_at = EXCLUDED.attendance_marked_at, attendance_marked_by = EXCLUDED.attendance_marked_by,
      driver_arrived_at = EXCLUDED.driver_arrived_at, picked_up_at = EXCLUDED.picked_up_at, late_cancel_reason = EXCLUDED.late_cancel_reason;
  END IF;
  PERFORM public.run_switch('run_sync', v_was = 'on');
END;
$$;
REVOKE ALL ON FUNCTION public.sync_ride_day(UUID, DATE) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.run_riders_sync()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.sync_ride_day(COALESCE(NEW.student_id, OLD.student_id), COALESCE(NEW.run_date, OLD.run_date));
  RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS run_riders_sync ON public.run_riders;
CREATE TRIGGER run_riders_sync AFTER INSERT OR UPDATE OR DELETE ON public.run_riders
  FOR EACH ROW EXECUTE FUNCTION public.run_riders_sync();

-- The office swaps a van or driver on a trip.
CREATE OR REPLACE FUNCTION public.run_trips_sync()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.sync_ride_day(r.student_id, r.run_date) FROM public.run_riders r WHERE r.trip_id = NEW.id;
  RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS run_trips_sync ON public.run_trips;
CREATE TRIGGER run_trips_sync AFTER UPDATE OF coaster_id, driver_id, driver_name, driver_contact ON public.run_trips
  FOR EACH ROW EXECUTE FUNCTION public.run_trips_sync();

-- The copy arrives ready-made, so the old table's own guards stand aside for it.
DROP TRIGGER IF EXISTS daily_assignments_guard_update ON public.daily_assignments;
CREATE TRIGGER daily_assignments_guard_update BEFORE UPDATE ON public.daily_assignments
  FOR EACH ROW WHEN (current_setting('ee.run_sync', true) IS DISTINCT FROM 'on') EXECUTE FUNCTION public.daily_assignments_guard_update();
DROP TRIGGER IF EXISTS daily_assignments_pickup_times ON public.daily_assignments;
CREATE TRIGGER daily_assignments_pickup_times BEFORE UPDATE ON public.daily_assignments
  FOR EACH ROW WHEN (current_setting('ee.run_sync', true) IS DISTINCT FROM 'on') EXECUTE FUNCTION public.daily_assignments_pickup_times();
DROP TRIGGER IF EXISTS daily_assignments_give_freed_seat ON public.daily_assignments;
CREATE TRIGGER daily_assignments_give_freed_seat AFTER DELETE ON public.daily_assignments
  FOR EACH ROW WHEN (current_setting('ee.run_sync', true) IS DISTINCT FROM 'on') EXECUTE FUNCTION public.daily_assignments_give_freed_seat();

-- "Yes, I'm riding" tapped on today's student screen reaches the driver's list.
CREATE OR REPLACE FUNCTION public.daily_assignments_confirm_runs()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.run_switch('run_admin', true);
  UPDATE public.run_riders SET seat_confirmed = NEW.seat_confirmed
  WHERE student_id = NEW.student_id AND run_date = NEW.assignment_date AND status = 'booked';
  PERFORM public.run_switch('run_admin', false);
  RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS daily_assignments_confirm_runs ON public.daily_assignments;
CREATE TRIGGER daily_assignments_confirm_runs AFTER UPDATE OF seat_confirmed ON public.daily_assignments
  FOR EACH ROW WHEN (NEW.seat_confirmed IS DISTINCT FROM OLD.seat_confirmed AND current_setting('ee.run_sync', true) IS DISTINCT FROM 'on')
  EXECUTE FUNCTION public.daily_assignments_confirm_runs();

-- ---------------------------------------------------------------------------
-- Not riding, paused seats and holidays. The driver still sees who said they
-- aren't coming, so the row stays as 'skipped' instead of disappearing.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.skip_run_rides(p_student UUID, p_from DATE, p_to DATE)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_was TEXT := COALESCE(current_setting('ee.run_admin', true), 'off');
BEGIN
  PERFORM public.run_switch('run_admin', true);
  UPDATE public.run_riders SET status = 'skipped', seat_confirmed = false
  WHERE student_id = p_student AND run_date BETWEEN p_from AND p_to AND status = 'booked';
  PERFORM public.run_switch('run_admin', v_was = 'on');
END;
$$;
REVOKE ALL ON FUNCTION public.skip_run_rides(UUID, DATE, DATE) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.ride_skips_free_seat()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.skip_run_rides(NEW.student_id, NEW.skip_date, NEW.skip_date);
  DELETE FROM public.daily_assignments
  WHERE student_id = NEW.student_id
    AND assignment_date = NEW.skip_date
    AND attendance_status IS NULL;
  RETURN NEW;
END;
$$;

-- Changed their mind before the cutoff: back on the list.
CREATE OR REPLACE FUNCTION public.ride_skips_take_back()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_leg TEXT;
BEGIN
  FOR v_leg IN SELECT leg FROM public.run_riders
    WHERE student_id = OLD.student_id AND run_date = OLD.skip_date AND status = 'skipped' AND run_date >= public.pk_today() LOOP
    PERFORM public.place_rider(OLD.student_id, OLD.skip_date, v_leg);
  END LOOP;
  RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS ride_skips_take_back ON public.ride_skips;
CREATE TRIGGER ride_skips_take_back AFTER DELETE ON public.ride_skips
  FOR EACH ROW EXECUTE FUNCTION public.ride_skips_take_back();

CREATE OR REPLACE FUNCTION public.seat_pauses_free_seats()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.skip_run_rides(NEW.student_id, GREATEST(NEW.start_date, public.pk_today() + 1), NEW.end_date);
  DELETE FROM public.daily_assignments
  WHERE student_id = NEW.student_id
    AND assignment_date BETWEEN NEW.start_date AND NEW.end_date
    AND assignment_date > (NOW() AT TIME ZONE 'Asia/Karachi')::DATE
    AND attendance_status IS NULL;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.holidays_cancel_trips()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  DELETE FROM public.run_riders WHERE run_date = NEW.date AND status IN ('booked', 'skipped') AND van_arrived_at IS NULL;
  DELETE FROM public.run_trips t WHERE t.run_date = NEW.date AND t.started_at IS NULL
    AND NOT EXISTS (SELECT 1 FROM public.run_riders r WHERE r.trip_id = t.id);
  DELETE FROM public.daily_assignments
  WHERE assignment_date = NEW.date
    AND attendance_status IS NULL;
  RETURN NEW;
END;
$$;

-- "Can't make it" in the student app: when the day has runs, mark those rides.
-- (daily_assignments then follows, and the usual late-cancel rules apply.)
CREATE OR REPLACE FUNCTION public.late_cancel_runs()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.run_switch('run_admin', true);
  UPDATE public.run_riders SET status = 'told', told_reason = NEW.late_cancel_reason
  WHERE student_id = NEW.student_id AND run_date = NEW.assignment_date AND status = 'booked' AND van_arrived_at IS NULL;
  PERFORM public.run_switch('run_admin', false);
  RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS daily_assignments_late_cancel_runs ON public.daily_assignments;
CREATE TRIGGER daily_assignments_late_cancel_runs AFTER UPDATE OF late_cancel_reason ON public.daily_assignments
  FOR EACH ROW WHEN (NEW.late_cancel_reason IS NOT NULL AND OLD.late_cancel_reason IS NULL AND current_setting('ee.run_sync', true) IS DISTINCT FROM 'on')
  EXECUTE FUNCTION public.late_cancel_runs();

-- ---------------------------------------------------------------------------
-- Trip updates and the live map, per trip. Finishing run 1 no longer tells
-- run 2's riders that their van has arrived.
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "Students read their trip events" ON public.trip_events;
CREATE POLICY "Students read their trip events"
  ON public.trip_events FOR SELECT TO authenticated
  USING (
    CASE WHEN trip_id IS NOT NULL THEN public.rides_trip(trip_id)
    ELSE EXISTS (
      SELECT 1 FROM public.daily_assignments d
      WHERE d.student_id = auth.uid()
        AND d.driver_id = trip_events.driver_id
        AND d.assignment_date = trip_events.trip_date
    ) END
  );

-- "a_" so the trip is marked before anything else looks at it.
CREATE OR REPLACE FUNCTION public.trip_events_mark_trip()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.kind = 'on_the_way' THEN
    UPDATE public.run_trips SET started_at = COALESCE(started_at, NEW.created_at), finished_at = NULL WHERE id = NEW.trip_id;
  ELSE
    UPDATE public.run_trips SET started_at = COALESCE(started_at, NEW.created_at), finished_at = NEW.created_at WHERE id = NEW.trip_id;
  END IF;
  RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS trip_events_a_mark_trip ON public.trip_events;
CREATE TRIGGER trip_events_a_mark_trip AFTER INSERT ON public.trip_events
  FOR EACH ROW WHEN (NEW.trip_id IS NOT NULL AND NEW.kind IN ('on_the_way', 'arrived')) EXECUTE FUNCTION public.trip_events_mark_trip();

-- As in 20261208000000_van_location_trip_gate.sql, plus: when one of the
-- driver's runs is under way, the location belongs to that run.
CREATE OR REPLACE FUNCTION public.van_locations_stamp()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $$
DECLARE v_trip UUID; v_leg TEXT;
BEGIN
  NEW.updated_at := NOW();
  NEW.trip_date := (NOW() AT TIME ZONE 'Asia/Karachi')::DATE;
  SELECT id, leg INTO v_trip, v_leg FROM public.run_trips
  WHERE driver_id = NEW.driver_id AND run_date = NEW.trip_date AND started_at IS NOT NULL AND finished_at IS NULL
  ORDER BY started_at DESC LIMIT 1;
  NEW.trip_id := v_trip;
  IF v_trip IS NOT NULL THEN
    NEW.leg := v_leg;
    RETURN NEW;
  END IF;
  IF NOT public.is_privileged() AND NOT public.van_trip_live(NEW.driver_id, NEW.trip_date, NEW.leg) THEN
    RAISE EXCEPTION 'No trip is running, so the location was not shared.' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

DROP POLICY IF EXISTS "Riders see their van" ON public.van_locations;
CREATE POLICY "Riders see their van"
  ON public.van_locations FOR SELECT TO authenticated
  USING (
    updated_at > NOW() - INTERVAL '10 minutes'
    AND CASE WHEN trip_id IS NOT NULL THEN public.sees_trip_van(trip_id)
    ELSE public.van_trip_live(van_locations.driver_id, van_locations.trip_date, van_locations.leg)
      AND EXISTS (
        SELECT 1 FROM public.daily_assignments da
        WHERE da.student_id = auth.uid()
          AND da.driver_id = van_locations.driver_id
          AND da.assignment_date = van_locations.trip_date
          AND da.attendance_status IS DISTINCT FROM 'absent'
      ) END
  );

-- A late "arrived" for run 1 must not remove run 2's live location.
CREATE OR REPLACE FUNCTION public.trip_events_clear_location()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  DELETE FROM public.van_locations
  WHERE driver_id = NEW.driver_id AND trip_date = NEW.trip_date AND leg = NEW.leg
    AND trip_id IS NOT DISTINCT FROM NEW.trip_id;
  RETURN NULL;
END;
$$;

-- ---------------------------------------------------------------------------
-- Van check: only the office clears a held van, and a new fault holds it again.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.vehicle_checks_clear_guard()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF public.is_privileged() THEN
    IF TG_OP = 'UPDATE' AND NEW.cleared_at IS NOT NULL AND OLD.cleared_at IS NULL THEN
      NEW.cleared_at := NOW();
      NEW.cleared_by := auth.uid();
    END IF;
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.cleared_at := NULL; NEW.cleared_by := NULL; NEW.cleared_note := NULL;
  ELSE
    NEW.cleared_at := OLD.cleared_at; NEW.cleared_by := OLD.cleared_by; NEW.cleared_note := OLD.cleared_note;
    IF (OLD.brakes_ok AND NOT NEW.brakes_ok) OR (OLD.tyres_ok AND NOT NEW.tyres_ok) THEN
      NEW.cleared_at := NULL; NEW.cleared_by := NULL; NEW.cleared_note := NULL;
    END IF;
    -- On a day with runs, a driver can't lift the hold by ticking the fault away.
    IF OLD.cleared_at IS NULL AND EXISTS (SELECT 1 FROM public.run_trips WHERE driver_id = OLD.driver_id AND run_date = OLD.check_date) THEN
      NEW.brakes_ok := OLD.brakes_ok AND NEW.brakes_ok;
      NEW.tyres_ok := OLD.tyres_ok AND NEW.tyres_ok;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS vehicle_checks_clear_guard ON public.vehicle_checks;
CREATE TRIGGER vehicle_checks_clear_guard BEFORE INSERT OR UPDATE ON public.vehicle_checks
  FOR EACH ROW EXECUTE FUNCTION public.vehicle_checks_clear_guard();

-- Why this trip can't start yet: 'held', 'no_check', or empty when it can.
CREATE OR REPLACE FUNCTION public.trip_start_block(p_trip UUID)
RETURNS TEXT LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE
    WHEN EXISTS (
      SELECT 1 FROM public.vehicle_checks c
      WHERE c.check_date = t.run_date AND (c.coaster_id = t.coaster_id OR (c.coaster_id IS NULL AND c.driver_id = t.driver_id))
        AND NOT (c.brakes_ok AND c.tyres_ok) AND c.cleared_at IS NULL
    ) THEN 'held'
    WHEN NOT EXISTS (SELECT 1 FROM public.vehicle_checks c WHERE c.check_date = t.run_date AND c.driver_id = t.driver_id) THEN 'no_check'
  END
  FROM public.run_trips t
  WHERE t.id = p_trip AND (t.driver_id = auth.uid() OR public.is_privileged())
$$;
REVOKE ALL ON FUNCTION public.trip_start_block(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.trip_start_block(UUID) TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- The driver's whole day in one call: trips, stops in order, riders.
-- Phone numbers only for today, as before.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.driver_day(p_date DATE)
RETURNS JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', t.id, 'run_id', t.run_id, 'name', t.name, 'leg', t.leg, 'starts_at', t.starts_at,
    'started_at', t.started_at, 'finished_at', t.finished_at,
    'coaster_id', t.coaster_id, 'coaster_number', c.coaster_number, 'seats', c.seat_capacity,
    'stops', (
      SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'id', s.id, 'kind', s.kind, 'position', s.position, 'time', s.stop_time,
        'pickup_point_id', s.pickup_point_id, 'route_id', s.route_id, 'name', COALESCE(pp.name, ro.name),
        'latitude', pp.latitude, 'longitude', pp.longitude
      ) ORDER BY s.position, s.stop_time NULLS LAST, s.id), '[]')
      FROM public.run_stops s
      LEFT JOIN public.pickup_points pp ON pp.id = s.pickup_point_id
      LEFT JOIN public.routes ro ON ro.id = s.route_id
      WHERE s.run_id = t.run_id
    ),
    'riders', (
      SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'id', r.id, 'student_id', r.student_id, 'name', p.full_name,
        'phone', CASE WHEN t.run_date = public.pk_today() THEN p.phone END,
        'route_id', r.route_id, 'pickup_point_id', r.pickup_point_id, 'stop_name', r.stop_name, 'stop_time', r.stop_time,
        'status', r.status, 'confirmed', r.seat_confirmed, 'walk_on', r.walk_on,
        'van_arrived_at', r.van_arrived_at, 'boarded_at', r.boarded_at, 'dropped_at', r.dropped_at, 'marked_at', r.marked_at
      ) ORDER BY r.stop_time NULLS LAST, p.full_name), '[]')
      FROM public.run_riders r JOIN public.profiles p ON p.id = r.student_id
      WHERE r.trip_id = t.id
    )
  ) ORDER BY t.starts_at NULLS LAST, t.name), '[]')
  FROM public.run_trips t
  LEFT JOIN public.coasters c ON c.id = t.coaster_id
  WHERE t.driver_id = auth.uid() AND t.run_date = p_date AND public.is_active_driver(auth.uid())
$$;
REVOKE ALL ON FUNCTION public.driver_day(DATE) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.driver_day(DATE) TO authenticated;

-- ---------------------------------------------------------------------------
-- Walk-ons: a registered student who isn't on this trip's list.
-- ---------------------------------------------------------------------------
-- Name, campus and stop only; never a phone number. At least 3 letters of the
-- name, and only while the driver has that trip today.
CREATE OR REPLACE FUNCTION public.walk_on_search(p_trip UUID, p_query TEXT)
RETURNS TABLE (student_id UUID, full_name TEXT, campus TEXT, stop_name TEXT, on_this_trip BOOLEAN)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p.id, p.full_name::TEXT, ro.name::TEXT, pp.name::TEXT,
    EXISTS (SELECT 1 FROM public.run_riders r WHERE r.student_id = p.id AND r.trip_id = p_trip AND r.status <> 'skipped')
  FROM public.profiles p
  LEFT JOIN public.routes ro ON ro.id = p.route_id
  LEFT JOIN public.pickup_points pp ON pp.id = p.pickup_point_id
  WHERE public.drives_trip(p_trip)
    AND EXISTS (SELECT 1 FROM public.run_trips t WHERE t.id = p_trip AND t.run_date = public.pk_today())
    AND char_length(btrim(COALESCE(p_query, ''))) >= 3
    AND p.status = 'active'
    AND strpos(lower(p.full_name), lower(btrim(p_query))) > 0
  ORDER BY p.full_name LIMIT 8
$$;

CREATE OR REPLACE FUNCTION public.add_walk_on(p_trip UUID, p_student UUID, p_point UUID DEFAULT NULL, p_at TIMESTAMPTZ DEFAULT NULL)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  t public.run_trips%ROWTYPE;
  v_old public.run_riders%ROWTYPE;
  v_student public.profiles%ROWTYPE;
  v_point UUID;
  v_at TIMESTAMPTZ;
  v_id UUID;
BEGIN
  SELECT * INTO t FROM public.run_trips WHERE id = p_trip FOR UPDATE;
  IF t.id IS NULL OR NOT public.drives_trip(p_trip) OR t.run_date <> public.pk_today() THEN
    RAISE EXCEPTION 'You can only add riders to your own trip today.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  SELECT * INTO v_student FROM public.profiles WHERE id = p_student AND status = 'active';
  IF v_student.id IS NULL THEN
    RAISE EXCEPTION 'Only active students can board.' USING ERRCODE = 'check_violation';
  END IF;
  SELECT * INTO v_old FROM public.run_riders WHERE student_id = p_student AND run_date = t.run_date AND leg = t.leg FOR UPDATE;
  IF v_old.status = 'boarded' THEN
    RAISE EXCEPTION '%', CASE WHEN v_old.trip_id = p_trip THEN 'Already on this van.' ELSE 'Already marked on another van today.' END USING ERRCODE = 'check_violation';
  END IF;
  -- A booked rider on this trip already has a seat counted.
  IF NOT COALESCE(v_old.trip_id = p_trip AND v_old.status = 'booked', false) AND public.trip_seats_left(p_trip) <= 0 THEN
    RAISE EXCEPTION 'Every seat on this van is taken.' USING ERRCODE = 'check_violation';
  END IF;
  v_point := COALESCE(p_point, v_old.pickup_point_id, v_student.pickup_point_id);
  v_at := public.trip_stamp_time(p_at, t.run_date);

  PERFORM public.run_switch('run_admin', true);
  INSERT INTO public.run_riders AS r
    (student_id, run_date, leg, run_id, trip_id, route_id, pickup_point_id, stop_name, stop_time, status, walk_on, before_walk_on, boarded_at, marked_at, marked_by)
  VALUES (p_student, t.run_date, t.leg, t.run_id, p_trip, v_student.route_id, v_point,
    (SELECT name FROM public.pickup_points WHERE id = v_point), public.run_time_for(t.run_id, v_point, v_student.route_id),
    'boarded', true, NULL, v_at, v_at, auth.uid())
  ON CONFLICT (student_id, run_date, leg) DO UPDATE SET
    before_walk_on = jsonb_build_object('run_id', r.run_id, 'trip_id', r.trip_id, 'pickup_point_id', r.pickup_point_id, 'stop_name', r.stop_name,
      'stop_time', r.stop_time, 'status', r.status, 'told_reason', r.told_reason, 'van_arrived_at', r.van_arrived_at, 'marked_at', r.marked_at),
    run_id = EXCLUDED.run_id, trip_id = EXCLUDED.trip_id, pickup_point_id = EXCLUDED.pickup_point_id, stop_name = EXCLUDED.stop_name,
    stop_time = EXCLUDED.stop_time, status = 'boarded', walk_on = true, van_arrived_at = NULL, marked_at = EXCLUDED.marked_at, boarded_at = EXCLUDED.boarded_at
  RETURNING r.id INTO v_id;
  PERFORM public.run_switch('run_admin', false);
  RETURN v_id;
END;
$$;

-- Wrong person: take them off again and put back what was there before.
CREATE OR REPLACE FUNCTION public.remove_walk_on(p_rider UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r public.run_riders%ROWTYPE; b JSONB;
BEGIN
  SELECT * INTO r FROM public.run_riders WHERE id = p_rider FOR UPDATE;
  IF r.id IS NULL OR NOT r.walk_on OR r.run_date <> public.pk_today() OR NOT public.drives_trip(r.trip_id) THEN
    RAISE EXCEPTION 'You can only remove walk-ons from your own trip today.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  b := r.before_walk_on;
  PERFORM public.run_switch('run_admin', true);
  IF b IS NULL THEN
    DELETE FROM public.run_riders WHERE id = p_rider;
  ELSE
    UPDATE public.run_riders SET walk_on = false, before_walk_on = NULL,
      run_id = (b ->> 'run_id')::UUID, trip_id = (SELECT id FROM public.run_trips WHERE id = (b ->> 'trip_id')::UUID),
      pickup_point_id = (b ->> 'pickup_point_id')::UUID, stop_name = b ->> 'stop_name', stop_time = (b ->> 'stop_time')::TIME,
      status = b ->> 'status', told_reason = b ->> 'told_reason', van_arrived_at = (b ->> 'van_arrived_at')::TIMESTAMPTZ, marked_at = (b ->> 'marked_at')::TIMESTAMPTZ
    WHERE id = p_rider;
  END IF;
  PERFORM public.run_switch('run_admin', false);
END;
$$;

-- ---------------------------------------------------------------------------
-- Publishing a day: the office's vans, then every student who picked a run.
--   p_trips  [{"run_id", "coaster_id", "driver_id"}]
--   p_places [{"student_id", "run_id", "coaster_id"}]  (optional choices)
--   p_drop   [run_trips.id]  vans to take off a run; their riders move to
--            another van on it, or wait. Not once the van has started.
-- Students without a chosen van get the first free seat on their run, or wait.
-- Rides a driver has already dealt with are never changed. All or nothing.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.publish_runs(p_date DATE, p_trips JSONB, p_places JSONB DEFAULT '[]', p_drop JSONB DEFAULT '[]')
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE x RECORD;
BEGIN
  IF NOT public.is_privileged() OR NOT public.admin_may('operations') THEN
    RAISE EXCEPTION 'Only operations staff can publish runs.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_date < public.pk_today() THEN RAISE EXCEPTION 'That day is over.' USING ERRCODE = 'check_violation'; END IF;
  IF EXISTS (SELECT 1 FROM public.holidays WHERE date = p_date) THEN RAISE EXCEPTION 'That is a no-service day.' USING ERRCODE = 'check_violation'; END IF;

  FOR x IN SELECT t.id, t.name, t.started_at, c.coaster_number FROM jsonb_array_elements_text(p_drop) AS j(id)
    JOIN public.run_trips t ON t.id = j.id::UUID AND t.run_date = p_date LEFT JOIN public.coasters c ON c.id = t.coaster_id FOR UPDATE OF t
  LOOP
    IF x.started_at IS NOT NULL OR EXISTS (SELECT 1 FROM public.run_riders WHERE trip_id = x.id AND status = 'boarded') THEN
      RAISE EXCEPTION '% has already started %, so it can''t be taken off.', COALESCE(x.coaster_number, 'That van'), x.name USING ERRCODE = 'check_violation';
    END IF;
    DELETE FROM public.run_trips WHERE id = x.id;
  END LOOP;

  FOR x IN SELECT r.id AS run_id, r.name, r.leg, r.active, r.weekdays, c.id AS coaster_id, d.id AS driver_id, d.full_name, d.phone,
      (SELECT MIN(s.stop_time) FROM public.run_stops s WHERE s.run_id = r.id AND s.kind = CASE r.leg WHEN 'morning' THEN 'stop' ELSE 'campus' END) AS starts_at
    FROM jsonb_to_recordset(p_trips) AS j(run_id UUID, coaster_id UUID, driver_id UUID)
    LEFT JOIN public.runs r ON r.id = j.run_id LEFT JOIN public.coasters c ON c.id = j.coaster_id
    LEFT JOIN public.drivers d ON d.id = j.driver_id AND d.active
  LOOP
    IF x.run_id IS NULL OR x.coaster_id IS NULL OR x.driver_id IS NULL THEN
      RAISE EXCEPTION 'Every van needs a run and an active driver.' USING ERRCODE = 'check_violation';
    END IF;
    IF NOT x.active OR (x.weekdays IS NOT NULL AND NOT EXTRACT(ISODOW FROM p_date)::SMALLINT = ANY (x.weekdays)) THEN
      RAISE EXCEPTION '% does not run that day.', x.name USING ERRCODE = 'check_violation';
    END IF;
    INSERT INTO public.run_trips AS t (run_id, run_date, leg, name, starts_at, coaster_id, driver_id, driver_name, driver_contact)
    VALUES (x.run_id, p_date, x.leg, x.name, x.starts_at, x.coaster_id, x.driver_id, x.full_name, x.phone)
    ON CONFLICT (run_id, run_date, coaster_id) DO UPDATE SET
      driver_id = EXCLUDED.driver_id, driver_name = EXCLUDED.driver_name, driver_contact = EXCLUDED.driver_contact, name = EXCLUDED.name, starts_at = EXCLUDED.starts_at
    WHERE t.started_at IS NULL;
  END LOOP;

  FOR x IN SELECT j.student_id, r.leg, t.id AS trip_id
    FROM jsonb_to_recordset(p_places) AS j(student_id UUID, run_id UUID, coaster_id UUID)
    JOIN public.runs r ON r.id = j.run_id
    JOIN public.run_trips t ON t.run_id = j.run_id AND t.run_date = p_date AND t.coaster_id = j.coaster_id
  LOOP
    PERFORM public.place_rider(x.student_id, p_date, x.leg, x.trip_id);
  END LOOP;

  -- Everyone else who picked a run, plus anyone whose choice has changed.
  FOR x IN
    SELECT DISTINCT q.student_id, q.leg, q.full_name FROM (
      SELECT w.student_id, l.leg, p.full_name
      FROM public.weekly_schedules w
      JOIN public.profiles p ON p.id = w.student_id AND p.status = 'active'
      CROSS JOIN LATERAL (VALUES ('morning', w.morning_run_id), ('evening', w.evening_run_id)) AS l(leg, run_id)
      WHERE l.run_id IS NOT NULL AND w.week_start = p_date - (EXTRACT(ISODOW FROM p_date)::INT - 1)
        AND lower(w.day_of_week) = lower(to_char(p_date, 'FMDay'))
      UNION ALL
      SELECT rr.student_id, rr.leg, p.full_name FROM public.run_riders rr JOIN public.profiles p ON p.id = rr.student_id WHERE rr.run_date = p_date
    ) q ORDER BY q.full_name, q.student_id
  LOOP
    PERFORM public.place_rider(x.student_id, p_date, x.leg);
  END LOOP;

  SELECT t.id, c.coaster_number, t.name INTO x FROM public.run_trips t JOIN public.coasters c ON c.id = t.coaster_id
  WHERE t.run_date = p_date AND public.trip_seats_left(t.id) < 0 LIMIT 1;
  IF FOUND THEN
    RAISE EXCEPTION '% has more riders than seats on %. Choose a bigger van or add one.', x.coaster_number, x.name USING ERRCODE = 'check_violation';
  END IF;

  RETURN (SELECT jsonb_build_object(
    'trips', (SELECT COUNT(*) FROM public.run_trips WHERE run_date = p_date),
    'riders', COUNT(*) FILTER (WHERE trip_id IS NOT NULL AND status <> 'skipped'),
    'waiting', COUNT(*) FILTER (WHERE trip_id IS NULL AND status = 'booked'),
    'skipped', COUNT(*) FILTER (WHERE status = 'skipped'))
    FROM public.run_riders WHERE run_date = p_date);
END;
$$;

-- ---------------------------------------------------------------------------
-- Saving a run with its stops in one go, so students never see half of it.
-- Runs as the person saving: the table rules above decide who may.
--   p_stops [{"kind", "place", "time"}] in driving order
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.save_run(p_id UUID, p_name TEXT, p_leg TEXT, p_weekdays SMALLINT[], p_active BOOLEAN, p_stops JSONB)
RETURNS UUID LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE v_id UUID := p_id;
BEGIN
  IF v_id IS NULL THEN
    INSERT INTO public.runs (name, leg, weekdays, active) VALUES (btrim(p_name), p_leg, p_weekdays, p_active) RETURNING id INTO v_id;
  ELSE
    UPDATE public.runs SET name = btrim(p_name), leg = p_leg, weekdays = p_weekdays, active = p_active WHERE id = v_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'That run no longer exists.' USING ERRCODE = 'check_violation'; END IF;
  END IF;
  DELETE FROM public.run_stops s WHERE s.run_id = v_id
    AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(p_stops) j WHERE (j ->> 'place')::UUID = COALESCE(s.pickup_point_id, s.route_id));
  INSERT INTO public.run_stops (run_id, kind, pickup_point_id, position, stop_time)
  SELECT v_id, 'stop', (j ->> 'place')::UUID, n, (j ->> 'time')::TIME FROM jsonb_array_elements(p_stops) WITH ORDINALITY AS x(j, n) WHERE j ->> 'kind' = 'stop'
  ON CONFLICT (run_id, pickup_point_id) DO UPDATE SET position = EXCLUDED.position, stop_time = EXCLUDED.stop_time;
  INSERT INTO public.run_stops (run_id, kind, route_id, position, stop_time)
  SELECT v_id, 'campus', (j ->> 'place')::UUID, n, (j ->> 'time')::TIME FROM jsonb_array_elements(p_stops) WITH ORDINALITY AS x(j, n) WHERE j ->> 'kind' = 'campus'
  ON CONFLICT (run_id, route_id) DO UPDATE SET position = EXCLUDED.position, stop_time = EXCLUDED.stop_time;
  RETURN v_id;
END;
$$;

-- ---------------------------------------------------------------------------
-- "Your driver" and ratings, per ride: the return can have another driver.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.my_run_driver(p_trip UUID)
RETURNS TABLE (first_name TEXT, coaster_number TEXT, driving_since SMALLINT, cnic_checked BOOLEAN, licence_valid BOOLEAN, police_checked BOOLEAN, rating NUMERIC, ratings INTEGER)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT split_part(d.full_name, ' ', 1), c.coaster_number, d.driving_since,
    d.cnic_checked_on IS NOT NULL,
    d.licence_checked_on IS NOT NULL AND (d.licence_expires_on IS NULL OR d.licence_expires_on >= t.run_date),
    d.police_check_on IS NOT NULL AND d.police_check_on >= t.run_date - 730,
    CASE WHEN r.n >= 3 THEN round(r.avg, 1) END, COALESCE(r.n, 0)::INTEGER
  FROM public.run_trips t
  JOIN public.drivers d ON d.id = t.driver_id
  LEFT JOIN public.coasters c ON c.id = t.coaster_id
  LEFT JOIN LATERAL (
    SELECT avg(rr.stars)::NUMERIC AS avg, count(*) AS n
    FROM public.ride_ratings rr
    WHERE rr.driver_id = d.id AND rr.trip_date > t.run_date - 90
  ) r ON true
  WHERE t.id = p_trip AND public.rides_trip(p_trip)
$$;

CREATE OR REPLACE FUNCTION public.ride_ratings_fill_trip()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF public.is_privileged() AND (NEW.driver_id IS NOT NULL OR NEW.coaster_id IS NOT NULL) THEN
    RETURN NEW;
  END IF;
  SELECT t.driver_id, t.coaster_id INTO NEW.driver_id, NEW.coaster_id
  FROM public.run_riders r JOIN public.run_trips t ON t.id = r.trip_id
  WHERE r.student_id = NEW.student_id AND r.run_date = NEW.trip_date AND r.leg = NEW.leg;
  IF NOT FOUND THEN
    SELECT da.driver_id, da.coaster_id INTO NEW.driver_id, NEW.coaster_id
    FROM public.daily_assignments da
    WHERE da.student_id = NEW.student_id AND da.assignment_date = NEW.trip_date
    LIMIT 1;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.run_time_for(UUID, UUID, UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.check_run_choice(UUID, TEXT, UUID, UUID, DATE) FROM PUBLIC, anon;

DO $$ DECLARE f TEXT; BEGIN
  FOREACH f IN ARRAY ARRAY['walk_on_search(uuid, text)', 'add_walk_on(uuid, uuid, uuid, timestamptz)', 'remove_walk_on(uuid)',
    'publish_runs(date, jsonb, jsonb, jsonb)', 'save_run(uuid, text, text, smallint[], boolean, jsonb)', 'my_run_driver(uuid)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated, service_role', f);
  END LOOP;
END $$;

COMMIT;
