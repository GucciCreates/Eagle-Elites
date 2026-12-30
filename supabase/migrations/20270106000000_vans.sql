-- ---------------------------------------------------------------------------
-- The office's departure list (mock-up of 2026-12-30): who goes at each time,
-- and in which van.
--
-- 1. A departure can have its own closing time (ride_times.closes_at). Empty =
--    departure_cutoff in app_settings 'rides', as before.
-- 2. ride_seats: a student's van on one ride. coaster_id is what the office has
--    chosen, sent_coaster_id what the student was told. Students see only the
--    second, only their own, and only while they still go at that time.
-- 3. ride_vans: a van's road and how late it runs, for one ride.
-- 4. cancelled_rides: a departure that doesn't go on one day. Its students go
--    at moved_to instead; what they picked is not changed.
-- 5. van_drivers: who drives a van. Its own table, because students may read
--    coasters.
-- 6. departure_universities: which universities a departure is for, and when it
--    leaves each of them. No rows = everyone, at ride_time. With rows, ride_time
--    is the first of them.
-- 7. ride_plans and plan_days: another set of departures (exams) for some dates.
--    A departure without a plan is one of the Regular ones, which run on every
--    date that has no other plan. Students pick again for a date with a plan.
-- 8. uni_sectors: named groups of universities, only a shortcut for the office.
-- 9. ride_vans.note: a line for the students in one van, seen once it is sent.
-- Seats, sending, late vans and cancelling only go through the functions here.
--
-- Adds three columns, eight tables and their functions, and replaces
-- ride_after_deadline, set_weekly_ride, save_ride and one trigger. Two
-- departures may now leave at the same time, for different universities. Changes no existing row, and works with
-- the app version before it. Safe to re-run. Needs 20270103000000_phone_alerts.sql.
-- Undo: supabase/rollback/20270106000000_vans_rollback.sql
-- ---------------------------------------------------------------------------
BEGIN;

ALTER TABLE public.ride_times ADD COLUMN IF NOT EXISTS closes_at TIME;
ALTER TABLE public.ride_times DROP CONSTRAINT IF EXISTS ride_times_closes_before;
ALTER TABLE public.ride_times ADD CONSTRAINT ride_times_closes_before CHECK (closes_at IS NULL OR (kind = 'departure' AND closes_at < ride_time));

CREATE TABLE IF NOT EXISTS public.ride_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 40),
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS public.plan_days (
  ride_date DATE PRIMARY KEY,
  plan_id UUID NOT NULL REFERENCES public.ride_plans(id) ON DELETE RESTRICT
);
ALTER TABLE public.ride_times ADD COLUMN IF NOT EXISTS plan_id UUID REFERENCES public.ride_plans(id) ON DELETE RESTRICT;
-- The departure this one was copied from, so "same vans as last time" knows it.
ALTER TABLE public.ride_times ADD COLUMN IF NOT EXISTS copied_from UUID REFERENCES public.ride_times(id) ON DELETE SET NULL;
ALTER TABLE public.ride_times DROP CONSTRAINT IF EXISTS ride_times_kind_ride_time_key;
DROP INDEX IF EXISTS public.ride_times_one_arrival;
CREATE UNIQUE INDEX ride_times_one_arrival ON public.ride_times (ride_time) WHERE kind = 'arrival' AND active;
-- The home area of a stop that belongs to no university and no home route: it serves everyone.
ALTER TABLE public.pickup_points ADD COLUMN IF NOT EXISTS area TEXT;
CREATE TABLE IF NOT EXISTS public.departure_universities (
  ride_time_id UUID NOT NULL REFERENCES public.ride_times(id) ON DELETE CASCADE,
  university TEXT NOT NULL CHECK (char_length(university) BETWEEN 1 AND 120),
  leaves_at TIME NOT NULL,
  PRIMARY KEY (ride_time_id, university)
);
CREATE TABLE IF NOT EXISTS public.uni_sectors (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 40),
  universities TEXT[] NOT NULL DEFAULT '{}'
);
CREATE UNIQUE INDEX IF NOT EXISTS uni_sectors_name ON public.uni_sectors (lower(btrim(name)));

CREATE TABLE IF NOT EXISTS public.van_drivers (
  coaster_id UUID PRIMARY KEY REFERENCES public.coasters(id) ON DELETE CASCADE,
  name TEXT CHECK (char_length(name) <= 80),
  phone TEXT CHECK (char_length(phone) <= 20)
);
CREATE TABLE IF NOT EXISTS public.ride_seats (
  ride_date DATE NOT NULL,
  ride_time_id UUID NOT NULL REFERENCES public.ride_times(id) ON DELETE RESTRICT,
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  coaster_id UUID REFERENCES public.coasters(id) ON DELETE RESTRICT,
  sent_coaster_id UUID REFERENCES public.coasters(id) ON DELETE RESTRICT,
  PRIMARY KEY (ride_date, ride_time_id, student_id)
);
CREATE INDEX IF NOT EXISTS ride_seats_student_idx ON public.ride_seats (student_id, ride_date);
CREATE TABLE IF NOT EXISTS public.ride_vans (
  ride_date DATE NOT NULL,
  ride_time_id UUID NOT NULL REFERENCES public.ride_times(id) ON DELETE RESTRICT,
  coaster_id UUID NOT NULL REFERENCES public.coasters(id) ON DELETE RESTRICT,
  road TEXT CHECK (char_length(road) <= 40),
  late_minutes SMALLINT NOT NULL DEFAULT 0 CHECK (late_minutes BETWEEN 0 AND 180),
  -- What the office wrote, and what the students were sent.
  note TEXT CHECK (char_length(note) <= 200),
  sent_note TEXT,
  PRIMARY KEY (ride_date, ride_time_id, coaster_id)
);
CREATE TABLE IF NOT EXISTS public.cancelled_rides (
  ride_date DATE NOT NULL,
  ride_time_id UUID NOT NULL REFERENCES public.ride_times(id) ON DELETE RESTRICT,
  moved_to UUID NOT NULL REFERENCES public.ride_times(id) ON DELETE RESTRICT,
  PRIMARY KEY (ride_date, ride_time_id),
  CHECK (moved_to <> ride_time_id)
);

DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['van_drivers', 'ride_seats', 'ride_vans', 'cancelled_rides', 'ride_plans', 'plan_days', 'departure_universities', 'uni_sectors'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM anon, authenticated', t);
    EXECUTE format('GRANT SELECT ON public.%I TO authenticated', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
    EXECUTE format('DROP POLICY IF EXISTS "Office reads %s" ON public.%I', t, t);
    EXECUTE format('CREATE POLICY "Office reads %s" ON public.%I FOR SELECT TO authenticated USING (public.is_privileged())', t, t);
  END LOOP;
  FOREACH t IN ARRAY ARRAY['cancelled_rides', 'ride_plans', 'plan_days', 'departure_universities'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS "Everyone signed in reads %s" ON public.%I', t, t);
    EXECUTE format('CREATE POLICY "Everyone signed in reads %s" ON public.%I FOR SELECT TO authenticated USING (true)', t, t);
  END LOOP;
END $$;
-- Sectors change nothing for students, so the office edits them directly.
GRANT INSERT, UPDATE, DELETE ON public.uni_sectors TO authenticated;
DROP POLICY IF EXISTS "Operations change sectors" ON public.uni_sectors;
CREATE POLICY "Operations change sectors" ON public.uni_sectors FOR ALL TO authenticated
  USING (public.is_privileged() AND public.admin_may('operations')) WITH CHECK (public.is_privileged() AND public.admin_may('operations'));

-- ---------------------------------------------------------------------------
-- Plans and universities
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.in_plan(p_time UUID, p_date DATE)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.ride_times WHERE id = p_time AND plan_id IS NOT DISTINCT FROM (SELECT plan_id FROM public.plan_days WHERE ride_date = p_date))
$$;
-- Whether a departure is for this student's university.
CREATE OR REPLACE FUNCTION public.serves(p_time UUID, p_student UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT NOT EXISTS (SELECT 1 FROM public.departure_universities WHERE ride_time_id = p_time)
    OR EXISTS (SELECT 1 FROM public.departure_universities u JOIN public.profiles p ON p.institution = u.university WHERE u.ride_time_id = p_time AND p.id = p_student)
$$;
-- When it leaves this student's university.
CREATE OR REPLACE FUNCTION public.leaves_for(p_time UUID, p_student UUID)
RETURNS TIME LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE((SELECT u.leaves_at FROM public.departure_universities u JOIN public.profiles p ON p.institution = u.university WHERE u.ride_time_id = p_time AND p.id = p_student),
    (SELECT ride_time FROM public.ride_times WHERE id = p_time))
$$;
CREATE OR REPLACE FUNCTION public.last_leaves(p_time UUID)
RETURNS TIME LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT GREATEST(ride_time, (SELECT MAX(leaves_at) FROM public.departure_universities WHERE ride_time_id = p_time)) FROM public.ride_times WHERE id = p_time
$$;

-- ---------------------------------------------------------------------------
-- Closing times
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.ride_time_closes_at(p_time UUID, p_date DATE)
RETURNS TIMESTAMPTZ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE WHEN closes_at IS NULL THEN public.ride_closes_at(kind, p_date) ELSE (p_date + closes_at) AT TIME ZONE 'Asia/Karachi' END
  FROM public.ride_times WHERE id = p_time
$$;

-- As in 20270101000000_student_rides.sql, by each time's own closing time:
-- both the old and the new one must be open.
CREATE OR REPLACE FUNCTION public.ride_after_deadline(p_kind TEXT, p_date DATE, p_old UUID, p_new UUID)
RETURNS UUID LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE
    WHEN p_new IS NOT DISTINCT FROM p_old THEN p_old
    WHEN p_new IS NULL AND NOW() < (p_date + CASE p_kind WHEN 'departure' THEN public.last_leaves(p_old) ELSE (SELECT ride_time FROM public.ride_times WHERE id = p_old) END) AT TIME ZONE 'Asia/Karachi' THEN NULL
    WHEN (p_old IS NULL OR NOW() < public.ride_time_closes_at(p_old, p_date)) AND (p_new IS NULL OR NOW() < public.ride_time_closes_at(p_new, p_date)) THEN p_new
    ELSE p_old
  END
$$;

-- The departure someone really takes that day.
CREATE OR REPLACE FUNCTION public.departure_on(p_date DATE, p_departure UUID)
RETURNS UUID LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE((SELECT moved_to FROM public.cancelled_rides WHERE ride_date = p_date AND ride_time_id = p_departure), p_departure)
$$;

-- What counts of someone's choices: the day's own one, else the usual one, if
-- that date has it. Empty = not going, or they still have to pick (rides_on).
CREATE OR REPLACE FUNCTION public.picked_departure(p_date DATE, p_has_day BOOLEAN, p_day UUID, p_usual UUID)
RETURNS UUID LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.departure_on(p_date, CASE
    WHEN p_has_day AND (p_day IS NULL OR public.in_plan(p_day, p_date)) THEN p_day
    WHEN public.in_plan(p_usual, p_date) THEN p_usual
  END)
$$;

-- As in 20270101000000_student_rides.sql: the usual week is made of Regular departures only.
CREATE OR REPLACE FUNCTION public.set_weekly_ride(p_student UUID, p_weekday INT, p_arrival UUID, p_stop UUID, p_departure UUID, p_date DATE)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_today DATE := public.pk_today();
  v_near DATE := (SELECT d FROM unnest(ARRAY[v_today, v_today + 1]) d WHERE EXTRACT(ISODOW FROM d) = p_weekday);
  v_usual public.weekly_rides%ROWTYPE;
  v_day public.day_rides%ROWTYPE;
  v_arrival UUID; v_stop UUID; v_departure UUID;
  v_has_day BOOLEAN;
BEGIN
  PERFORM public.check_ride_choice(p_arrival, p_stop, p_departure);
  IF p_departure IS NOT NULL AND (NOT public.serves(p_departure, p_student) OR (SELECT plan_id FROM public.ride_times WHERE id = p_departure) IS NOT NULL) THEN
    RAISE EXCEPTION 'That departure time is no longer available. Choose another one.' USING ERRCODE = 'check_violation';
  END IF;
  SELECT * INTO v_usual FROM public.weekly_rides WHERE student_id = p_student AND weekday = p_weekday;
  IF FOUND AND p_date IS NULL AND (v_usual.arrival_id, v_usual.stop_id, v_usual.departure_id) IS NOT DISTINCT FROM (p_arrival, p_stop, p_departure) THEN
    RETURN;
  END IF;
  IF v_near IS NOT NULL THEN
    SELECT * INTO v_day FROM public.day_rides WHERE student_id = p_student AND ride_date = v_near;
    v_has_day := FOUND;
    IF NOT v_has_day THEN
      v_day.arrival_id := v_usual.arrival_id; v_day.stop_id := v_usual.stop_id; v_day.departure_id := v_usual.departure_id;
    END IF;
    v_arrival := public.ride_after_deadline('arrival', v_near, v_day.arrival_id, p_arrival);
    v_stop := CASE WHEN v_arrival IS NULL THEN NULL WHEN NOW() < public.ride_closes_at('arrival', v_near) THEN p_stop ELSE v_day.stop_id END;
    v_departure := CASE WHEN NOT EXISTS (SELECT 1 FROM public.plan_days WHERE ride_date = v_near) THEN public.ride_after_deadline('departure', v_near, v_day.departure_id, p_departure)
      WHEN v_has_day THEN v_day.departure_id ELSE p_departure END;
  END IF;

  DELETE FROM public.day_rides
  WHERE student_id = p_student AND ride_date >= v_today AND EXTRACT(ISODOW FROM ride_date) = p_weekday
    -- What was picked for a date with its own plan stays.
    AND NOT EXISTS (SELECT 1 FROM public.plan_days d WHERE d.ride_date = day_rides.ride_date)
    AND (ride_date IS NOT DISTINCT FROM p_date OR arrival_id IS NOT NULL OR departure_id IS NOT NULL);
  INSERT INTO public.weekly_rides (student_id, weekday, arrival_id, stop_id, departure_id)
  VALUES (p_student, p_weekday, p_arrival, p_stop, p_departure)
  ON CONFLICT (student_id, weekday) DO UPDATE
    SET arrival_id = EXCLUDED.arrival_id, stop_id = EXCLUDED.stop_id, departure_id = EXCLUDED.departure_id, updated_at = NOW();
  IF v_near IS NOT NULL AND (v_arrival, v_stop, v_departure) IS DISTINCT FROM (p_arrival, p_stop, p_departure) THEN
    INSERT INTO public.day_rides (student_id, ride_date, arrival_id, stop_id, departure_id)
    VALUES (p_student, v_near, v_arrival, v_stop, v_departure)
    ON CONFLICT (student_id, ride_date) DO NOTHING;
  END IF;
END;
$$;

-- As in 20270101000000_student_rides.sql, with cancelled departures, plans and universities.
CREATE OR REPLACE FUNCTION public.save_ride(p_date DATE, p_every BOOLEAN, p_arrival UUID, p_stop UUID, p_departure UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_me UUID := auth.uid();
  v_today DATE := public.pk_today();
  v_weekday INT := EXTRACT(ISODOW FROM p_date);
  v_days JSONB := (SELECT value -> 'days' FROM public.app_settings WHERE key = 'rides');
  v_usual public.weekly_rides%ROWTYPE;
  v_old public.day_rides%ROWTYPE;
  v_has_usual BOOLEAN;
  v_has_day BOOLEAN;
  v_raw UUID;
  v_same BOOLEAN;
BEGIN
  -- Also makes two saves by the same student wait for each other.
  PERFORM 1 FROM public.profiles WHERE id = v_me AND role = 'student' AND status = 'active' FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'You can choose rides once the office approves you.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_date IS NULL OR p_date < v_today OR p_date > v_today + 120 THEN
    RAISE EXCEPTION 'Choose a day from today, up to four months ahead.' USING ERRCODE = 'check_violation';
  END IF;
  IF NOT COALESCE(v_days, '[1, 2, 3, 4, 5]') @> to_jsonb(v_weekday) OR EXISTS (SELECT 1 FROM public.holidays WHERE date = p_date) THEN
    RAISE EXCEPTION 'There are no rides on that day.' USING ERRCODE = 'check_violation';
  END IF;
  IF p_every THEN
    PERFORM public.set_weekly_ride(v_me, v_weekday, p_arrival, p_stop, p_departure, p_date);
    RETURN;
  END IF;

  SELECT * INTO v_usual FROM public.weekly_rides WHERE student_id = v_me AND weekday = v_weekday;
  v_has_usual := FOUND;
  SELECT * INTO v_old FROM public.day_rides WHERE student_id = v_me AND ride_date = p_date;
  v_has_day := FOUND;
  IF NOT v_has_day THEN
    v_old.arrival_id := v_usual.arrival_id; v_old.stop_id := v_usual.stop_id; v_old.departure_id := v_usual.departure_id;
  END IF;
  -- A cancelled departure counts as the one its students were moved to, one of another plan as nothing.
  v_raw := v_old.departure_id;
  v_old.departure_id := public.picked_departure(p_date, v_has_day, v_raw, v_usual.departure_id);
  -- Only the arrival changed, and they still have to pick a departure: that stays so.
  v_same := p_departure IS NOT DISTINCT FROM v_old.departure_id OR (v_old.departure_id IS NULL AND p_departure = v_raw);
  -- What stays as it was isn't checked again: the office may have hidden it since.
  PERFORM public.check_ride_choice(
    CASE WHEN (p_arrival, p_stop) IS DISTINCT FROM (v_old.arrival_id, v_old.stop_id) THEN p_arrival END, p_stop,
    CASE WHEN NOT v_same THEN p_departure END);
  IF NOT v_same AND p_departure IS NOT NULL AND NOT (public.in_plan(p_departure, p_date) AND public.serves(p_departure, v_me)) THEN
    RAISE EXCEPTION 'That departure time is no longer available. Choose another one.' USING ERRCODE = 'check_violation';
  END IF;
  IF public.ride_after_deadline('arrival', p_date, v_old.arrival_id, p_arrival) IS DISTINCT FROM p_arrival
     OR (p_stop IS DISTINCT FROM v_old.stop_id AND p_arrival IS NOT NULL AND NOW() >= public.ride_closes_at('arrival', p_date)) THEN
    RAISE EXCEPTION 'The time to change this arrival has passed.' USING ERRCODE = 'check_violation';
  END IF;
  IF NOT v_same AND public.ride_after_deadline('departure', p_date, v_old.departure_id, p_departure) IS DISTINCT FROM p_departure THEN
    RAISE EXCEPTION 'The time to change this departure has passed.' USING ERRCODE = 'check_violation';
  END IF;

  IF v_has_usual AND (v_usual.arrival_id, v_usual.stop_id, v_usual.departure_id) IS NOT DISTINCT FROM (p_arrival, p_stop, p_departure) THEN
    DELETE FROM public.day_rides WHERE student_id = v_me AND ride_date = p_date;
  ELSE
    INSERT INTO public.day_rides (student_id, ride_date, arrival_id, stop_id, departure_id)
    VALUES (v_me, p_date, p_arrival, p_stop, p_departure)
    ON CONFLICT (student_id, ride_date) DO UPDATE
      SET arrival_id = EXCLUDED.arrival_id, stop_id = EXCLUDED.stop_id, departure_id = EXCLUDED.departure_id, updated_at = NOW();
  END IF;
END;
$$;

-- ---------------------------------------------------------------------------
-- Who rides on a date
-- ---------------------------------------------------------------------------
-- unpicked: they go home that day, but at a time this date doesn't have.
CREATE OR REPLACE FUNCTION public.rides_on(p_date DATE)
RETURNS TABLE (student_id UUID, arrival_id UUID, stop_id UUID, departure_id UUID, unpicked BOOLEAN)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p.id,
    CASE WHEN d.student_id IS NULL THEN w.arrival_id ELSE d.arrival_id END,
    CASE WHEN d.student_id IS NULL THEN w.stop_id ELSE d.stop_id END,
    x.departure_id, x.departure_id IS NULL AND CASE WHEN d.student_id IS NULL THEN w.departure_id ELSE d.departure_id END IS NOT NULL
  FROM public.profiles p
  LEFT JOIN public.day_rides d ON d.student_id = p.id AND d.ride_date = p_date
  LEFT JOIN public.weekly_rides w ON w.student_id = p.id AND w.weekday = EXTRACT(ISODOW FROM p_date)
  CROSS JOIN LATERAL (SELECT public.picked_departure(p_date, d.student_id IS NOT NULL, d.departure_id, w.departure_id) AS departure_id) x
  WHERE p.role = 'student' AND p.status = 'active' AND (d.student_id IS NOT NULL OR w.student_id IS NOT NULL)
    AND (p.fee_start_date IS NULL OR p.fee_start_date <= p_date)
    AND NOT EXISTS (SELECT 1 FROM public.holidays WHERE date = p_date)
    AND COALESCE((SELECT value -> 'days' FROM public.app_settings WHERE key = 'rides'), '[1, 2, 3, 4, 5]') @> to_jsonb(EXTRACT(ISODOW FROM p_date)::INT)
$$;

-- For the office's screen: names, area and van, one row for each student riding that day.
CREATE OR REPLACE FUNCTION public.office_riders(p_date DATE, p_kind TEXT)
RETURNS TABLE (student_id UUID, full_name TEXT, phone TEXT, gender TEXT, institution TEXT, area TEXT, stop_id UUID, ride_time_id UUID, coaster_id UUID, sent_coaster_id UUID)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.must_run_operations();
  RETURN QUERY
  SELECT p.id, p.full_name, p.phone, p.gender::TEXT, p.institution, COALESCE(NULLIF(btrim(pp.area), ''), h.name), CASE p_kind WHEN 'arrival' THEN r.stop_id ELSE p.pickup_point_id END, t.id, s.coaster_id, s.sent_coaster_id
  FROM public.rides_on(p_date) r
  JOIN public.ride_times t ON t.id = CASE p_kind WHEN 'arrival' THEN r.arrival_id ELSE r.departure_id END
  JOIN public.profiles p ON p.id = r.student_id
  LEFT JOIN public.pickup_points pp ON pp.id = CASE p_kind WHEN 'arrival' THEN r.stop_id ELSE p.pickup_point_id END
  LEFT JOIN public.home_routes h ON h.id = pp.home_route_id
  LEFT JOIN public.ride_seats s ON s.ride_date = p_date AND s.ride_time_id = t.id AND s.student_id = p.id
  ORDER BY p.full_name, p.id;
END;
$$;

-- How many still have to pick a time for a date with its own plan.
CREATE OR REPLACE FUNCTION public.office_unpicked(p_date DATE)
RETURNS INTEGER LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.must_run_operations();
  RETURN (SELECT COUNT(*) FROM public.rides_on(p_date) WHERE unpicked);
END;
$$;

-- ---------------------------------------------------------------------------
-- What the office does
-- ---------------------------------------------------------------------------
-- One change at a time for a day, so two people in the office can't cross.
CREATE OR REPLACE FUNCTION public.lock_ride_day(p_date DATE)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.must_run_operations();
  IF p_date IS NULL OR p_date < public.pk_today() THEN
    RAISE EXCEPTION 'That day has passed.' USING ERRCODE = 'check_violation';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('ride_day'), p_date - DATE '2000-01-01');
END;
$$;

-- These students go in this van. No van = take them out again.
CREATE OR REPLACE FUNCTION public.choose_van(p_date DATE, p_time UUID, p_students UUID[], p_van UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.lock_ride_day(p_date);
  IF p_van IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.coasters WHERE id = p_van AND maintenance_status = 'active') THEN
    RAISE EXCEPTION 'That van is not running. Choose another one.' USING ERRCODE = 'check_violation';
  END IF;
  IF EXISTS (SELECT 1 FROM unnest(p_students) x WHERE NOT EXISTS (SELECT 1 FROM public.rides_on(p_date) r WHERE r.student_id = x AND p_time IN (r.arrival_id, r.departure_id))) THEN
    RAISE EXCEPTION 'A student has just changed their time. Look at the list again.' USING ERRCODE = 'check_violation';
  END IF;
  INSERT INTO public.ride_seats (ride_date, ride_time_id, student_id, coaster_id)
  SELECT DISTINCT p_date, p_time, x, p_van FROM unnest(p_students) x
  ON CONFLICT (ride_date, ride_time_id, student_id) DO UPDATE SET coaster_id = EXCLUDED.coaster_id;
END;
$$;

-- Tells every student of that ride their van. Only those with a new one get an alert.
CREATE OR REPLACE FUNCTION public.send_vans(p_date DATE, p_time UUID)
RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_time public.ride_times%ROWTYPE; v_left INTEGER; v_off TEXT; v_count INTEGER := 0; v_new BOOLEAN; x RECORD;
BEGIN
  PERFORM public.lock_ride_day(p_date);
  SELECT * INTO v_time FROM public.ride_times WHERE id = p_time;
  SELECT COUNT(*) FILTER (WHERE s.coaster_id IS NULL), MIN(c.coaster_number) FILTER (WHERE c.maintenance_status <> 'active') INTO v_left, v_off
  FROM public.rides_on(p_date) r
  LEFT JOIN public.ride_seats s ON s.ride_date = p_date AND s.ride_time_id = p_time AND s.student_id = r.student_id
  LEFT JOIN public.coasters c ON c.id = s.coaster_id
  WHERE p_time IN (r.arrival_id, r.departure_id);
  IF v_left > 0 THEN
    RAISE EXCEPTION 'Not everyone has a van yet: % left.', v_left USING ERRCODE = 'check_violation';
  ELSIF v_off IS NOT NULL THEN
    RAISE EXCEPTION 'Van % is not running. Choose another one.', v_off USING ERRCODE = 'check_violation';
  END IF;
  FOR x IN
    SELECT s.student_id, s.coaster_id, s.sent_coaster_id, c.coaster_number, v.note FROM public.ride_seats s
    JOIN public.rides_on(p_date) r ON r.student_id = s.student_id AND p_time IN (r.arrival_id, r.departure_id)
    JOIN public.coasters c ON c.id = s.coaster_id
    LEFT JOIN public.ride_vans v ON v.ride_date = p_date AND v.ride_time_id = p_time AND v.coaster_id = s.coaster_id
    WHERE s.ride_date = p_date AND s.ride_time_id = p_time AND (s.sent_coaster_id IS DISTINCT FROM s.coaster_id OR (v.note IS NOT NULL AND v.note IS DISTINCT FROM v.sent_note))
  LOOP
    v_new := x.sent_coaster_id IS DISTINCT FROM x.coaster_id;
    UPDATE public.ride_seats SET sent_coaster_id = x.coaster_id WHERE ride_date = p_date AND ride_time_id = p_time AND student_id = x.student_id;
    PERFORM public.queue_message(x.student_id, 'van', CASE WHEN NOT v_new THEN 'Note about your van: ' WHEN x.sent_coaster_id IS NULL THEN 'Your van: ' ELSE 'Your van changed: ' END || x.coaster_number,
      to_char(p_date, 'FMDay FMDD FMMonth') || ', ' || to_char(public.leaves_for(p_time, x.student_id), 'FMHH12:MI AM') || CASE v_time.kind WHEN 'arrival' THEN ' arrival. ' ELSE ' departure. ' END || COALESCE(x.note, 'Open the app to see the driver.'),
      '/dashboard', 'van:' || x.student_id || ':' || p_date || ':' || p_time || ':' || gen_random_uuid(), true);
    v_count := v_count + 1;
  END LOOP;
  UPDATE public.ride_vans SET sent_note = note WHERE ride_date = p_date AND ride_time_id = p_time AND sent_note IS DISTINCT FROM note;
  RETURN v_count;
END;
$$;

-- For the students in that van. They see it after send_vans.
CREATE OR REPLACE FUNCTION public.set_van_note(p_date DATE, p_time UUID, p_van UUID, p_note TEXT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.lock_ride_day(p_date);
  IF char_length(btrim(p_note)) > 200 THEN RAISE EXCEPTION 'Keep the note under 200 letters.' USING ERRCODE = 'check_violation'; END IF;
  INSERT INTO public.ride_vans (ride_date, ride_time_id, coaster_id, note) VALUES (p_date, p_time, p_van, NULLIF(btrim(p_note), ''))
  ON CONFLICT (ride_date, ride_time_id, coaster_id) DO UPDATE SET note = EXCLUDED.note;
END;
$$;

-- Fills in the vans of the last time this ride was sent, for students who have
-- none yet: their own van then, else the one most of their area was in. Leaves
-- out vans that aren't running, or are out on another trip less than 110
-- minutes away (ROUND_TRIP in lib/office/trips.ts). Sends nothing.
CREATE OR REPLACE FUNCTION public.same_vans(p_date DATE, p_time UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_time public.ride_times%ROWTYPE; v_ids UUID[]; v_last DATE; v_from UUID; v_vans UUID[]; v_filled INTEGER; v_off TEXT[];
BEGIN
  PERFORM public.lock_ride_day(p_date);
  SELECT * INTO v_time FROM public.ride_times WHERE id = p_time;
  -- A copy in another plan and the one it was copied from are the same ride.
  v_ids := ARRAY(SELECT id FROM public.ride_times WHERE COALESCE(copied_from, id) = COALESCE(v_time.copied_from, v_time.id));
  SELECT ride_date, ride_time_id INTO v_last, v_from FROM public.ride_seats
  WHERE ride_time_id = ANY (v_ids) AND ride_date < p_date AND sent_coaster_id IS NOT NULL ORDER BY ride_date DESC LIMIT 1;
  IF v_last IS NULL THEN RETURN jsonb_build_object('date', NULL, 'filled', 0, 'off', '[]'::JSONB); END IF;

  SELECT ARRAY_AGG(id) FILTER (WHERE usable), ARRAY_AGG(coaster_number ORDER BY coaster_number) FILTER (WHERE NOT usable) INTO v_vans, v_off FROM (
    SELECT c.id, c.coaster_number, c.maintenance_status = 'active' AND NOT EXISTS (
      SELECT 1 FROM public.ride_seats s JOIN public.ride_times t ON t.id = s.ride_time_id
      JOIN public.rides_on(p_date) r ON r.student_id = s.student_id AND t.id IN (r.arrival_id, r.departure_id)
      WHERE s.ride_date = p_date AND s.coaster_id = c.id AND t.id <> p_time AND t.kind = v_time.kind AND ABS(EXTRACT(EPOCH FROM t.ride_time - v_time.ride_time)) < 110 * 60) AS usable
    FROM public.coasters c WHERE c.id IN (SELECT sent_coaster_id FROM public.ride_seats WHERE ride_date = v_last AND ride_time_id = v_from)
  ) x;

  WITH before AS (
    SELECT s.student_id, s.sent_coaster_id AS van, COALESCE(NULLIF(btrim(pp.area), ''), pp.home_route_id::TEXT) AS area FROM public.ride_seats s
    JOIN public.profiles p ON p.id = s.student_id LEFT JOIN public.pickup_points pp ON pp.id = p.pickup_point_id
    WHERE s.ride_date = v_last AND s.ride_time_id = v_from AND s.sent_coaster_id = ANY (v_vans)
  ), new AS (
    SELECT r.student_id, COALESCE(
      (SELECT b.van FROM before b WHERE b.student_id = r.student_id),
      (SELECT b.van FROM before b WHERE b.area = COALESCE(NULLIF(btrim(pp.area), ''), pp.home_route_id::TEXT) GROUP BY b.van ORDER BY COUNT(*) DESC, b.van LIMIT 1)) AS van
    FROM public.rides_on(p_date) r JOIN public.profiles p ON p.id = r.student_id LEFT JOIN public.pickup_points pp ON pp.id = p.pickup_point_id
    WHERE p_time IN (r.arrival_id, r.departure_id)
      AND NOT EXISTS (SELECT 1 FROM public.ride_seats s WHERE s.ride_date = p_date AND s.ride_time_id = p_time AND s.student_id = r.student_id AND s.coaster_id IS NOT NULL)
  )
  INSERT INTO public.ride_seats (ride_date, ride_time_id, student_id, coaster_id) SELECT p_date, p_time, student_id, van FROM new WHERE van IS NOT NULL
  ON CONFLICT (ride_date, ride_time_id, student_id) DO UPDATE SET coaster_id = EXCLUDED.coaster_id;
  GET DIAGNOSTICS v_filled = ROW_COUNT;
  -- The road too. Not the note: that was about that day.
  INSERT INTO public.ride_vans (ride_date, ride_time_id, coaster_id, road)
  SELECT p_date, p_time, coaster_id, road FROM public.ride_vans WHERE ride_date = v_last AND ride_time_id = v_from AND road IS NOT NULL
    AND coaster_id IN (SELECT coaster_id FROM public.ride_seats WHERE ride_date = p_date AND ride_time_id = p_time)
  ON CONFLICT (ride_date, ride_time_id, coaster_id) DO UPDATE SET road = COALESCE(ride_vans.road, EXCLUDED.road);
  RETURN jsonb_build_object('date', v_last, 'filled', v_filled, 'off', COALESCE(to_jsonb(v_off), '[]'::JSONB));
END;
$$;

CREATE OR REPLACE FUNCTION public.set_van_road(p_date DATE, p_time UUID, p_van UUID, p_road TEXT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.lock_ride_day(p_date);
  INSERT INTO public.ride_vans (ride_date, ride_time_id, coaster_id, road) VALUES (p_date, p_time, p_van, NULLIF(btrim(p_road), ''))
  ON CONFLICT (ride_date, ride_time_id, coaster_id) DO UPDATE SET road = EXCLUDED.road;
END;
$$;

-- 0 = on time again. The students who were told this van get an alert.
CREATE OR REPLACE FUNCTION public.set_van_late(p_date DATE, p_time UUID, p_van UUID, p_minutes INT)
RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_number TEXT := (SELECT coaster_number FROM public.coasters WHERE id = p_van); v_count INTEGER := 0; x RECORD;
BEGIN
  PERFORM public.lock_ride_day(p_date);
  IF COALESCE((SELECT late_minutes FROM public.ride_vans WHERE ride_date = p_date AND ride_time_id = p_time AND coaster_id = p_van), 0) = p_minutes THEN RETURN 0; END IF;
  INSERT INTO public.ride_vans (ride_date, ride_time_id, coaster_id, late_minutes) VALUES (p_date, p_time, p_van, p_minutes)
  ON CONFLICT (ride_date, ride_time_id, coaster_id) DO UPDATE SET late_minutes = EXCLUDED.late_minutes;
  FOR x IN
    SELECT s.student_id FROM public.ride_seats s JOIN public.rides_on(p_date) r ON r.student_id = s.student_id AND p_time IN (r.arrival_id, r.departure_id)
    WHERE s.ride_date = p_date AND s.ride_time_id = p_time AND s.sent_coaster_id = p_van
  LOOP
    PERFORM public.queue_message(x.student_id, 'van_late', CASE WHEN p_minutes = 0 THEN 'Your van is on time again' ELSE 'Your van is ' || p_minutes || ' minutes late' END,
      'Van ' || v_number || ', ' || to_char(p_date, 'FMDay FMDD FMMonth') || '.', '/dashboard', 'van_late:' || x.student_id || ':' || gen_random_uuid(), true);
    v_count := v_count + 1;
  END LOOP;
  RETURN v_count;
END;
$$;

-- This departure doesn't go that day. Everyone goes at p_to instead.
CREATE OR REPLACE FUNCTION public.cancel_departure(p_date DATE, p_time UUID, p_to UUID)
RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_from TIME; v_to TIME; v_who UUID[]; v_student UUID;
BEGIN
  PERFORM public.lock_ride_day(p_date);
  SELECT ride_time INTO v_from FROM public.ride_times WHERE id = p_time AND kind = 'departure';
  SELECT ride_time INTO v_to FROM public.ride_times WHERE id = p_to AND kind = 'departure' AND active AND public.in_plan(id, p_date);
  IF v_from IS NULL OR v_to IS NULL OR p_to = p_time OR EXISTS (SELECT 1 FROM public.cancelled_rides WHERE ride_date = p_date AND ride_time_id IN (p_time, p_to)) THEN
    RAISE EXCEPTION 'Choose another departure that still goes that day.' USING ERRCODE = 'check_violation';
  ELSIF NOW() >= (p_date + v_from) AT TIME ZONE 'Asia/Karachi' OR NOW() >= (p_date + v_to) AT TIME ZONE 'Asia/Karachi' THEN
    RAISE EXCEPTION 'That departure has already left.' USING ERRCODE = 'check_violation';
  END IF;
  v_who := ARRAY(SELECT student_id FROM public.rides_on(p_date) WHERE departure_id = p_time);
  -- Those moved here from a departure cancelled before move on too.
  UPDATE public.cancelled_rides SET moved_to = p_to WHERE ride_date = p_date AND moved_to = p_time;
  INSERT INTO public.cancelled_rides VALUES (p_date, p_time, p_to);
  DELETE FROM public.ride_seats WHERE ride_date = p_date AND ride_time_id = p_time;
  DELETE FROM public.ride_vans WHERE ride_date = p_date AND ride_time_id = p_time;
  FOREACH v_student IN ARRAY v_who LOOP
    PERFORM public.queue_message(v_student, 'ride_moved', 'You now go home at ' || to_char(public.leaves_for(p_to, v_student), 'FMHH12:MI AM'),
      'The ' || to_char(public.leaves_for(p_time, v_student), 'FMHH12:MI AM') || ' departure on ' || to_char(p_date, 'FMDay FMDD FMMonth') || ' is cancelled.', '/dashboard', 'ride_moved:' || v_student || ':' || gen_random_uuid(), true);
  END LOOP;
  RETURN COALESCE(array_length(v_who, 1), 0);
END;
$$;

-- A departure: for everyone at p_leaves, or for some universities, each with its
-- own time: [{"name": "NDU", "at": "12:10"}, …]. No id = a new one. Only the
-- students whose own time changed, or whose university was taken off, are told.
CREATE OR REPLACE FUNCTION public.save_departure(p_id UUID, p_plan UUID, p_leaves TIME, p_closes TIME, p_universities JSONB)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_id UUID := p_id; v_first TIME := p_leaves; v_clash TEXT; v_before JSONB := '{}'; v_users UUID[];
BEGIN
  PERFORM public.must_run_operations();
  -- One at a time, so two people can't add the same departure.
  PERFORM pg_advisory_xact_lock(hashtext('ride_times'));
  IF jsonb_array_length(COALESCE(p_universities, '[]')) > 0 THEN
    SELECT MIN(at) INTO v_first FROM jsonb_to_recordset(p_universities) AS u(name TEXT, at TIME);
    IF EXISTS (SELECT 1 FROM jsonb_to_recordset(p_universities) AS u(name TEXT, at TIME) WHERE at IS NULL OR name IS NULL) THEN v_first := NULL; END IF;
  END IF;
  IF v_first IS NULL OR p_closes IS NULL THEN
    RAISE EXCEPTION 'Set every time first.' USING ERRCODE = 'check_violation';
  ELSIF p_closes >= v_first THEN
    RAISE EXCEPTION 'It must close before the vans leave.' USING ERRCODE = 'check_violation';
  ELSIF p_id IS NULL AND p_plan IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.ride_plans WHERE id = p_plan AND active) THEN
    RAISE EXCEPTION 'That plan is no longer on the list.' USING ERRCODE = 'check_violation';
  END IF;
  -- The same university twice at the same time. '' stands for everyone.
  WITH mine AS (SELECT name, at FROM jsonb_to_recordset(COALESCE(p_universities, '[]')) AS u(name TEXT, at TIME)
      UNION ALL SELECT '', p_leaves WHERE jsonb_array_length(COALESCE(p_universities, '[]')) = 0),
    others AS (SELECT COALESCE(u.university, '') AS name, COALESCE(u.leaves_at, t.ride_time) AS at FROM public.ride_times t LEFT JOIN public.departure_universities u ON u.ride_time_id = t.id
      WHERE t.kind = 'departure' AND t.active AND t.id IS DISTINCT FROM p_id
        AND t.plan_id IS NOT DISTINCT FROM CASE WHEN p_id IS NULL THEN p_plan ELSE (SELECT plan_id FROM public.ride_times WHERE id = p_id) END)
  SELECT COALESCE(NULLIF(m.name, ''), NULLIF(o.name, ''), 'Everyone') || ' already has a departure at ' || to_char(m.at, 'FMHH12:MI AM') || '.' INTO v_clash
  FROM mine m JOIN others o ON o.at = m.at AND (o.name = m.name OR o.name = '' OR m.name = '') LIMIT 1;
  IF v_clash IS NOT NULL THEN RAISE EXCEPTION '%', v_clash USING ERRCODE = 'check_violation'; END IF;

  IF p_id IS NULL THEN
    INSERT INTO public.ride_times (kind, ride_time, closes_at, plan_id) VALUES ('departure', v_first, p_closes, p_plan) RETURNING id INTO v_id;
  ELSE
    v_users := ARRAY(SELECT DISTINCT p.id FROM public.profiles p JOIN (
        SELECT student_id, departure_id FROM public.weekly_rides
        UNION ALL SELECT student_id, departure_id FROM public.day_rides WHERE ride_date >= public.pk_today()
      ) r ON r.student_id = p.id WHERE p.status = 'active' AND r.departure_id = p_id);
    v_before := COALESCE((SELECT jsonb_object_agg(x, CASE WHEN public.serves(p_id, x) THEN public.leaves_for(p_id, x)::TEXT ELSE '' END) FROM unnest(v_users) x), '{}');
    PERFORM set_config('eagle.own_alerts', 'on', true);
    UPDATE public.ride_times SET ride_time = v_first, closes_at = p_closes WHERE id = p_id AND kind = 'departure' AND active;
    IF NOT FOUND THEN RAISE EXCEPTION 'That departure is no longer on the list.' USING ERRCODE = 'check_violation'; END IF;
    PERFORM set_config('eagle.own_alerts', '', true);
    DELETE FROM public.departure_universities WHERE ride_time_id = p_id;
  END IF;
  INSERT INTO public.departure_universities SELECT v_id, name, at FROM jsonb_to_recordset(COALESCE(p_universities, '[]')) AS u(name TEXT, at TIME);
  -- The same alert as when an arrival's time changes, once for everything changed within the hour.
  INSERT INTO public.inbox_messages (user_id, kind, title, body, url, dedupe_key, send_at)
  SELECT x, 'times_changed', 'Your ride times changed', 'The office changed a time you use. Open the app to check your week.', '/dashboard',
    'times_changed:' || x || ':' || to_char(NOW() AT TIME ZONE 'UTC', 'YYYYMMDDHH24'), NOW() + INTERVAL '10 minutes'
  FROM unnest(v_users) x
  WHERE v_before ->> x::TEXT IS DISTINCT FROM CASE WHEN public.serves(v_id, x) THEN public.leaves_for(v_id, x)::TEXT ELSE '' END
  ON CONFLICT (dedupe_key) DO NOTHING;
  RETURN v_id;
END;
$$;
-- save_departure tells the right students itself.
DROP TRIGGER IF EXISTS inbox_on_ride_time ON public.ride_times;
CREATE TRIGGER inbox_on_ride_time AFTER UPDATE OF ride_time, active ON public.ride_times
  FOR EACH ROW WHEN ((NEW.ride_time <> OLD.ride_time OR (OLD.active AND NOT NEW.active)) AND COALESCE(current_setting('eagle.own_alerts', true), '') <> 'on')
  EXECUTE FUNCTION public.inbox_on_ride_time();

-- A new plan is always a copy of another one (p_from empty = Regular). With an id: a new name.
CREATE OR REPLACE FUNCTION public.save_plan(p_id UUID, p_name TEXT, p_from UUID)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_id UUID := p_id; v_name TEXT := NULLIF(btrim(p_name), ''); v_new UUID; x RECORD;
BEGIN
  PERFORM public.must_run_operations();
  PERFORM pg_advisory_xact_lock(hashtext('ride_times'));
  IF v_name IS NULL OR char_length(v_name) > 40 THEN
    RAISE EXCEPTION 'Give the plan a short name.' USING ERRCODE = 'check_violation';
  ELSIF lower(v_name) = 'regular' OR EXISTS (SELECT 1 FROM public.ride_plans WHERE active AND lower(btrim(name)) = lower(v_name) AND id IS DISTINCT FROM p_id) THEN
    RAISE EXCEPTION 'There is already a plan called %.', v_name USING ERRCODE = 'check_violation';
  END IF;
  IF p_id IS NOT NULL THEN
    UPDATE public.ride_plans SET name = v_name WHERE id = p_id AND active;
    IF NOT FOUND THEN RAISE EXCEPTION 'That plan is no longer on the list.' USING ERRCODE = 'check_violation'; END IF;
    RETURN p_id;
  END IF;
  INSERT INTO public.ride_plans (name) VALUES (v_name) RETURNING id INTO v_id;
  FOR x IN SELECT * FROM public.ride_times WHERE kind = 'departure' AND active AND plan_id IS NOT DISTINCT FROM p_from LOOP
    INSERT INTO public.ride_times (kind, ride_time, closes_at, plan_id, copied_from) VALUES ('departure', x.ride_time, x.closes_at, v_id, COALESCE(x.copied_from, x.id)) RETURNING id INTO v_new;
    INSERT INTO public.departure_universities SELECT v_new, university, leaves_at FROM public.departure_universities WHERE ride_time_id = x.id;
  END LOOP;
  RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.remove_plan(p_id UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.must_run_operations();
  IF EXISTS (SELECT 1 FROM public.plan_days WHERE plan_id = p_id AND ride_date >= public.pk_today()) THEN
    RAISE EXCEPTION 'This plan is still used on a coming day. Set that day back to Regular first.' USING ERRCODE = 'check_violation';
  END IF;
  UPDATE public.ride_plans SET active = false WHERE id = p_id;
END;
$$;

-- These dates run on this plan (empty = Regular). Everyone who has to pick a
-- time again gets one alert, whatever the number of days. Gives back how many.
CREATE OR REPLACE FUNCTION public.set_plan_days(p_from DATE, p_to DATE, p_plan UUID)
RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_today DATE := public.pk_today(); v_name TEXT := (SELECT name FROM public.ride_plans WHERE id = p_plan AND active);
  v_pick UUID[] := '{}'; v_back UUID[] := '{}'; v_before JSONB; v_day DATE; v_when TEXT; x UUID;
BEGIN
  PERFORM public.must_run_operations();
  IF p_from IS NULL OR p_to IS NULL OR p_from < v_today OR p_to < p_from OR p_to > v_today + 120 THEN
    RAISE EXCEPTION 'Choose days from today, up to four months ahead.' USING ERRCODE = 'check_violation';
  ELSIF p_plan IS NOT NULL AND (v_name IS NULL OR NOT EXISTS (SELECT 1 FROM public.ride_times WHERE plan_id = p_plan AND active)) THEN
    RAISE EXCEPTION 'Add a departure to this plan first.' USING ERRCODE = 'check_violation';
  ELSIF p_from = v_today AND EXISTS (SELECT 1 FROM public.rides_on(v_today) r JOIN public.ride_times t ON t.id = r.departure_id WHERE NOW() >= (v_today + t.ride_time) AT TIME ZONE 'Asia/Karachi') THEN
    RAISE EXCEPTION 'A departure has already left today. Start from tomorrow.' USING ERRCODE = 'check_violation';
  ELSIF p_from = v_today AND NOT EXISTS (SELECT 1 FROM public.ride_times WHERE kind = 'departure' AND active AND plan_id IS NOT DISTINCT FROM p_plan AND NOW() < public.ride_time_closes_at(id, v_today)) THEN
    RAISE EXCEPTION 'These departures have all closed for today. Start from tomorrow.' USING ERRCODE = 'check_violation';
  END IF;
  FOR v_day IN SELECT d::DATE FROM generate_series(p_from, p_to, INTERVAL '1 day') d ORDER BY 1 LOOP
    CONTINUE WHEN (SELECT plan_id FROM public.plan_days WHERE ride_date = v_day) IS NOT DISTINCT FROM p_plan;
    PERFORM public.lock_ride_day(v_day);
    v_before := COALESCE((SELECT jsonb_object_agg(student_id, departure_id) FROM public.rides_on(v_day) WHERE departure_id IS NOT NULL OR unpicked), '{}');
    DELETE FROM public.plan_days WHERE ride_date = v_day;
    IF p_plan IS NOT NULL THEN INSERT INTO public.plan_days VALUES (v_day, p_plan); END IF;
    DELETE FROM public.ride_seats s USING public.ride_times t WHERE t.id = s.ride_time_id AND t.kind = 'departure' AND s.ride_date = v_day;
    DELETE FROM public.ride_vans s USING public.ride_times t WHERE t.id = s.ride_time_id AND t.kind = 'departure' AND s.ride_date = v_day;
    DELETE FROM public.cancelled_rides WHERE ride_date = v_day;
    v_pick := v_pick || ARRAY(SELECT student_id FROM public.rides_on(v_day) WHERE unpicked AND v_before ? student_id::TEXT);
    v_back := v_back || ARRAY(SELECT student_id FROM public.rides_on(v_day) WHERE departure_id IS NOT NULL AND v_before ? student_id::TEXT AND v_before ->> student_id::TEXT IS DISTINCT FROM departure_id::TEXT);
  END LOOP;
  v_when := to_char(p_from, 'FMDay FMDD FMMonth') || CASE WHEN p_to > p_from THEN ' to ' || to_char(p_to, 'FMDay FMDD FMMonth') ELSE '' END;
  FOR x IN SELECT DISTINCT unnest(v_pick) LOOP
    PERFORM public.queue_message(x, 'times_changed', 'Choose your time home', v_when || ': the departure times are different' || COALESCE(' (' || v_name || ')', '') || '. Open the app and pick yours.', '/dashboard#departure', 'plan:' || x || ':' || gen_random_uuid(), true);
  END LOOP;
  FOR x IN SELECT DISTINCT unnest(v_back) EXCEPT SELECT unnest(v_pick) LOOP
    PERFORM public.queue_message(x, 'times_changed', 'Your usual time home is back', v_when || ': the usual departure times count again.', '/dashboard#departure', 'plan:' || x || ':' || gen_random_uuid(), true);
  END LOOP;
  RETURN (SELECT COUNT(DISTINCT y) FROM unnest(v_pick) y);
END;
$$;

-- ---------------------------------------------------------------------------
-- Arrivals and their stops
-- ---------------------------------------------------------------------------
-- As in 20261223000000_sector_board.sql, and a stop without a university or
-- home route suits everyone.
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
       WHERE id = NEW.pickup_point_id AND ((route_id IS NULL AND home_route_id IS NULL) OR route_id = NEW.requested_route_id OR EXISTS (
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

-- Students choose from the stops the arrivals go to, so there is one list to
-- keep. While no arrival has stops, the old stops stay as they are.
CREATE OR REPLACE FUNCTION public.stops_follow_arrivals()
RETURNS VOID LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  WITH used AS (SELECT DISTINCT s.stop_id FROM public.ride_time_stops s JOIN public.ride_times t ON t.id = s.ride_time_id WHERE t.kind = 'arrival' AND t.active)
  UPDATE public.pickup_points p SET active = p.id IN (SELECT stop_id FROM used)
  WHERE EXISTS (SELECT 1 FROM used) AND p.active IS DISTINCT FROM (p.id IN (SELECT stop_id FROM used))
$$;

-- An arrival with all its stops: [{"id", "name", "area", "at"}]. No id = the
-- stop with that name in that area, or a new one. A new name or area for a
-- stop counts in every arrival. The alerts come from the triggers of
-- 20270103000000_phone_alerts.sql: only to students whose own time changed.
CREATE OR REPLACE FUNCTION public.save_arrival(p_id UUID, p_time TIME, p_stops JSONB)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_id UUID := p_id; v_stop UUID; v_ids UUID[] := '{}'; v_bad TEXT; x RECORD;
BEGIN
  PERFORM public.must_run_operations();
  PERFORM pg_advisory_xact_lock(hashtext('ride_times'));
  IF p_time IS NULL THEN
    RAISE EXCEPTION 'Set when it reaches the universities.' USING ERRCODE = 'check_violation';
  ELSIF jsonb_array_length(COALESCE(p_stops, '[]')) = 0 THEN
    RAISE EXCEPTION 'Add at least one stop.' USING ERRCODE = 'check_violation';
  ELSIF EXISTS (SELECT 1 FROM public.ride_times WHERE kind = 'arrival' AND active AND ride_time = p_time AND id IS DISTINCT FROM p_id) THEN
    RAISE EXCEPTION 'There is already an arrival at %.', to_char(p_time, 'FMHH12:MI AM') USING ERRCODE = 'check_violation';
  END IF;
  IF p_id IS NULL THEN
    INSERT INTO public.ride_times (kind, ride_time) VALUES ('arrival', p_time) RETURNING id INTO v_id;
  ELSE
    UPDATE public.ride_times SET ride_time = p_time WHERE id = p_id AND kind = 'arrival' AND active;
    IF NOT FOUND THEN RAISE EXCEPTION 'That arrival is no longer on the list.' USING ERRCODE = 'check_violation'; END IF;
  END IF;
  FOR x IN SELECT s.id, btrim(regexp_replace(COALESCE(s.name, ''), '\s+', ' ', 'g')) AS name, NULLIF(btrim(regexp_replace(COALESCE(s.area, ''), '\s+', ' ', 'g')), '') AS area, s.at
    FROM jsonb_to_recordset(p_stops) AS s(id UUID, name TEXT, area TEXT, at TIME) LOOP
    IF char_length(x.name) NOT BETWEEN 2 AND 80 OR char_length(COALESCE(x.area, '')) > 40 THEN
      RAISE EXCEPTION 'Give every stop a short name.' USING ERRCODE = 'check_violation';
    ELSIF x.at IS NULL THEN
      RAISE EXCEPTION 'Set the time for %.', x.name USING ERRCODE = 'check_violation';
    ELSIF x.at >= p_time THEN
      RAISE EXCEPTION '% must be before the van reaches the universities.', x.name USING ERRCODE = 'check_violation';
    END IF;
    v_stop := x.id;
    IF v_stop IS NULL THEN
      SELECT id INTO v_stop FROM public.pickup_points WHERE route_id IS NULL AND home_route_id IS NULL
        AND lower(btrim(name)) = lower(x.name) AND lower(COALESCE(area, '')) = lower(COALESCE(x.area, '')) ORDER BY active DESC, id LIMIT 1;
    END IF;
    IF v_stop IS NULL THEN
      INSERT INTO public.pickup_points (name, area) VALUES (x.name, x.area) RETURNING id INTO v_stop;
    ELSE
      UPDATE public.pickup_points SET name = x.name, area = x.area WHERE id = v_stop AND (name, area) IS DISTINCT FROM (x.name, x.area);
      IF NOT EXISTS (SELECT 1 FROM public.pickup_points WHERE id = v_stop) THEN RAISE EXCEPTION '% is no longer on the list.', x.name USING ERRCODE = 'check_violation'; END IF;
    END IF;
    IF v_stop = ANY (v_ids) THEN RAISE EXCEPTION '% is on the list twice.', x.name USING ERRCODE = 'check_violation'; END IF;
    v_ids := v_ids || v_stop;
    INSERT INTO public.ride_time_stops (ride_time_id, stop_id, stop_time) VALUES (v_id, v_stop, x.at)
    ON CONFLICT (ride_time_id, stop_id) DO UPDATE SET stop_time = EXCLUDED.stop_time;
  END LOOP;
  -- Two stops can't end up with the same name in the same area.
  SELECT MIN(name) INTO v_bad FROM public.pickup_points WHERE id = ANY (v_ids) GROUP BY lower(name), lower(COALESCE(area, '')) HAVING COUNT(*) > 1 LIMIT 1;
  IF v_bad IS NOT NULL THEN RAISE EXCEPTION '% is on the list twice.', v_bad USING ERRCODE = 'check_violation'; END IF;
  DELETE FROM public.ride_time_stops WHERE ride_time_id = v_id AND NOT stop_id = ANY (v_ids);
  PERFORM public.stops_follow_arrivals();
  RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.remove_arrival(p_id UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.must_run_operations();
  UPDATE public.ride_times SET active = false WHERE id = p_id AND kind = 'arrival';
  PERFORM public.stops_follow_arrivals();
END;
$$;

-- Until when, the day before, students can change an arrival.
CREATE OR REPLACE FUNCTION public.set_arrival_cutoff(p_time TIME)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.must_run_operations();
  IF p_time IS NULL THEN RAISE EXCEPTION 'Set a time.' USING ERRCODE = 'check_violation'; END IF;
  UPDATE public.app_settings SET value = value || jsonb_build_object('arrival_cutoff', to_char(p_time, 'HH24:MI')) WHERE key = 'rides';
END;
$$;

-- A university students can choose when they sign up, with its monthly fee.
CREATE OR REPLACE FUNCTION public.add_university(p_name TEXT, p_fee INT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_name TEXT := btrim(regexp_replace(COALESCE(p_name, ''), '\s+', ' ', 'g'));
BEGIN
  PERFORM public.must_run_operations();
  IF char_length(v_name) NOT BETWEEN 2 AND 80 THEN
    RAISE EXCEPTION 'Write the university''s name.' USING ERRCODE = 'check_violation';
  ELSIF COALESCE(p_fee, 0) NOT BETWEEN 1 AND 1000000 THEN
    RAISE EXCEPTION 'Write its monthly fee.' USING ERRCODE = 'check_violation';
  ELSIF EXISTS (SELECT 1 FROM public.departure_groups WHERE lower(btrim(university)) = lower(v_name))
     OR EXISTS (SELECT 1 FROM public.routes WHERE lower(btrim(name)) = lower(v_name)) THEN
    RAISE EXCEPTION '% is already on the list.', v_name USING ERRCODE = 'check_violation';
  END IF;
  INSERT INTO public.routes (name, price) VALUES (v_name, p_fee);
  INSERT INTO public.departure_groups (university, department, active) VALUES (v_name, 'All programs', true);
END;
$$;

-- Off: new students can't choose it; nothing changes for the students it has.
-- One nobody ever used, added here, goes away altogether with its fee.
-- Returns true when it is gone.
CREATE OR REPLACE FUNCTION public.show_university(p_name TEXT, p_on BOOLEAN)
RETURNS BOOLEAN LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_route UUID := (SELECT id FROM public.routes WHERE name = p_name LIMIT 1);
BEGIN
  PERFORM public.must_run_operations();
  IF NOT EXISTS (SELECT 1 FROM public.departure_groups WHERE university = p_name) THEN
    RAISE EXCEPTION 'This university is no longer on the list.' USING ERRCODE = 'check_violation';
  END IF;
  IF NOT p_on AND v_route IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM public.departure_universities WHERE university = p_name)
    AND NOT EXISTS (SELECT 1 FROM public.pickup_points WHERE route_id = v_route)
    AND NOT EXISTS (SELECT 1 FROM public.profiles WHERE institution = p_name OR route_id = v_route OR requested_route_id = v_route
      OR departure_group_id IN (SELECT id FROM public.departure_groups WHERE university = p_name)) THEN
    BEGIN
      DELETE FROM public.routes WHERE id = v_route;
      DELETE FROM public.departure_groups WHERE university = p_name;
      UPDATE public.uni_sectors SET universities = array_remove(universities, p_name) WHERE p_name = ANY (universities);
      RETURN true;
    EXCEPTION WHEN foreign_key_violation THEN NULL; -- Something still uses it: only take it off.
    END;
  END IF;
  UPDATE public.departure_groups SET active = p_on WHERE university = p_name;
  RETURN false;
END;
$$;

-- A van and its driver. No id = a new one.
CREATE OR REPLACE FUNCTION public.save_van(p_id UUID, p_number TEXT, p_type TEXT, p_seats INT, p_driver TEXT, p_phone TEXT, p_running BOOLEAN)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_id UUID := p_id; v_number TEXT := NULLIF(btrim(p_number), '');
BEGIN
  PERFORM public.must_run_operations();
  IF v_number IS NULL OR char_length(v_number) > 20 OR COALESCE(p_seats, 0) NOT BETWEEN 1 AND 80 THEN
    RAISE EXCEPTION 'Write the van''s number and its seats.' USING ERRCODE = 'check_violation';
  ELSIF EXISTS (SELECT 1 FROM public.coasters WHERE lower(btrim(coaster_number)) = lower(v_number) AND id IS DISTINCT FROM p_id) THEN
    RAISE EXCEPTION 'Van % is already on the list.', v_number USING ERRCODE = 'check_violation';
  END IF;
  IF v_id IS NULL THEN
    INSERT INTO public.coasters (coaster_number, vehicle_type, seat_capacity) VALUES (v_number, COALESCE(NULLIF(btrim(p_type), ''), 'Van'), p_seats) RETURNING id INTO v_id;
  ELSE
    UPDATE public.coasters SET coaster_number = v_number, vehicle_type = COALESCE(NULLIF(btrim(p_type), ''), 'Van'), seat_capacity = p_seats,
      maintenance_status = CASE WHEN p_running THEN 'active' ELSE 'maintenance' END WHERE id = v_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'That van is no longer on the list.' USING ERRCODE = 'check_violation'; END IF;
  END IF;
  INSERT INTO public.van_drivers VALUES (v_id, NULLIF(btrim(p_driver), ''), NULLIF(btrim(p_phone), ''))
  ON CONFLICT (coaster_id) DO UPDATE SET name = EXCLUDED.name, phone = EXCLUDED.phone;
  RETURN v_id;
END;
$$;

-- ---------------------------------------------------------------------------
-- What a student sees: their own vans, from today on
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.my_vans()
RETURNS TABLE (ride_date DATE, ride_time_id UUID, van TEXT, van_type TEXT, driver TEXT, phone TEXT, road TEXT, late_minutes SMALLINT, note TEXT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT s.ride_date, s.ride_time_id, c.coaster_number, c.vehicle_type, d.name, d.phone, v.road, COALESCE(v.late_minutes, 0::SMALLINT), v.sent_note
  FROM public.ride_seats s
  JOIN public.coasters c ON c.id = s.sent_coaster_id
  LEFT JOIN public.van_drivers d ON d.coaster_id = c.id
  LEFT JOIN public.ride_vans v ON v.ride_date = s.ride_date AND v.ride_time_id = s.ride_time_id AND v.coaster_id = c.id
  WHERE s.student_id = auth.uid() AND s.ride_date >= public.pk_today()
    AND EXISTS (SELECT 1 FROM public.rides_on(s.ride_date) r WHERE r.student_id = s.student_id AND s.ride_time_id IN (r.arrival_id, r.departure_id))
  ORDER BY s.ride_date
$$;

DO $$ DECLARE f TEXT; BEGIN
  FOREACH f IN ARRAY ARRAY['ride_time_closes_at(uuid, date)', 'departure_on(date, uuid)', 'rides_on(date)', 'lock_ride_day(date)', 'in_plan(uuid, date)', 'serves(uuid, uuid)', 'leaves_for(uuid, uuid)', 'last_leaves(uuid)', 'picked_departure(date, boolean, uuid, uuid)',
    'set_weekly_ride(uuid, int, uuid, uuid, uuid, date)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon, authenticated', f);
  END LOOP;
  FOREACH f IN ARRAY ARRAY['office_riders(date, text)', 'office_unpicked(date)', 'set_van_note(date, uuid, uuid, text)', 'same_vans(date, uuid)', 'save_departure(uuid, uuid, time, time, jsonb)',
    'save_arrival(uuid, time, jsonb)', 'remove_arrival(uuid)', 'set_arrival_cutoff(time)', 'add_university(text, int)', 'show_university(text, boolean)', 'save_plan(uuid, text, uuid)', 'remove_plan(uuid)', 'set_plan_days(date, date, uuid)', 'choose_van(date, uuid, uuid[], uuid)', 'send_vans(date, uuid)', 'set_van_road(date, uuid, uuid, text)',
    'set_van_late(date, uuid, uuid, int)', 'cancel_departure(date, uuid, uuid)', 'save_van(uuid, text, text, int, text, text, boolean)', 'my_vans()'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated', f);
  END LOOP;
END $$;

COMMIT;
