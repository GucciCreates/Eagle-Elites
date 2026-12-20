-- ---------------------------------------------------------------------------
-- The sector board (agreed 2026-12-20).
--
--   sectors             where students study: a group of nearby campuses
--   home_routes         where they are picked up: an ordered list of stops
--   home_route_sectors  which sectors a home route's vans go to, and how long
--   shifts              a sector's arrival and departure times
--   shift_times         a place in the sector that keeps its own gate time
--   trip_loads          which riders a van takes, when lists are joined or split
--   shift_plans         the office's vans for a shift: one date, or every week
--
-- Home routes and sectors are separate lists. Only a trip joins one of each.
-- From them the app makes the runs: one per home route and shift, with a time
-- at every stop. Runs the office made by hand stay exactly as they are.
--
-- A van takes riders to one sector only, and a driver can no longer add
-- someone who belongs in another van: the app shows that student's own van.
--
-- Adds tables, columns and functions, and replaces some functions. Changes no
-- existing row. Safe to re-run.
-- Undo: supabase/rollback/20261223000000_sector_board_rollback.sql
-- ---------------------------------------------------------------------------
BEGIN;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.sectors (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 24),
  sort_order INTEGER NOT NULL DEFAULT 0,
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS sectors_name_once ON public.sectors (lower(btrim(name)));

ALTER TABLE public.routes ADD COLUMN IF NOT EXISTS sector_id UUID REFERENCES public.sectors(id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS public.home_routes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 30),
  area_id UUID REFERENCES public.pickup_zones(id) ON DELETE SET NULL,
  -- Home routes close enough to share a van when one is nearly empty or full.
  near UUID[] NOT NULL DEFAULT '{}',
  active BOOLEAN NOT NULL DEFAULT true,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS home_routes_name_once ON public.home_routes (lower(btrim(name)));

-- A home route's stops serve every campus, so they belong to no single one.
ALTER TABLE public.pickup_points
  ADD COLUMN IF NOT EXISTS home_route_id UUID REFERENCES public.home_routes(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS route_position SMALLINT,
  ADD COLUMN IF NOT EXISTS minutes_from_first SMALLINT CHECK (minutes_from_first IS NULL OR minutes_from_first BETWEEN 0 AND 240);
CREATE INDEX IF NOT EXISTS pickup_points_home_route_idx ON public.pickup_points (home_route_id, route_position) WHERE home_route_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.home_route_sectors (
  home_route_id UUID NOT NULL REFERENCES public.home_routes(id) ON DELETE CASCADE,
  sector_id UUID NOT NULL REFERENCES public.sectors(id) ON DELETE CASCADE,
  -- From the first stop to the sector's gates.
  minutes SMALLINT NOT NULL CHECK (minutes BETWEEN 5 AND 300),
  PRIMARY KEY (home_route_id, sector_id)
);

CREATE TABLE IF NOT EXISTS public.shifts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sector_id UUID NOT NULL REFERENCES public.sectors(id) ON DELETE CASCADE,
  leg TEXT NOT NULL CHECK (leg IN ('morning', 'evening')),
  name TEXT NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 20),
  -- Morning: students are at the gate by then. Return: the van leaves the gate.
  at_time TIME NOT NULL,
  -- Leave this much earlier in the morning, for traffic at that hour.
  extra_minutes SMALLINT NOT NULL DEFAULT 0 CHECK (extra_minutes BETWEEN 0 AND 120),
  weekdays SMALLINT[] CHECK (weekdays IS NULL OR (weekdays <@ ARRAY[1, 2, 3, 4, 5, 6, 7]::SMALLINT[] AND cardinality(weekdays) BETWEEN 1 AND 7)),
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS shifts_sector_idx ON public.shifts (sector_id, leg, at_time);

CREATE TABLE IF NOT EXISTS public.shift_times (
  shift_id UUID NOT NULL REFERENCES public.shifts(id) ON DELETE CASCADE,
  route_id UUID NOT NULL REFERENCES public.routes(id) ON DELETE CASCADE,
  at_time TIME NOT NULL,
  PRIMARY KEY (shift_id, route_id)
);

ALTER TABLE public.runs
  ADD COLUMN IF NOT EXISTS home_route_id UUID REFERENCES public.home_routes(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS sector_id UUID REFERENCES public.sectors(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS shift_id UUID REFERENCES public.shifts(id) ON DELETE SET NULL,
  -- Made by the app from a shift and a home route (stays true if either goes).
  ADD COLUMN IF NOT EXISTS from_shift BOOLEAN NOT NULL DEFAULT false,
  -- The office switched this one off: this home route has no van on this shift.
  ADD COLUMN IF NOT EXISTS kept_off BOOLEAN NOT NULL DEFAULT false;
CREATE UNIQUE INDEX IF NOT EXISTS runs_shift_route_once ON public.runs (home_route_id, shift_id);
ALTER TABLE public.runs DROP CONSTRAINT IF EXISTS runs_name_check;
ALTER TABLE public.runs ADD CONSTRAINT runs_name_check CHECK (char_length(btrim(name)) BETWEEN 1 AND 120);

-- A van's own home route (and sector, when it always goes to the same one).
ALTER TABLE public.coasters
  ADD COLUMN IF NOT EXISTS home_route_id UUID REFERENCES public.home_routes(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS sector_id UUID REFERENCES public.sectors(id) ON DELETE SET NULL;

-- A van takes everyone on its own run unless it says otherwise here.
-- pickup_point_id empty = everyone on that run.
CREATE TABLE IF NOT EXISTS public.trip_loads (
  trip_id UUID NOT NULL REFERENCES public.run_trips(id) ON DELETE CASCADE,
  run_id UUID NOT NULL REFERENCES public.runs(id) ON DELETE CASCADE,
  pickup_point_id UUID REFERENCES public.pickup_points(id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS trip_loads_once ON public.trip_loads (trip_id, run_id, COALESCE(pickup_point_id, '00000000-0000-0000-0000-000000000000'::UUID));

CREATE TABLE IF NOT EXISTS public.shift_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shift_id UUID NOT NULL REFERENCES public.shifts(id) ON DELETE CASCADE,
  plan_date DATE,
  weekday SMALLINT CHECK (weekday BETWEEN 1 AND 7),
  -- [{"run_id", "coaster_id", "driver_id", "loads": [{"run_id", "points": [..] | null}]}]
  vans JSONB NOT NULL CHECK (jsonb_typeof(vans) = 'array'),
  saved_by UUID DEFAULT auth.uid(),
  saved_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT shift_plans_one_kind CHECK ((plan_date IS NULL) <> (weekday IS NULL)),
  CONSTRAINT shift_plans_date_once UNIQUE (shift_id, plan_date),
  CONSTRAINT shift_plans_weekday_once UNIQUE (shift_id, weekday)
);

-- How many students the driver counted inside before leaving.
ALTER TABLE public.run_trips
  ADD COLUMN IF NOT EXISTS headcount SMALLINT CHECK (headcount IS NULL OR headcount BETWEEN 0 AND 100),
  ADD COLUMN IF NOT EXISTS headcount_at TIMESTAMPTZ;

ALTER TABLE public.run_riders
  -- The office put this student in this van themselves: a new plan leaves them there.
  ADD COLUMN IF NOT EXISTS van_chosen BOOLEAN NOT NULL DEFAULT false,
  -- Missed this van home and was moved to the next departure.
  ADD COLUMN IF NOT EXISTS missed_trip_id UUID REFERENCES public.run_trips(id) ON DELETE SET NULL;

-- ---------------------------------------------------------------------------
-- Who can read and change what. Names and times of service are public (the
-- home page and the sign-up form show them); plans and loads are the office's.
-- ---------------------------------------------------------------------------
DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['sectors', 'home_routes', 'home_route_sectors', 'shifts', 'shift_times', 'trip_loads', 'shift_plans'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS "Admins manage %s" ON public.%I', t, t);
    EXECUTE format('CREATE POLICY "Admins manage %s" ON public.%I FOR ALL TO authenticated USING (public.is_privileged()) WITH CHECK (public.is_privileged())', t, t);
    EXECUTE format('DROP POLICY IF EXISTS "Staff area: operations insert" ON public.%I', t);
    EXECUTE format('CREATE POLICY "Staff area: operations insert" ON public.%I AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (public.admin_may(''operations''))', t);
    EXECUTE format('DROP POLICY IF EXISTS "Staff area: operations update" ON public.%I', t);
    EXECUTE format('CREATE POLICY "Staff area: operations update" ON public.%I AS RESTRICTIVE FOR UPDATE TO authenticated USING (public.admin_may(''operations'')) WITH CHECK (public.admin_may(''operations''))', t);
    EXECUTE format('DROP POLICY IF EXISTS "Staff area: operations delete" ON public.%I', t);
    EXECUTE format('CREATE POLICY "Staff area: operations delete" ON public.%I AS RESTRICTIVE FOR DELETE TO authenticated USING (public.admin_may(''operations''))', t);
    IF t IN ('trip_loads', 'shift_plans') THEN
      EXECUTE format('REVOKE ALL ON public.%I FROM anon', t);
    ELSE
      EXECUTE format('DROP POLICY IF EXISTS "Anyone reads %s" ON public.%I', t, t);
      EXECUTE format('CREATE POLICY "Anyone reads %s" ON public.%I FOR SELECT USING (true)', t, t);
      EXECUTE format('REVOKE ALL ON public.%I FROM anon', t);
      EXECUTE format('GRANT SELECT ON public.%I TO anon, authenticated', t);
    END IF;
  END LOOP;
END $$;

-- ---------------------------------------------------------------------------
-- From shifts and home routes to runs. Worked out again whenever the office
-- changes either, so students always see the current times.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.timetable_wanted()
RETURNS TABLE (home_route_id UUID, sector_id UUID, shift_id UUID, leg TEXT, name TEXT, weekdays SMALLINT[], first_stop TIME, at_time TIME)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT hr.id, se.id, s.id, s.leg,
    btrim(s.name) || ' · ' || CASE s.leg WHEN 'morning' THEN btrim(hr.name) || ' → ' || btrim(se.name) ELSE btrim(se.name) || ' → ' || btrim(hr.name) END,
    s.weekdays,
    -- Early enough for whichever place in the sector starts first.
    LEAST(s.at_time, (SELECT MIN(st.at_time) FROM public.shift_times st JOIN public.routes ro ON ro.id = st.route_id AND ro.sector_id = se.id WHERE st.shift_id = s.id))
      - make_interval(mins => hs.minutes + s.extra_minutes),
    s.at_time
  FROM public.home_routes hr
  JOIN public.home_route_sectors hs ON hs.home_route_id = hr.id
  JOIN public.sectors se ON se.id = hs.sector_id AND se.active
  JOIN public.shifts s ON s.sector_id = se.id AND s.active
  WHERE hr.active
    AND EXISTS (SELECT 1 FROM public.pickup_points p WHERE p.home_route_id = hr.id)
    AND EXISTS (SELECT 1 FROM public.routes ro WHERE ro.sector_id = se.id)
$$;

CREATE OR REPLACE FUNCTION public.refresh_timetable()
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF current_setting('ee.timetable_hold', true) = 'on' THEN RETURN; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('refresh_timetable'));

  INSERT INTO public.runs AS r (name, leg, weekdays, active, home_route_id, sector_id, shift_id, from_shift)
  SELECT w.name, w.leg, w.weekdays, true, w.home_route_id, w.sector_id, w.shift_id, true FROM public.timetable_wanted() w
  ON CONFLICT (home_route_id, shift_id) DO UPDATE SET name = EXCLUDED.name, weekdays = EXCLUDED.weekdays, active = NOT r.kept_off
  WHERE (r.name, r.weekdays, r.active) IS DISTINCT FROM (EXCLUDED.name, EXCLUDED.weekdays, NOT r.kept_off);

  UPDATE public.runs r SET active = false
  WHERE r.from_shift AND r.active
    AND NOT EXISTS (SELECT 1 FROM public.timetable_wanted() w WHERE w.home_route_id = r.home_route_id AND w.shift_id = r.shift_id);

  DELETE FROM public.run_stops s USING public.runs r
  WHERE r.id = s.run_id AND r.from_shift AND EXISTS (SELECT 1 FROM public.timetable_wanted() w WHERE w.home_route_id = r.home_route_id AND w.shift_id = r.shift_id)
    AND CASE s.kind
      WHEN 'stop' THEN NOT EXISTS (SELECT 1 FROM public.pickup_points p WHERE p.id = s.pickup_point_id AND p.home_route_id = r.home_route_id)
      ELSE NOT EXISTS (SELECT 1 FROM public.routes ro WHERE ro.id = s.route_id AND ro.sector_id = r.sector_id)
    END;

  -- Stops in road order; the other way round going home, without times (nobody is promised a drop-off time).
  INSERT INTO public.run_stops AS s (run_id, kind, pickup_point_id, position, stop_time)
  SELECT r.id, 'stop', p.id,
    CASE w.leg WHEN 'morning' THEN 0 ELSE 500 END + ROW_NUMBER() OVER (PARTITION BY r.id ORDER BY
      CASE w.leg WHEN 'morning' THEN COALESCE(p.route_position, 0) ELSE -COALESCE(p.route_position, 0) END, p.name),
    CASE w.leg WHEN 'morning' THEN w.first_stop + make_interval(mins => COALESCE(p.minutes_from_first, 0)) END
  FROM public.timetable_wanted() w
  JOIN public.runs r ON r.home_route_id = w.home_route_id AND r.shift_id = w.shift_id
  JOIN public.pickup_points p ON p.home_route_id = w.home_route_id
  ON CONFLICT (run_id, pickup_point_id) DO UPDATE SET position = EXCLUDED.position, stop_time = EXCLUDED.stop_time
  WHERE (s.position, s.stop_time) IS DISTINCT FROM (EXCLUDED.position, EXCLUDED.stop_time);

  INSERT INTO public.run_stops AS s (run_id, kind, route_id, position, stop_time)
  SELECT r.id, 'campus', ro.id,
    CASE w.leg WHEN 'morning' THEN 500 ELSE 0 END + ROW_NUMBER() OVER (PARTITION BY r.id ORDER BY COALESCE(st.at_time, w.at_time), ro.name),
    COALESCE(st.at_time, w.at_time)
  FROM public.timetable_wanted() w
  JOIN public.runs r ON r.home_route_id = w.home_route_id AND r.shift_id = w.shift_id
  JOIN public.routes ro ON ro.sector_id = w.sector_id
  LEFT JOIN public.shift_times st ON st.shift_id = w.shift_id AND st.route_id = ro.id
  ON CONFLICT (run_id, route_id) DO UPDATE SET position = EXCLUDED.position, stop_time = EXCLUDED.stop_time
  WHERE (s.position, s.stop_time) IS DISTINCT FROM (EXCLUDED.position, EXCLUDED.stop_time);
END;
$$;

CREATE OR REPLACE FUNCTION public.timetable_changed()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.refresh_timetable();
  RETURN NULL;
END;
$$;
DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['sectors', 'home_routes', 'home_route_sectors', 'shifts', 'shift_times'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS timetable_changed ON public.%I', t);
    EXECUTE format('CREATE TRIGGER timetable_changed AFTER INSERT OR UPDATE OR DELETE ON public.%I FOR EACH STATEMENT EXECUTE FUNCTION public.timetable_changed()', t);
  END LOOP;
END $$;
DROP TRIGGER IF EXISTS timetable_changed ON public.routes;
CREATE TRIGGER timetable_changed AFTER UPDATE OF sector_id ON public.routes FOR EACH STATEMENT EXECUTE FUNCTION public.timetable_changed();
DROP TRIGGER IF EXISTS timetable_changed_new ON public.routes;
CREATE TRIGGER timetable_changed_new AFTER INSERT ON public.routes FOR EACH STATEMENT EXECUTE FUNCTION public.timetable_changed();
DROP TRIGGER IF EXISTS timetable_changed ON public.pickup_points;
CREATE TRIGGER timetable_changed AFTER UPDATE OF home_route_id, route_position, minutes_from_first ON public.pickup_points
  FOR EACH STATEMENT EXECUTE FUNCTION public.timetable_changed();

CREATE OR REPLACE FUNCTION public.must_run_operations()
RETURNS VOID LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_privileged() OR NOT public.admin_may('operations') THEN
    RAISE EXCEPTION 'Only operations staff can change this.' USING ERRCODE = 'insufficient_privilege';
  END IF;
END;
$$;

-- A home route with its stops, the sectors it goes to and its neighbours, all
-- at once. Stops are sent in road order.
--   {"name", "area_id", "active", "near": [id], "stops": [{"id"?, "name", "minutes"}], "sectors": [{"id", "minutes"}]}
CREATE OR REPLACE FUNCTION public.save_home_route(p_id UUID, p_route JSONB)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_id UUID := p_id;
  v_near UUID[] := ARRAY(SELECT x::UUID FROM jsonb_array_elements_text(COALESCE(p_route -> 'near', '[]')) x WHERE x::UUID IS DISTINCT FROM p_id);
  x RECORD;
BEGIN
  PERFORM public.must_run_operations();
  PERFORM public.run_switch('timetable_hold', true);
  IF v_id IS NULL THEN
    INSERT INTO public.home_routes (name, area_id, active, near)
    VALUES (btrim(p_route ->> 'name'), (p_route ->> 'area_id')::UUID, COALESCE((p_route ->> 'active')::BOOLEAN, true), v_near) RETURNING id INTO v_id;
  ELSE
    UPDATE public.home_routes SET name = btrim(p_route ->> 'name'), area_id = (p_route ->> 'area_id')::UUID,
      active = COALESCE((p_route ->> 'active')::BOOLEAN, true), near = v_near WHERE id = v_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'That home route no longer exists.' USING ERRCODE = 'check_violation'; END IF;
  END IF;
  -- Neighbours both ways.
  UPDATE public.home_routes SET near = CASE WHEN id = ANY (v_near) THEN array_append(array_remove(near, v_id), v_id) ELSE array_remove(near, v_id) END
  WHERE id <> v_id AND ((id = ANY (v_near)) <> (v_id = ANY (near)));

  DELETE FROM public.home_route_sectors WHERE home_route_id = v_id
    AND sector_id NOT IN (SELECT (j ->> 'id')::UUID FROM jsonb_array_elements(COALESCE(p_route -> 'sectors', '[]')) j);
  INSERT INTO public.home_route_sectors (home_route_id, sector_id, minutes)
  SELECT v_id, (j ->> 'id')::UUID, (j ->> 'minutes')::SMALLINT FROM jsonb_array_elements(COALESCE(p_route -> 'sectors', '[]')) j
  ON CONFLICT (home_route_id, sector_id) DO UPDATE SET minutes = EXCLUDED.minutes;

  -- A stop taken off the route: hidden while riders still use it, otherwise gone.
  FOR x IN SELECT p.id FROM public.pickup_points p WHERE p.home_route_id = v_id
    AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(COALESCE(p_route -> 'stops', '[]')) j WHERE (j ->> 'id')::UUID = p.id)
  LOOP
    IF EXISTS (SELECT 1 FROM public.profiles WHERE pickup_point_id = x.id) OR EXISTS (SELECT 1 FROM public.weekly_schedules WHERE pickup_point_id = x.id)
       OR EXISTS (SELECT 1 FROM public.run_riders WHERE pickup_point_id = x.id) THEN
      UPDATE public.pickup_points SET active = false WHERE id = x.id;
    ELSE
      DELETE FROM public.run_stops WHERE pickup_point_id = x.id;
      DELETE FROM public.pickup_points WHERE id = x.id;
    END IF;
  END LOOP;
  FOR x IN SELECT (j ->> 'id')::UUID AS id, btrim(j ->> 'name') AS name, (j ->> 'minutes')::SMALLINT AS minutes, n::SMALLINT AS position
    FROM jsonb_array_elements(COALESCE(p_route -> 'stops', '[]')) WITH ORDINALITY AS s(j, n)
  LOOP
    IF x.id IS NULL THEN
      INSERT INTO public.pickup_points (name, route_id, home_route_id, route_position, minutes_from_first) VALUES (x.name, NULL, v_id, x.position, x.minutes);
    ELSE
      UPDATE public.pickup_points SET name = x.name, route_position = x.position, minutes_from_first = x.minutes, active = true WHERE id = x.id AND home_route_id = v_id;
    END IF;
  END LOOP;
  PERFORM public.run_switch('timetable_hold', false);
  PERFORM public.refresh_timetable();
  RETURN v_id;
END;
$$;

-- A shift with the places that keep their own time.
--   {"sector_id", "leg", "name", "time", "extra_minutes", "weekdays", "active", "times": [{"route_id", "time"}]}
CREATE OR REPLACE FUNCTION public.save_shift(p_id UUID, p_shift JSONB)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_id UUID := p_id;
  v_days SMALLINT[] := CASE WHEN jsonb_typeof(p_shift -> 'weekdays') = 'array' THEN ARRAY(SELECT d::SMALLINT FROM jsonb_array_elements_text(p_shift -> 'weekdays') d ORDER BY 1) END;
BEGIN
  PERFORM public.must_run_operations();
  PERFORM public.run_switch('timetable_hold', true);
  IF v_id IS NULL THEN
    INSERT INTO public.shifts (sector_id, leg, name, at_time, extra_minutes, weekdays, active)
    VALUES ((p_shift ->> 'sector_id')::UUID, p_shift ->> 'leg', btrim(p_shift ->> 'name'), (p_shift ->> 'time')::TIME, COALESCE((p_shift ->> 'extra_minutes')::SMALLINT, 0), v_days, COALESCE((p_shift ->> 'active')::BOOLEAN, true))
    RETURNING id INTO v_id;
  ELSE
    UPDATE public.shifts SET name = btrim(p_shift ->> 'name'), at_time = (p_shift ->> 'time')::TIME, extra_minutes = COALESCE((p_shift ->> 'extra_minutes')::SMALLINT, 0),
      weekdays = v_days, active = COALESCE((p_shift ->> 'active')::BOOLEAN, true) WHERE id = v_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'That shift no longer exists.' USING ERRCODE = 'check_violation'; END IF;
  END IF;
  DELETE FROM public.shift_times WHERE shift_id = v_id;
  INSERT INTO public.shift_times (shift_id, route_id, at_time)
  SELECT v_id, (j ->> 'route_id')::UUID, (j ->> 'time')::TIME FROM jsonb_array_elements(COALESCE(p_shift -> 'times', '[]')) j;
  PERFORM public.run_switch('timetable_hold', false);
  PERFORM public.refresh_timetable();
  RETURN v_id;
END;
$$;

-- No van on this shift for this home route (or there is one again).
CREATE OR REPLACE FUNCTION public.switch_run(p_run UUID, p_on BOOLEAN)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.must_run_operations();
  UPDATE public.runs SET kept_off = NOT p_on WHERE id = p_run AND from_shift;
  PERFORM public.refresh_timetable();
END;
$$;

-- A new place of study: its fee, its sector, and its name on the sign-up form.
CREATE OR REPLACE FUNCTION public.add_place(p_name TEXT, p_price INTEGER, p_sector UUID)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_id UUID;
BEGIN
  PERFORM public.must_run_operations();
  IF char_length(btrim(COALESCE(p_name, ''))) NOT BETWEEN 2 AND 80 THEN RAISE EXCEPTION 'Type the name of the place.' USING ERRCODE = 'check_violation'; END IF;
  IF COALESCE(p_price, 0) <= 0 THEN RAISE EXCEPTION 'Set the monthly fee.' USING ERRCODE = 'check_violation'; END IF;
  IF EXISTS (SELECT 1 FROM public.routes WHERE lower(btrim(name)) = lower(btrim(p_name))) THEN RAISE EXCEPTION '% is already on the list.', btrim(p_name) USING ERRCODE = 'check_violation'; END IF;
  INSERT INTO public.routes (name, price, sector_id) VALUES (btrim(p_name), p_price, p_sector) RETURNING id INTO v_id;
  IF NOT EXISTS (SELECT 1 FROM public.departure_groups WHERE lower(btrim(university)) = lower(btrim(p_name))) THEN
    INSERT INTO public.departure_groups (university, department, active) VALUES (btrim(p_name), 'All programs', true);
  END IF;
  RETURN v_id;
END;
$$;

-- A shared stop suits a campus when its home route goes to the campus's sector.
CREATE OR REPLACE FUNCTION public.profiles_onboarding_v2()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  privileged BOOLEAN := public.is_privileged();
  old_status TEXT;
  in_onboarding BOOLEAN;
  target_route UUID;
  left_seats INTEGER;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NOT privileged THEN
      NEW.rejection_code := NULL;
      NEW.waitlisted := FALSE;
      NEW.resubmission_count := 0;
      NEW.payment_reference := NULL;
      NEW.amount_due := NULL;
    END IF;
  ELSE
    old_status := COALESCE(OLD.status, 'incomplete');

    IF NOT privileged THEN
      -- Server-managed columns.
      NEW.rejection_code := OLD.rejection_code;
      NEW.waitlisted := OLD.waitlisted;
      NEW.resubmission_count := OLD.resubmission_count;
      NEW.payment_reference := OLD.payment_reference;
      NEW.amount_due := OLD.amount_due;

      -- Student-editable only while onboarding (same rule as the guard).
      in_onboarding := old_status IN ('incomplete', 'payment_pending', 'rejected')
        OR (old_status = 'pending' AND OLD.applied_at IS NULL);
      IF NOT in_onboarding THEN
        NEW.requested_route_id := OLD.requested_route_id;
        NEW.pickup_point_id := OLD.pickup_point_id;
        NEW.student_id_card_path := OLD.student_id_card_path;
        -- Female / Male: chosen once; after that the office changes it.
        IF OLD.gender IS NOT NULL THEN NEW.gender := OLD.gender; END IF;
      END IF;
      -- AC changes the monthly fee, so it is the student's choice until the first payment.
      IF EXISTS (SELECT 1 FROM public.fee_payments f WHERE f.student_id = OLD.id) THEN
        NEW.wants_ac := OLD.wants_ac;
      END IF;
    END IF;

    -- Fix-and-resubmit: clear the previous rejection.
    IF old_status = 'rejected' AND NEW.status = 'payment_pending' THEN
      NEW.resubmission_count := OLD.resubmission_count + 1;
      NEW.rejected_reason := NULL;
      NEW.rejection_code := NULL;
    END IF;
  END IF;

  -- Pickup point must belong to the chosen route.
  IF NEW.pickup_point_id IS NOT NULL AND NEW.requested_route_id IS NOT NULL
     AND NOT EXISTS (
       SELECT 1 FROM public.pickup_points
       WHERE id = NEW.pickup_point_id AND (route_id = NEW.requested_route_id OR EXISTS (
         SELECT 1 FROM public.routes ro JOIN public.home_route_sectors hs ON hs.sector_id = ro.sector_id
         WHERE ro.id = NEW.requested_route_id AND hs.home_route_id = pickup_points.home_route_id))
     ) THEN
    RAISE EXCEPTION 'The selected pickup point is not on the selected route.'
      USING ERRCODE = 'check_violation';
  END IF;

  IF NEW.payment_reference IS NULL THEN
    NEW.payment_reference := public.new_payment_reference();
  END IF;

  -- Amount due = the first payment: one month's fee (+ AC).
  target_route := COALESCE(NEW.requested_route_id, NEW.route_id);
  IF NOT privileged OR NEW.amount_due IS NULL
     OR (TG_OP = 'UPDATE' AND (
          NEW.requested_route_id IS DISTINCT FROM OLD.requested_route_id
          OR NEW.wants_ac IS DISTINCT FROM OLD.wants_ac)) THEN
    IF target_route IS NOT NULL THEN
      NEW.amount_due := public.onboarding_amount_due(target_route, NEW.wants_ac);
    ELSIF NOT privileged THEN
      NEW.amount_due := NULL;
    END IF;
  END IF;

  -- When the photos are in, join the waitlist if the route is full. A student
  -- who only sends a photo again keeps the seat they had.
  IF TG_OP = 'UPDATE' AND NEW.requested_route_id IS NOT NULL AND (
       (NEW.status = 'pending' AND COALESCE(OLD.status, '') <> 'pending' AND OLD.applied_at IS NULL)
       OR (NOT privileged AND OLD.applied_at IS NOT NULL AND NEW.status IN ('payment_pending', 'pending')
           AND NEW.requested_route_id IS DISTINCT FROM OLD.requested_route_id)
     ) THEN
    SELECT a.seats_left INTO left_seats
    FROM public.route_availability() a WHERE a.route_id = NEW.requested_route_id;
    NEW.waitlisted := left_seats IS NOT NULL AND left_seats <= 0;
  END IF;

  RETURN NEW;
END;
$$;

-- ---------------------------------------------------------------------------
-- Which van takes whom
-- ---------------------------------------------------------------------------
-- 0 = this van is for that stop, 1 = for everyone on that run, 2 = takes that
-- run but not (or not yet) that stop. Empty = not their van.
CREATE OR REPLACE FUNCTION public.trip_rank(p_trip UUID, p_run UUID, p_point UUID)
RETURNS INTEGER LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE
    WHEN bool_or(l.pickup_point_id = p_point) THEN 0
    WHEN bool_or(l.trip_id IS NOT NULL AND l.pickup_point_id IS NULL) THEN 1
    WHEN bool_or(l.trip_id IS NOT NULL) THEN 2
    WHEN t.run_id = p_run THEN 1
  END
  FROM public.run_trips t LEFT JOIN public.trip_loads l ON l.trip_id = t.id AND l.run_id = p_run
  WHERE t.id = p_trip GROUP BY t.id, t.run_id
$$;

-- As in 20261214000000_runs.sql, except that a van may take part of a run, or
-- riders from a neighbour's run.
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
  IF v_trip IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.run_trips WHERE id = v_trip AND run_date = p_date AND public.trip_rank(id, v_run, v_point) IS NOT NULL) THEN
    RAISE EXCEPTION 'That van is not on this student''s run.' USING ERRCODE = 'check_violation';
  END IF;
  IF v_trip IS NULL THEN
    -- One at a time, so two students can't take the last seat together.
    PERFORM 1 FROM public.run_trips WHERE run_date = p_date AND leg = p_leg AND public.trip_rank(id, v_run, v_point) IS NOT NULL ORDER BY created_at, id FOR UPDATE;
    -- The van they already have, unless the plan now gives their stop another one.
    SELECT t.id INTO v_trip
    FROM public.run_trips t
    CROSS JOIN LATERAL (SELECT public.trip_rank(t.id, v_run, v_point) AS fit, COALESCE(t.id = v_old.trip_id, false) AS mine, public.trip_seats_left(t.id) AS seats) k
    WHERE t.run_date = p_date AND t.leg = p_leg AND k.fit IS NOT NULL
      AND CASE WHEN k.mine THEN v_old.status = 'booked' OR v_off OR k.seats > 0 ELSE t.started_at IS NULL AND (v_off OR k.seats > 0) END
    ORDER BY (k.mine AND (t.started_at IS NOT NULL OR v_old.van_chosen)) DESC, k.fit, k.mine DESC, t.created_at, t.id
    LIMIT 1;
  END IF;

  INSERT INTO public.run_riders AS r (student_id, run_date, leg, run_id, trip_id, route_id, pickup_point_id, stop_name, stop_time, status, van_chosen)
  VALUES (p_student, p_date, p_leg, v_run, v_trip, v_route, v_point,
    (SELECT name FROM public.pickup_points WHERE id = v_point),
    public.run_time_for(v_run, v_point, v_route),
    CASE WHEN v_off THEN 'skipped' ELSE 'booked' END, p_trip IS NOT NULL)
  ON CONFLICT (student_id, run_date, leg) DO UPDATE SET
    run_id = EXCLUDED.run_id, trip_id = EXCLUDED.trip_id, route_id = EXCLUDED.route_id, pickup_point_id = EXCLUDED.pickup_point_id,
    stop_name = EXCLUDED.stop_name, stop_time = EXCLUDED.stop_time, status = EXCLUDED.status,
    van_chosen = EXCLUDED.van_chosen OR (r.van_chosen AND r.trip_id IS NOT DISTINCT FROM EXCLUDED.trip_id),
    -- A different run has to be confirmed again.
    seat_confirmed = r.seat_confirmed AND r.run_id = EXCLUDED.run_id;
  PERFORM public.run_switch('run_admin', v_was = 'on');
END;
$$;

-- As in 20261214000000_runs.sql, plus "loads" on a trip:
--   [{"run_id", "points": [pickup_points.id] | null}]
CREATE OR REPLACE FUNCTION public.publish_runs(p_date DATE, p_trips JSONB, p_places JSONB DEFAULT '[]', p_drop JSONB DEFAULT '[]')
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE x RECORD; v_trip UUID;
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

  FOR x IN SELECT r.id AS run_id, r.name, r.leg, r.active, r.weekdays, c.id AS coaster_id, d.id AS driver_id, d.full_name, d.phone, j.loads,
      (SELECT MIN(s.stop_time) FROM public.run_stops s WHERE s.run_id = r.id AND s.kind = CASE r.leg WHEN 'morning' THEN 'stop' ELSE 'campus' END) AS starts_at
    FROM jsonb_to_recordset(p_trips) AS j(run_id UUID, coaster_id UUID, driver_id UUID, loads JSONB)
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
    WHERE t.started_at IS NULL
    RETURNING t.id INTO v_trip;
    -- Which riders this van takes. Not sent = leave it as it was.
    IF v_trip IS NOT NULL AND jsonb_typeof(x.loads) = 'array' THEN
      IF EXISTS (
        SELECT 1 FROM jsonb_to_recordset(x.loads) AS l(run_id UUID, points JSONB) LEFT JOIN public.runs o ON o.id = l.run_id JOIN public.runs mine ON mine.id = x.run_id
        WHERE o.id IS NULL OR (o.id <> mine.id AND (o.shift_id IS NULL OR o.shift_id IS DISTINCT FROM mine.shift_id))
      ) THEN
        RAISE EXCEPTION '% can only take riders going to the same sector on the same shift.', (SELECT coaster_number FROM public.coasters WHERE id = x.coaster_id) USING ERRCODE = 'check_violation';
      END IF;
      DELETE FROM public.trip_loads WHERE trip_id = v_trip;
      INSERT INTO public.trip_loads (trip_id, run_id, pickup_point_id)
      SELECT DISTINCT v_trip, l.run_id, p.id::UUID
      FROM jsonb_to_recordset(x.loads) AS l(run_id UUID, points JSONB)
      LEFT JOIN LATERAL jsonb_array_elements_text(CASE WHEN jsonb_typeof(l.points) = 'array' THEN l.points ELSE '[]' END) AS p(id) ON true
      WHERE jsonb_typeof(l.points) IS DISTINCT FROM 'array' OR p.id IS NOT NULL;
    END IF;
  END LOOP;

  FOR x IN SELECT j.student_id, r.leg, t.id AS trip_id
    FROM jsonb_to_recordset(p_places) AS j(student_id UUID, run_id UUID, coaster_id UUID)
    JOIN public.runs r ON r.id = j.run_id
    JOIN public.run_trips t ON t.run_date = p_date AND t.coaster_id = j.coaster_id AND public.trip_rank(t.id, j.run_id, NULL) IS NOT NULL
  LOOP
    PERFORM public.place_rider(x.student_id, p_date, x.leg, x.trip_id);
  END LOOP;

  -- Riders whose stop now belongs to another van give up their seat first, so
  -- two full vans can swap riders.
  PERFORM public.run_switch('run_admin', true);
  UPDATE public.run_riders r SET trip_id = NULL
  FROM public.run_trips mine
  WHERE r.run_date = p_date AND r.status = 'booked' AND r.van_arrived_at IS NULL AND NOT r.van_chosen
    AND mine.id = r.trip_id AND mine.started_at IS NULL
    AND public.trip_rank(mine.id, r.run_id, r.pickup_point_id) IS DISTINCT FROM (
      SELECT MIN(public.trip_rank(t.id, r.run_id, r.pickup_point_id)) FROM public.run_trips t WHERE t.run_date = p_date AND t.leg = r.leg AND t.started_at IS NULL);
  PERFORM public.run_switch('run_admin', false);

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
-- The driver's list
-- ---------------------------------------------------------------------------
-- Where a trip calls, in driving order: its own run, plus the stops it takes
-- from a joined one. Going home, the stops nearest the sector come first.
CREATE OR REPLACE FUNCTION public.trip_places(p_trip UUID)
RETURNS TABLE (id UUID, kind TEXT, n BIGINT, stop_time TIME, pickup_point_id UUID, route_id UUID, name TEXT, latitude DOUBLE PRECISION, longitude DOUBLE PRECISION)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH places AS (
    SELECT s.*, r.leg, r.from_shift, COALESCE(pp.name, ro.name)::TEXT AS name, pp.latitude::DOUBLE PRECISION AS latitude, pp.longitude::DOUBLE PRECISION AS longitude,
      COALESCE(hs.minutes, 0) - COALESCE(pp.minutes_from_first, 0) AS to_go,
      ROW_NUMBER() OVER (PARTITION BY s.kind, COALESCE(s.pickup_point_id, s.route_id) ORDER BY (s.run_id = t.run_id) DESC) AS copy
    FROM public.run_trips t
    JOIN public.runs r ON r.id = t.run_id OR EXISTS (SELECT 1 FROM public.trip_loads l WHERE l.trip_id = t.id AND l.run_id = r.id)
    JOIN public.run_stops s ON s.run_id = r.id
    LEFT JOIN public.pickup_points pp ON pp.id = s.pickup_point_id
    LEFT JOIN public.routes ro ON ro.id = s.route_id
    LEFT JOIN public.home_route_sectors hs ON hs.home_route_id = r.home_route_id AND hs.sector_id = r.sector_id
    WHERE t.id = p_trip
      AND (s.kind = 'campus'
        OR NOT EXISTS (SELECT 1 FROM public.trip_loads l WHERE l.trip_id = t.id AND l.run_id = r.id AND l.pickup_point_id IS NOT NULL)
        OR EXISTS (SELECT 1 FROM public.trip_loads l WHERE l.trip_id = t.id AND l.run_id = r.id AND l.pickup_point_id = s.pickup_point_id)
        OR EXISTS (SELECT 1 FROM public.run_riders x WHERE x.trip_id = t.id AND x.pickup_point_id = s.pickup_point_id))
  )
  SELECT p.id, p.kind, ROW_NUMBER() OVER (ORDER BY
      CASE WHEN p.from_shift THEN ((p.leg = 'morning') = (p.kind = 'campus'))::INT ELSE 0 END,
      CASE WHEN NOT p.from_shift THEN p.position WHEN p.leg = 'evening' AND p.kind = 'stop' THEN p.to_go ELSE EXTRACT(EPOCH FROM p.stop_time) / 60 END,
      p.position, p.stop_time NULLS LAST, p.id),
    p.stop_time, p.pickup_point_id, p.route_id, p.name, p.latitude, p.longitude
  FROM places p WHERE p.copy = 1
$$;

CREATE OR REPLACE FUNCTION public.driver_day(p_date DATE)
RETURNS JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', t.id, 'run_id', t.run_id, 'name', t.name, 'leg', t.leg, 'starts_at', t.starts_at,
    'started_at', t.started_at, 'finished_at', t.finished_at,
    'coaster_id', t.coaster_id, 'coaster_number', c.coaster_number, 'seats', c.seat_capacity,
    'headcount', t.headcount,
    'stops', (
      SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'id', q.id, 'kind', q.kind, 'position', q.n, 'time', q.stop_time,
        'pickup_point_id', q.pickup_point_id, 'route_id', q.route_id, 'name', q.name,
        'latitude', q.latitude, 'longitude', q.longitude
      ) ORDER BY q.n), '[]')
      FROM public.trip_places(t.id) q
    ),
    'riders', (
      SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'id', r.id, 'student_id', r.student_id, 'name', p.full_name, 'gender', p.gender,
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

-- Whose van is whose: a driver types a name and sees where that student
-- belongs on this leg today. Name, campus, stop and van only; no phone number.
--   here    on this van          off   on this van's list, but said they're not riding
--   other   in another van       wait  booked, no van yet
--   none    nothing booked: the office decides
CREATE OR REPLACE FUNCTION public.find_their_van(p_trip UUID, p_query TEXT)
RETURNS TABLE (student_id UUID, full_name TEXT, gender TEXT, campus TEXT, stop_name TEXT, state TEXT, coaster_number TEXT, van_time TIME)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p.id, p.full_name::TEXT, p.gender::TEXT, ro.name::TEXT, COALESCE(r.stop_name, pp.name)::TEXT,
    CASE WHEN r.id IS NULL OR (r.status IN ('skipped', 'told') AND r.trip_id IS DISTINCT FROM p_trip) THEN 'none'
      WHEN r.trip_id IS NULL THEN 'wait'
      WHEN r.trip_id <> p_trip THEN 'other'
      WHEN r.status IN ('skipped', 'told') THEN 'off'
      ELSE 'here' END,
    c.coaster_number::TEXT, r.stop_time
  FROM public.run_trips t
  JOIN public.profiles p ON p.status = 'active' AND p.role = 'student' AND strpos(lower(p.full_name), lower(btrim(p_query))) > 0
  LEFT JOIN public.run_riders r ON r.student_id = p.id AND r.run_date = t.run_date AND r.leg = t.leg
  LEFT JOIN public.run_trips o ON o.id = r.trip_id
  LEFT JOIN public.coasters c ON c.id = o.coaster_id
  LEFT JOIN public.routes ro ON ro.id = p.route_id
  LEFT JOIN public.pickup_points pp ON pp.id = p.pickup_point_id
  WHERE t.id = p_trip AND t.run_date = public.pk_today() AND public.drives_trip(p_trip)
    AND char_length(btrim(COALESCE(p_query, ''))) >= 3
  ORDER BY (r.trip_id = p_trip) DESC NULLS LAST, p.full_name LIMIT 8
$$;

-- As in 20261214000000_runs.sql, but only for students on this van's own list.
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
  -- Everyone rides in their own van. The one case left: on this van's list, had
  -- said they weren't riding, and came after all.
  IF v_old.trip_id IS DISTINCT FROM p_trip THEN
    RAISE EXCEPTION '%', COALESCE((SELECT 'This student rides in ' || c.coaster_number || '. Please send them there.' FROM public.run_trips o JOIN public.coasters c ON c.id = o.coaster_id WHERE o.id = v_old.trip_id),
      'This student has no seat on this van. Please call the office.') USING ERRCODE = 'check_violation';
  END IF;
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

-- The driver counts who is inside before leaving. The office sees it next to
-- the number marked on board.
CREATE OR REPLACE FUNCTION public.save_headcount(p_trip UUID, p_count INTEGER, p_at TIMESTAMPTZ DEFAULT NULL)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_date DATE;
BEGIN
  SELECT run_date INTO v_date FROM public.run_trips WHERE id = p_trip;
  IF v_date IS NULL OR NOT public.drives_trip(p_trip) OR v_date NOT IN (public.pk_today(), public.pk_today() - 1) THEN
    RAISE EXCEPTION 'You can only count riders on your own trip.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  UPDATE public.run_trips SET headcount = p_count, headcount_at = public.trip_stamp_time(p_at, v_date) WHERE id = p_trip;
END;
$$;

-- ---------------------------------------------------------------------------
-- "I missed my van" on the way home: a free seat on their own home route's
-- next departure, once a day. Otherwise the office helps.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.missed_my_van()
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_today DATE := public.pk_today();
  v_now TIME := (NOW() AT TIME ZONE 'Asia/Karachi')::TIME;
  r public.run_riders%ROWTYPE;
  v_run public.runs%ROWTYPE;
  n RECORD;
  t RECORD;
BEGIN
  SELECT * INTO r FROM public.run_riders WHERE student_id = auth.uid() AND run_date = v_today AND leg = 'evening' FOR UPDATE;
  IF r.id IS NULL OR r.status = 'skipped' OR r.dropped_at IS NOT NULL THEN
    RAISE EXCEPTION 'You have no ride home to change today.' USING ERRCODE = 'check_violation';
  END IF;
  IF COALESCE(r.stop_time, TIME '00:00') > v_now THEN
    RAISE EXCEPTION 'Your van has not left yet. It leaves at %.', to_char(r.stop_time, 'FMHH12:MI AM') USING ERRCODE = 'check_violation';
  END IF;
  IF r.missed_trip_id IS NOT NULL THEN RETURN jsonb_build_object('moved', false, 'why', 'again'); END IF;
  SELECT * INTO v_run FROM public.runs WHERE id = r.run_id;
  SELECT x.id, public.run_time_for(x.id, r.pickup_point_id, r.route_id) AS at_time INTO n
  FROM public.runs x
  WHERE v_run.home_route_id IS NOT NULL AND x.home_route_id = v_run.home_route_id AND x.sector_id = v_run.sector_id AND x.leg = 'evening' AND x.active AND x.id <> v_run.id
    AND (x.weekdays IS NULL OR EXTRACT(ISODOW FROM v_today)::SMALLINT = ANY (x.weekdays))
    AND public.run_time_for(x.id, r.pickup_point_id, r.route_id) > v_now
  ORDER BY 2 LIMIT 1;
  IF n.id IS NULL THEN RETURN jsonb_build_object('moved', false, 'why', 'last'); END IF;

  PERFORM 1 FROM public.run_trips WHERE run_date = v_today AND leg = 'evening' AND public.trip_rank(id, n.id, r.pickup_point_id) IS NOT NULL ORDER BY created_at, id FOR UPDATE;
  SELECT x.id, c.coaster_number, x.driver_name, x.driver_contact INTO t
  FROM public.run_trips x LEFT JOIN public.coasters c ON c.id = x.coaster_id
  WHERE x.run_date = v_today AND x.leg = 'evening' AND x.started_at IS NULL AND public.trip_rank(x.id, n.id, r.pickup_point_id) IS NOT NULL AND public.trip_seats_left(x.id) > 0
  ORDER BY public.trip_rank(x.id, n.id, r.pickup_point_id), x.created_at, x.id LIMIT 1;
  IF t.id IS NULL THEN RETURN jsonb_build_object('moved', false, 'why', 'full', 'time', to_char(n.at_time, 'HH24:MI')); END IF;

  PERFORM public.run_switch('run_admin', true);
  UPDATE public.run_riders SET status = 'booked', run_id = n.id, trip_id = t.id, stop_time = n.at_time, missed_trip_id = r.trip_id, van_chosen = true,
    seat_confirmed = true, van_arrived_at = NULL WHERE id = r.id;
  UPDATE public.run_riders SET marked_at = NULL, marked_by = NULL WHERE id = r.id;
  UPDATE public.weekly_schedules SET evening_run_id = n.id, evening_departure = n.at_time
  WHERE student_id = r.student_id AND week_start = v_today - (EXTRACT(ISODOW FROM v_today)::INT - 1) AND lower(day_of_week) = lower(to_char(v_today, 'FMDay'));
  PERFORM public.run_switch('run_admin', false);
  RETURN jsonb_build_object('moved', true, 'time', to_char(n.at_time, 'HH24:MI'), 'van', t.coaster_number, 'driver', t.driver_name, 'contact', t.driver_contact);
END;
$$;

DO $$ DECLARE f TEXT; BEGIN
  FOREACH f IN ARRAY ARRAY['save_home_route(uuid, jsonb)', 'save_shift(uuid, jsonb)', 'switch_run(uuid, boolean)', 'add_place(text, integer, uuid)',
    'find_their_van(uuid, text)', 'save_headcount(uuid, integer, timestamptz)', 'missed_my_van()'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated, service_role', f);
  END LOOP;
  -- Parts of the functions above.
  FOREACH f IN ARRAY ARRAY['timetable_wanted()', 'refresh_timetable()', 'timetable_changed()', 'must_run_operations()', 'trip_rank(uuid, uuid, uuid)', 'trip_places(uuid)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO service_role', f);
  END LOOP;
END $$;

NOTIFY pgrst, 'reload schema';
COMMIT;
