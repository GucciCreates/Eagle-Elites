-- Longer bookings: a student books one day, a week, a month or the whole
-- semester in one go. Every booked day is still one weekly_schedules row, so
-- planning, the driver's list and the fix list work as before.
-- Also here: semester and break dates per university, vans that will be too
-- full, weekend reminders, and students who book but don't come.
-- Undo: supabase/rollback/20261222000000_longer_bookings_rollback.sql
BEGIN;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
-- One spelling for a university, whatever the capitals and spaces.
CREATE OR REPLACE FUNCTION public.university_key(p_name TEXT)
RETURNS TEXT LANGUAGE sql IMMUTABLE AS $$ SELECT lower(regexp_replace(btrim(COALESCE(p_name, '')), '\s+', ' ', 'g')) $$;

CREATE TABLE IF NOT EXISTS public.semesters (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  university TEXT NOT NULL CHECK (char_length(btrim(university)) BETWEEN 2 AND 120),
  starts_on DATE NOT NULL,
  ends_on DATE NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT semesters_dates CHECK (ends_on > starts_on AND ends_on <= starts_on + 300)
);
CREATE INDEX IF NOT EXISTS semesters_university_idx ON public.semesters (public.university_key(university), ends_on);

CREATE TABLE IF NOT EXISTS public.term_breaks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  university TEXT NOT NULL CHECK (char_length(btrim(university)) BETWEEN 2 AND 120),
  starts_on DATE NOT NULL,
  ends_on DATE NOT NULL,
  reason TEXT NOT NULL DEFAULT 'University break' CHECK (char_length(btrim(reason)) BETWEEN 2 AND 80),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT term_breaks_dates CHECK (ends_on >= starts_on AND ends_on <= starts_on + 120)
);
CREATE INDEX IF NOT EXISTS term_breaks_university_idx ON public.term_breaks (public.university_key(university), ends_on);

CREATE TABLE IF NOT EXISTS public.ride_bookings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('week', 'month', 'semester')),
  starts_on DATE NOT NULL,
  ends_on DATE NOT NULL CHECK (ends_on >= starts_on),
  -- {"1": {"pickup_point_id", "morning_run_id", "evening_run_id", "morning", "evening"}, ...} 1 = Monday
  days JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ride_bookings_student_idx ON public.ride_bookings (student_id, ends_on);

-- by_hand: the student chose this one day, so a longer booking keeps it.
ALTER TABLE public.weekly_schedules
  ADD COLUMN IF NOT EXISTS booking_id UUID REFERENCES public.ride_bookings(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS by_hand BOOLEAN NOT NULL DEFAULT false;
CREATE INDEX IF NOT EXISTS weekly_schedules_booking_idx ON public.weekly_schedules (booking_id) WHERE booking_id IS NOT NULL;

-- Each weekend message goes out once per student and week.
CREATE TABLE IF NOT EXISTS public.ride_reminders (
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  week_start DATE NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('next_week', 'not_booked')),
  sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (student_id, week_start, kind)
);

-- "Still riding?": the student's answer, and when the office cleared the flag.
CREATE TABLE IF NOT EXISTS public.ride_checks (
  student_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  asked_on DATE,
  answer TEXT CHECK (answer IN ('yes', 'no')),
  answered_on DATE,
  cleared_on DATE,
  cleared_by UUID
);

DO $$ DECLARE t TEXT; BEGIN
  FOREACH t IN ARRAY ARRAY['semesters', 'term_breaks', 'ride_bookings', 'ride_reminders', 'ride_checks'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM anon, authenticated', t);
    EXECUTE format('GRANT SELECT ON public.%I TO authenticated', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
    EXECUTE format('DROP POLICY IF EXISTS "Staff read %s" ON public.%I', t, t);
    EXECUTE format('CREATE POLICY "Staff read %s" ON public.%I FOR SELECT TO authenticated USING (public.is_privileged())', t, t);
  END LOOP;
  FOREACH t IN ARRAY ARRAY['semesters', 'term_breaks'] LOOP
    EXECUTE format('GRANT INSERT, UPDATE, DELETE ON public.%I TO authenticated', t);
    EXECUTE format('DROP POLICY IF EXISTS "Everyone reads %s" ON public.%I', t, t);
    EXECUTE format('CREATE POLICY "Everyone reads %s" ON public.%I FOR SELECT TO authenticated USING (true)', t, t);
    EXECUTE format('DROP POLICY IF EXISTS "Operations manage %s" ON public.%I', t, t);
    EXECUTE format('CREATE POLICY "Operations manage %s" ON public.%I FOR ALL TO authenticated USING (public.is_privileged() AND public.admin_may(''operations'')) WITH CHECK (public.is_privileged() AND public.admin_may(''operations''))', t, t);
  END LOOP;
END $$;
DROP POLICY IF EXISTS "Students read own bookings" ON public.ride_bookings;
CREATE POLICY "Students read own bookings" ON public.ride_bookings FOR SELECT TO authenticated USING (student_id = auth.uid());

-- ---------------------------------------------------------------------------
-- Days without a ride: a university break counts like a paused seat, for its
-- students. Faculty and staff still work in a break, so they keep their rides.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.break_for(p_student UUID, p_date DATE)
RETURNS TEXT LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT b.reason FROM public.profiles p
  JOIN public.term_breaks b ON public.university_key(b.university) = public.university_key(p.institution)
  WHERE p.id = p_student AND COALESCE(p.user_type, 'student') <> 'faculty' AND p_date BETWEEN b.starts_on AND b.ends_on
  ORDER BY b.starts_on LIMIT 1
$$;

CREATE OR REPLACE FUNCTION public.is_day_off(p_student UUID, p_date DATE)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.ride_skips WHERE student_id = p_student AND skip_date = p_date)
    OR EXISTS (SELECT 1 FROM public.seat_pauses WHERE student_id = p_student AND p_date BETWEEN start_date AND end_date)
    OR public.break_for(p_student, p_date) IS NOT NULL
$$;

-- Why there is no ride on a booked day, in words for the student.
CREATE OR REPLACE FUNCTION public.day_off_reason(p_student UUID, p_date DATE)
RETURNS TEXT LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(
    (SELECT COALESCE(NULLIF(btrim(reason), ''), 'No service') FROM public.holidays WHERE date = p_date LIMIT 1),
    public.break_for(p_student, p_date),
    (SELECT 'Rides paused' FROM public.seat_pauses WHERE student_id = p_student AND p_date BETWEEN start_date AND end_date LIMIT 1),
    (SELECT 'Not riding' FROM public.ride_skips WHERE student_id = p_student AND skip_date = p_date LIMIT 1))
$$;

-- Everyone whose university is on a break that day, for the planning screens.
CREATE OR REPLACE FUNCTION public.students_on_break(p_date DATE)
RETURNS UUID[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(array_agg(DISTINCT p.id), '{}') FROM public.term_breaks b
  JOIN public.profiles p ON public.university_key(p.institution) = public.university_key(b.university)
  WHERE p_date BETWEEN b.starts_on AND b.ends_on AND p.status = 'active' AND COALESCE(p.user_type, 'student') <> 'faculty'
$$;

-- A day that already has vans: put this student on, move them, or take them off.
CREATE OR REPLACE FUNCTION public.settle_ride_day(p_student UUID, p_date DATE)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_leg TEXT;
BEGIN
  IF p_date < public.pk_today() THEN RETURN; END IF;
  FOREACH v_leg IN ARRAY ARRAY['morning', 'evening'] LOOP
    IF EXISTS (SELECT 1 FROM public.run_riders WHERE student_id = p_student AND run_date = p_date AND leg = v_leg)
       OR EXISTS (SELECT 1 FROM public.run_trips WHERE run_date = p_date AND leg = v_leg) THEN
      PERFORM public.place_rider(p_student, p_date, v_leg);
    END IF;
  END LOOP;
END;
$$;

-- Takes one booked day away.
CREATE OR REPLACE FUNCTION public.drop_ride_day(p_student UUID, p_date DATE)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  DELETE FROM public.weekly_schedules w WHERE w.student_id = p_student AND public.schedule_row_date(w.week_start, w.day_of_week) = p_date;
  PERFORM public.settle_ride_day(p_student, p_date);
  DELETE FROM public.daily_assignments d WHERE d.student_id = p_student AND d.assignment_date = p_date AND d.attendance_status IS NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.term_breaks_settle()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE x RECORD;
BEGIN
  -- Off now: free their seats.
  IF TG_OP <> 'DELETE' AND NEW.ends_on > public.pk_today() THEN
    FOR x IN SELECT id FROM public.profiles WHERE status = 'active' AND COALESCE(user_type, 'student') <> 'faculty'
      AND public.university_key(institution) = public.university_key(NEW.university)
    LOOP
      PERFORM public.skip_run_rides(x.id, GREATEST(NEW.starts_on, public.pk_today() + 1), NEW.ends_on);
      DELETE FROM public.daily_assignments WHERE student_id = x.id AND attendance_status IS NULL
        AND assignment_date BETWEEN GREATEST(NEW.starts_on, public.pk_today() + 1) AND NEW.ends_on;
    END LOOP;
  END IF;
  -- No longer off: back on the list.
  IF TG_OP <> 'INSERT' THEN
    FOR x IN SELECT r.student_id, r.run_date, r.leg FROM public.run_riders r JOIN public.profiles p ON p.id = r.student_id
      WHERE r.status = 'skipped' AND r.run_date BETWEEN GREATEST(OLD.starts_on, public.pk_today() + 1) AND OLD.ends_on
        AND public.university_key(p.institution) = public.university_key(OLD.university)
        AND NOT public.is_day_off(r.student_id, r.run_date)
    LOOP
      PERFORM public.place_rider(x.student_id, x.run_date, x.leg);
    END LOOP;
  END IF;
  RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS term_breaks_settle ON public.term_breaks;
CREATE TRIGGER term_breaks_settle AFTER INSERT OR UPDATE OR DELETE ON public.term_breaks
  FOR EACH ROW EXECUTE FUNCTION public.term_breaks_settle();

-- As in 20261204000000, but days can be skipped as far ahead as they are booked.
CREATE OR REPLACE FUNCTION public.ride_skips_guard()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_now TIMESTAMP := NOW() AT TIME ZONE 'Asia/Karachi';
  v_cutoff TIME := COALESCE(NULLIF(public.operations_setting('skip_cutoff'), '')::TIME, TIME '21:00');
  v_date DATE := CASE WHEN TG_OP = 'DELETE' THEN OLD.skip_date ELSE NEW.skip_date END;
BEGIN
  IF public.is_privileged() THEN RETURN COALESCE(NEW, OLD); END IF;
  IF TG_OP = 'INSERT' AND current_setting('ee.late_cancel', true) = 'on' THEN RETURN NEW; END IF;
  IF v_date <= v_now::DATE OR v_date > v_now::DATE + 300 THEN
    RAISE EXCEPTION 'You can only change days from tomorrow on.' USING ERRCODE = 'check_violation';
  END IF;
  IF v_date = v_now::DATE + 1 AND v_now::TIME >= v_cutoff THEN
    RAISE EXCEPTION 'Changes for tomorrow closed at %.', to_char(v_cutoff, 'FMHH12:MI AM') USING ERRCODE = 'check_violation';
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;

-- ---------------------------------------------------------------------------
-- Booking
-- ---------------------------------------------------------------------------
-- A student saving one day themselves: remember it was their own choice.
-- "z_" so the cutoff and time checks answer first.
CREATE OR REPLACE FUNCTION public.weekly_schedules_by_hand()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_start DATE;
BEGIN
  IF current_setting('ee.run_admin', true) = 'on' OR public.is_privileged() THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
    SELECT fee_start_date INTO v_start FROM public.profiles WHERE id = NEW.student_id;
    IF public.schedule_row_date(NEW.week_start, NEW.day_of_week) < v_start THEN
      RAISE EXCEPTION 'Your first riding day is %.', to_char(v_start, 'FMDD FMMonth') USING ERRCODE = 'check_violation';
    END IF;
    NEW.booking_id := NULL;
    NEW.by_hand := true;
  ELSE
    NEW.booking_id := OLD.booking_id;
    NEW.by_hand := OLD.by_hand OR NEW.morning_departure IS DISTINCT FROM OLD.morning_departure OR NEW.evening_departure IS DISTINCT FROM OLD.evening_departure
      OR NEW.morning_run_id IS DISTINCT FROM OLD.morning_run_id OR NEW.evening_run_id IS DISTINCT FROM OLD.evening_run_id
      OR NEW.pickup_point_id IS DISTINCT FROM OLD.pickup_point_id;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS weekly_schedules_z_by_hand ON public.weekly_schedules;
CREATE TRIGGER weekly_schedules_z_by_hand BEFORE INSERT OR UPDATE ON public.weekly_schedules
  FOR EACH ROW EXECUTE FUNCTION public.weekly_schedules_by_hand();

-- Checks one weekday's times for a student, and fills in the times of their runs.
CREATE OR REPLACE FUNCTION public.check_ride_day(p_student UUID, p_dow INT, p_day JSONB)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  p RECORD;
  v_names TEXT[] := ARRAY['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  v_date DATE;
  v_point UUID := NULLIF(p_day ->> 'pickup_point_id', '')::UUID;
  v_runs UUID[] := ARRAY[NULLIF(p_day ->> 'morning_run_id', '')::UUID, NULLIF(p_day ->> 'evening_run_id', '')::UUID];
  v_morning TIME := NULLIF(p_day ->> 'morning', '')::TIME;
  v_evening TIME := NULLIF(p_day ->> 'evening', '')::TIME;
BEGIN
  IF p_dow NOT BETWEEN 1 AND 7 THEN RAISE EXCEPTION 'Choose a day of the week.' USING ERRCODE = 'check_violation'; END IF;
  SELECT pickup_point_id, route_id, departure_group_id INTO p FROM public.profiles WHERE id = p_student;
  IF v_point IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.pickup_points WHERE id = v_point) THEN
    RAISE EXCEPTION 'That stop is no longer on the list. Please choose another.' USING ERRCODE = 'check_violation';
  END IF;
  v_date := public.pk_today() + 7 - EXTRACT(ISODOW FROM public.pk_today())::INT + p_dow;
  IF v_runs[1] IS NOT NULL THEN
    v_morning := public.check_run_choice(v_runs[1], 'morning', COALESCE(v_point, p.pickup_point_id), p.route_id, v_date);
  ELSIF v_morning IS NOT NULL AND NOT public.is_allowed_time_on(p.departure_group_id, 'arrival', v_morning, p_dow) THEN
    RAISE EXCEPTION 'The pickup time for % is not on the list any more. Please choose another.', v_names[p_dow] USING ERRCODE = 'check_violation';
  END IF;
  IF v_runs[2] IS NOT NULL THEN
    v_evening := public.check_run_choice(v_runs[2], 'evening', COALESCE(v_point, p.pickup_point_id), p.route_id, v_date);
  ELSIF v_evening IS NOT NULL AND NOT public.is_allowed_time_on(p.departure_group_id, 'departure', v_evening, p_dow) THEN
    RAISE EXCEPTION 'The return time for % is not on the list any more. Please choose another.', v_names[p_dow] USING ERRCODE = 'check_violation';
  END IF;
  IF v_morning IS NULL OR v_evening IS NULL THEN
    RAISE EXCEPTION 'Choose a pickup and a return time for %.', v_names[p_dow] USING ERRCODE = 'check_violation';
  END IF;
  RETURN jsonb_build_object('pickup_point_id', v_point, 'morning_run_id', v_runs[1], 'evening_run_id', v_runs[2], 'morning', v_morning, 'evening', v_evening);
END;
$$;

-- Writes one day from a checked weekday. The caller holds the run_admin switch.
CREATE OR REPLACE FUNCTION public.write_ride_day(p_student UUID, p_date DATE, p_day JSONB, p_booking UUID, p_by_hand BOOLEAN)
RETURNS VOID LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  INSERT INTO public.weekly_schedules AS w
    (student_id, week_start, day_of_week, pickup_point_id, morning_departure, evening_departure, morning_run_id, evening_run_id, booking_id, by_hand, change_count)
  VALUES (p_student, p_date - (EXTRACT(ISODOW FROM p_date)::INT - 1), to_char(p_date, 'FMDay'), (p_day ->> 'pickup_point_id')::UUID,
    (p_day ->> 'morning')::TIME, (p_day ->> 'evening')::TIME, (p_day ->> 'morning_run_id')::UUID, (p_day ->> 'evening_run_id')::UUID, p_booking, p_by_hand, 0)
  ON CONFLICT (student_id, week_start, day_of_week) DO UPDATE SET
    pickup_point_id = EXCLUDED.pickup_point_id, morning_departure = EXCLUDED.morning_departure, evening_departure = EXCLUDED.evening_departure,
    morning_run_id = EXCLUDED.morning_run_id, evening_run_id = EXCLUDED.evening_run_id, booking_id = EXCLUDED.booking_id, by_hand = EXCLUDED.by_hand,
    change_count = COALESCE(w.change_count, 0) + 1, last_changed_at = NOW()
$$;

CREATE OR REPLACE FUNCTION public.same_ride_day(w public.weekly_schedules, p_day JSONB)
RETURNS BOOLEAN LANGUAGE sql STABLE AS $$
  SELECT w.pickup_point_id IS NOT DISTINCT FROM (p_day ->> 'pickup_point_id')::UUID
    AND w.morning_run_id IS NOT DISTINCT FROM (p_day ->> 'morning_run_id')::UUID AND w.evening_run_id IS NOT DISTINCT FROM (p_day ->> 'evening_run_id')::UUID
    AND w.morning_departure = (p_day ->> 'morning')::TIME AND w.evening_departure = (p_day ->> 'evening')::TIME
$$;

-- Older bookings make room for p_from..p_to.
CREATE OR REPLACE FUNCTION public.trim_bookings(p_student UUID, p_from DATE, p_to DATE, p_keep UUID DEFAULT NULL)
RETURNS VOID LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  DELETE FROM public.ride_bookings WHERE student_id = p_student AND id IS DISTINCT FROM p_keep AND starts_on >= p_from AND ends_on <= p_to;
  UPDATE public.ride_bookings SET ends_on = p_from - 1
  WHERE student_id = p_student AND id IS DISTINCT FROM p_keep AND starts_on < p_from AND ends_on BETWEEN p_from AND p_to;
  UPDATE public.ride_bookings SET starts_on = p_to + 1
  WHERE student_id = p_student AND id IS DISTINCT FROM p_keep AND starts_on BETWEEN p_from AND p_to AND ends_on > p_to;
$$;

-- Books for the signed-in student.
--   p_kind  'day' (p_from), 'week' (the week p_from is in), 'month' (one month
--           from p_from), 'semester' (until the date the office set)
--   p_days  {"1": {...}, "5": {...}} as in ride_bookings.days
--   p_preview  true: change nothing, only say what would happen
--   p_replace_changed  true: also replace days the student changed one by one
CREATE OR REPLACE FUNCTION public.book_rides(p_kind TEXT, p_from DATE, p_days JSONB, p_preview BOOLEAN DEFAULT false, p_replace_changed BOOLEAN DEFAULT false)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  me public.profiles%ROWTYPE;
  v_now TIMESTAMP := NOW() AT TIME ZONE 'Asia/Karachi';
  v_from DATE := GREATEST(p_from, public.pk_today());
  v_to DATE;
  v_term public.semesters%ROWTYPE;
  v_clean JSONB := '{}';
  v_key TEXT;
  v_date DATE;
  v_day JSONB;
  v_old public.weekly_schedules%ROWTYPE;
  v_same BOOLEAN;
  v_reason TEXT;
  v_booking UUID;
  v_days INT := 0;
  v_first DATE;
  v_last DATE;
  v_off JSONB := '[]';
  v_changed DATE[] := '{}';
  v_removed DATE[] := '{}';
  v_kept DATE[] := '{}';
  v_closed DATE[] := '{}';
BEGIN
  SELECT * INTO me FROM public.profiles WHERE id = auth.uid() AND role = 'student' FOR UPDATE;
  IF me.id IS NULL THEN RAISE EXCEPTION 'Please sign in again.' USING ERRCODE = 'insufficient_privilege'; END IF;
  IF me.status IS DISTINCT FROM 'active' OR me.route_id IS NULL THEN
    RAISE EXCEPTION 'You can book once the office has approved you.' USING ERRCODE = 'check_violation';
  END IF;
  IF p_from IS NULL OR p_kind IS NULL OR p_kind NOT IN ('day', 'week', 'month', 'semester') THEN
    RAISE EXCEPTION 'Choose a day, a week, a month or the semester.' USING ERRCODE = 'check_violation';
  END IF;
  IF p_from > public.pk_today() + 200 THEN RAISE EXCEPTION 'Please choose a closer start date.' USING ERRCODE = 'check_violation'; END IF;
  IF me.fee_start_date > v_from THEN
    IF p_kind = 'day' THEN
      RAISE EXCEPTION 'Your first riding day is %.', to_char(me.fee_start_date, 'FMDD FMMonth') USING ERRCODE = 'check_violation';
    END IF;
    IF p_kind <> 'week' THEN v_from := me.fee_start_date; END IF;
  END IF;

  IF p_kind = 'day' THEN v_to := v_from;
  ELSIF p_kind = 'week' THEN
    v_to := p_from - EXTRACT(ISODOW FROM p_from)::INT + 7;
    v_from := GREATEST(p_from - EXTRACT(ISODOW FROM p_from)::INT + 1, public.pk_today(), me.fee_start_date);
  ELSIF p_kind = 'month' THEN v_to := (v_from + INTERVAL '1 month')::DATE - 1;
  ELSE
    SELECT * INTO v_term FROM public.semesters
    WHERE public.university_key(university) = public.university_key(me.institution) AND ends_on >= v_from ORDER BY starts_on LIMIT 1;
    IF v_term.id IS NULL THEN
      RAISE EXCEPTION 'The office has not set your semester dates yet. Book a month for now.' USING ERRCODE = 'check_violation';
    END IF;
    v_from := GREATEST(v_from, v_term.starts_on);
    v_to := v_term.ends_on;
  END IF;

  FOR v_key, v_day IN SELECT key, value FROM jsonb_each(COALESCE(p_days, '{}')) LOOP
    IF v_key !~ '^[1-7]$' THEN RAISE EXCEPTION 'Choose a day of the week.' USING ERRCODE = 'check_violation'; END IF;
    v_clean := v_clean || jsonb_build_object(v_key, public.check_ride_day(me.id, v_key::INT, v_day));
  END LOOP;
  IF v_clean = '{}' THEN RAISE EXCEPTION 'Choose at least one day.' USING ERRCODE = 'check_violation'; END IF;

  IF NOT p_preview THEN
    PERFORM public.run_switch('run_admin', true);
    IF p_kind <> 'day' AND v_from <= v_to THEN
      INSERT INTO public.ride_bookings (student_id, kind, starts_on, ends_on, days) VALUES (me.id, p_kind, v_from, v_to, v_clean) RETURNING id INTO v_booking;
      PERFORM public.trim_bookings(me.id, v_from, v_to, v_booking);
    END IF;
  END IF;

  FOR v_date IN SELECT d::DATE FROM generate_series(v_from, v_to, INTERVAL '1 day') d LOOP
    v_day := v_clean -> EXTRACT(ISODOW FROM v_date)::INT::TEXT;
    SELECT * INTO v_old FROM public.weekly_schedules
    WHERE student_id = me.id AND week_start = v_date - (EXTRACT(ISODOW FROM v_date)::INT - 1) AND day_of_week = to_char(v_date, 'FMDay');
    IF v_day IS NULL AND v_old.student_id IS NULL THEN CONTINUE; END IF;
    IF v_now >= public.schedule_time_closes_at(v_date, 'arrival', NULL) THEN
      IF p_kind = 'day' THEN
        RAISE EXCEPTION 'Pickup for this day closed at % the day before.', to_char(public.schedule_time_closes_at(v_date, 'arrival', NULL), 'FMHH12:MI AM') USING ERRCODE = 'check_violation';
      END IF;
      v_closed := v_closed || v_date;
      CONTINUE;
    END IF;
    v_same := v_old.student_id IS NOT NULL AND v_day IS NOT NULL AND public.same_ride_day(v_old, v_day);
    v_reason := public.day_off_reason(me.id, v_date);
    IF v_old.by_hand AND NOT v_same AND NOT p_replace_changed AND p_kind <> 'day' THEN
      v_kept := v_kept || v_date;
      IF v_reason IS NULL THEN v_days := v_days + 1; END IF;
      CONTINUE;
    END IF;
    IF v_day IS NULL THEN
      IF v_reason IS NULL THEN v_removed := v_removed || v_date; END IF;
      IF NOT p_preview THEN PERFORM public.drop_ride_day(me.id, v_date); END IF;
      CONTINUE;
    END IF;
    IF v_reason IS NULL THEN
      v_days := v_days + 1;
      v_first := COALESCE(v_first, v_date);
      v_last := v_date;
      IF v_old.student_id IS NOT NULL AND NOT v_same THEN v_changed := v_changed || v_date; END IF;
    ELSE
      v_off := v_off || jsonb_build_object('date', v_date, 'reason', v_reason);
    END IF;
    IF NOT p_preview THEN
      IF v_same THEN
        UPDATE public.weekly_schedules SET booking_id = COALESCE(v_booking, booking_id), by_hand = (p_kind = 'day' OR (v_booking IS NULL AND by_hand)) WHERE id = v_old.id;
      ELSE
        PERFORM public.write_ride_day(me.id, v_date, v_day, v_booking, p_kind = 'day');
        PERFORM public.settle_ride_day(me.id, v_date);
      END IF;
    END IF;
  END LOOP;
  IF v_days = 0 AND v_off = '[]' THEN
    RAISE EXCEPTION 'There are no days left to book in that time.' USING ERRCODE = 'check_violation';
  END IF;
  IF NOT p_preview THEN PERFORM public.run_switch('run_admin', false); END IF;
  RETURN jsonb_build_object('from', v_from, 'to', v_to, 'days', v_days, 'first', v_first, 'last', v_last, 'off', v_off,
    'changed', to_jsonb(v_changed), 'removed', to_jsonb(v_removed), 'kept', to_jsonb(v_kept), 'closed', to_jsonb(v_closed));
END;
$$;

-- "From now on": the same weekday, on every booked week from p_from. Days the
-- student changed one by one stay as they are, except p_from itself.
CREATE OR REPLACE FUNCTION public.change_rides(p_from DATE, p_day JSONB)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_now TIMESTAMP := NOW() AT TIME ZONE 'Asia/Karachi';
  v_dow INT := EXTRACT(ISODOW FROM p_from)::INT;
  v_day JSONB;
  x public.weekly_schedules%ROWTYPE;
  v_date DATE;
  v_days INT := 0;
  v_kept INT := 0;
  v_last DATE;
BEGIN
  PERFORM 1 FROM public.profiles WHERE id = auth.uid() AND role = 'student' AND status = 'active' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Please sign in again.' USING ERRCODE = 'insufficient_privilege'; END IF;
  v_day := public.check_ride_day(auth.uid(), v_dow, p_day);
  PERFORM public.run_switch('run_admin', true);
  FOR x IN SELECT * FROM public.weekly_schedules
    WHERE student_id = auth.uid() AND day_of_week = to_char(p_from, 'FMDay') AND week_start >= p_from - (v_dow - 1) ORDER BY week_start
  LOOP
    v_date := public.schedule_row_date(x.week_start, x.day_of_week);
    CONTINUE WHEN v_date < public.pk_today() OR v_now >= public.schedule_time_closes_at(v_date, 'arrival', NULL);
    IF x.by_hand AND v_date <> p_from THEN
      v_kept := v_kept + 1;
      CONTINUE;
    END IF;
    v_days := v_days + 1;
    v_last := v_date;
    IF NOT public.same_ride_day(x, v_day) OR x.by_hand THEN
      PERFORM public.write_ride_day(x.student_id, v_date, v_day, x.booking_id, false);
      PERFORM public.settle_ride_day(x.student_id, v_date);
    END IF;
  END LOOP;
  UPDATE public.ride_bookings SET days = jsonb_set(days, ARRAY[v_dow::TEXT], v_day)
  WHERE student_id = auth.uid() AND ends_on >= p_from AND days ? v_dow::TEXT;
  PERFORM public.run_switch('run_admin', false);
  IF v_days = 0 THEN RAISE EXCEPTION 'That day is closed for changes.' USING ERRCODE = 'check_violation'; END IF;
  RETURN jsonb_build_object('days', v_days, 'kept', v_kept, 'last', v_last);
END;
$$;

-- Stops booked rides from a date on: all of them, or one weekday. A student
-- for themselves; operations staff for anyone.
CREATE OR REPLACE FUNCTION public.cancel_rides(p_from DATE, p_weekday INT DEFAULT NULL, p_student UUID DEFAULT NULL)
RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_student UUID := COALESCE(p_student, auth.uid());
  v_now TIMESTAMP := NOW() AT TIME ZONE 'Asia/Karachi';
  v_from DATE := GREATEST(p_from, public.pk_today());
  v_date DATE;
  v_days INT := 0;
BEGIN
  IF v_student IS DISTINCT FROM auth.uid() AND NOT (public.is_privileged() AND public.admin_may('operations')) THEN
    RAISE EXCEPTION 'Only operations staff can stop someone''s rides.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  PERFORM 1 FROM public.profiles WHERE id = v_student FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Please sign in again.' USING ERRCODE = 'insufficient_privilege'; END IF;
  WHILE v_now >= public.schedule_time_closes_at(v_from, 'arrival', NULL) LOOP v_from := v_from + 1; END LOOP;
  PERFORM public.run_switch('run_admin', true);
  FOR v_date IN SELECT d FROM (SELECT public.schedule_row_date(week_start, day_of_week) AS d FROM public.weekly_schedules WHERE student_id = v_student) q
    WHERE d >= v_from AND (p_weekday IS NULL OR EXTRACT(ISODOW FROM d) = p_weekday)
  LOOP
    PERFORM public.drop_ride_day(v_student, v_date);
    v_days := v_days + 1;
  END LOOP;
  IF p_weekday IS NULL THEN
    PERFORM public.trim_bookings(v_student, v_from, 'infinity'::DATE);
  ELSE
    UPDATE public.ride_bookings SET days = days - p_weekday::TEXT WHERE student_id = v_student AND ends_on >= v_from;
  END IF;
  PERFORM public.run_switch('run_admin', false);
  RETURN v_days;
END;
$$;

-- The office moves one student off a run that stopped. Their other weeks with
-- the same trouble move with them, or a semester would need fixing every week.
CREATE OR REPLACE FUNCTION public.repeat_run_fix(p_student UUID, p_date DATE, p_morning UUID, p_evening UUID)
RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  w RECORD;
  v_dow INT := EXTRACT(ISODOW FROM p_date)::INT;
  v_time TIME;
  v_moved INT := 0;
  v_hit BOOLEAN;
BEGIN
  IF NOT public.is_privileged() OR NOT public.admin_may('operations') THEN
    RAISE EXCEPTION 'Only operations staff can move riders.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  PERFORM public.run_switch('run_admin', true);
  FOR w IN SELECT s.*, COALESCE(s.pickup_point_id, p.pickup_point_id) AS point, p.route_id, public.schedule_row_date(s.week_start, s.day_of_week) AS day
    FROM public.weekly_schedules s JOIN public.profiles p ON p.id = s.student_id
    WHERE s.student_id = p_student AND s.day_of_week = to_char(p_date, 'FMDay') AND public.schedule_row_date(s.week_start, s.day_of_week) > p_date
  LOOP
    v_hit := false;
    v_time := public.run_time_for(p_morning, w.point, w.route_id);
    IF v_time IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.runs r WHERE r.id = w.morning_run_id AND r.active
         AND (r.weekdays IS NULL OR v_dow::SMALLINT = ANY (r.weekdays)) AND public.run_time_for(r.id, w.point, w.route_id) IS NOT NULL) THEN
      UPDATE public.weekly_schedules SET morning_run_id = p_morning, morning_departure = v_time WHERE id = w.id;
      v_hit := true;
    END IF;
    v_time := public.run_time_for(p_evening, w.point, w.route_id);
    IF v_time IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.runs r WHERE r.id = w.evening_run_id AND r.active
         AND (r.weekdays IS NULL OR v_dow::SMALLINT = ANY (r.weekdays)) AND public.run_time_for(r.id, w.point, w.route_id) IS NOT NULL) THEN
      UPDATE public.weekly_schedules SET evening_run_id = p_evening, evening_departure = v_time WHERE id = w.id;
      v_hit := true;
    END IF;
    IF v_hit THEN
      v_moved := v_moved + 1;
      PERFORM public.settle_ride_day(p_student, w.day);
    END IF;
  END LOOP;
  UPDATE public.ride_bookings b SET days = jsonb_set(b.days, ARRAY[v_dow::TEXT], COALESCE((
      SELECT jsonb_build_object('pickup_point_id', s.pickup_point_id, 'morning_run_id', s.morning_run_id, 'evening_run_id', s.evening_run_id, 'morning', s.morning_departure, 'evening', s.evening_departure)
      FROM public.weekly_schedules s WHERE s.booking_id = b.id AND s.day_of_week = to_char(p_date, 'FMDay') AND NOT s.by_hand ORDER BY s.week_start DESC LIMIT 1), b.days -> v_dow::TEXT))
  WHERE b.student_id = p_student AND b.ends_on >= p_date AND b.days ? v_dow::TEXT;
  PERFORM public.run_switch('run_admin', false);
  RETURN v_moved;
END;
$$;

-- ---------------------------------------------------------------------------
-- Semester dates: two semesters of one university never overlap, and moving
-- the last day moves the bookings that ran until it.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.semesters_check()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  NEW.university := regexp_replace(btrim(NEW.university), '\s+', ' ', 'g');
  IF EXISTS (SELECT 1 FROM public.semesters s WHERE s.id <> NEW.id AND public.university_key(s.university) = public.university_key(NEW.university)
             AND s.starts_on <= NEW.ends_on AND s.ends_on >= NEW.starts_on) THEN
    RAISE EXCEPTION 'These dates overlap another semester of %.', NEW.university USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS semesters_check ON public.semesters;
CREATE TRIGGER semesters_check BEFORE INSERT OR UPDATE ON public.semesters
  FOR EACH ROW EXECUTE FUNCTION public.semesters_check();

CREATE OR REPLACE FUNCTION public.semesters_move_end()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  b RECORD;
  v_date DATE;
  v_day JSONB;
  v_from DATE := public.pk_today() + 2;
BEGIN
  -- A semester that is over stays over: its bookings have ended.
  IF OLD.ends_on < public.pk_today() OR NEW.starts_on > OLD.ends_on THEN RETURN NULL; END IF;
  PERFORM public.run_switch('run_admin', true);
  FOR b IN SELECT r.* FROM public.ride_bookings r JOIN public.profiles p ON p.id = r.student_id
    WHERE r.kind = 'semester' AND r.ends_on = OLD.ends_on AND p.status = 'active'
      AND public.university_key(p.institution) = public.university_key(OLD.university)
  LOOP
    -- One student's trouble must not stop the office saving the date.
    BEGIN
      IF NEW.ends_on < OLD.ends_on THEN
        FOR v_date IN SELECT public.schedule_row_date(w.week_start, w.day_of_week) FROM public.weekly_schedules w
          WHERE w.booking_id = b.id AND NOT w.by_hand AND public.schedule_row_date(w.week_start, w.day_of_week) >= GREATEST(NEW.ends_on + 1, v_from)
        LOOP
          PERFORM public.drop_ride_day(b.student_id, v_date);
        END LOOP;
        UPDATE public.ride_bookings SET ends_on = GREATEST(NEW.ends_on, starts_on) WHERE id = b.id;
      ELSE
        FOR v_date IN SELECT d::DATE FROM generate_series(GREATEST(OLD.ends_on + 1, v_from), NEW.ends_on, INTERVAL '1 day') d LOOP
          v_day := b.days -> EXTRACT(ISODOW FROM v_date)::INT::TEXT;
          CONTINUE WHEN v_day IS NULL OR EXISTS (SELECT 1 FROM public.weekly_schedules w WHERE w.student_id = b.student_id
            AND w.week_start = v_date - (EXTRACT(ISODOW FROM v_date)::INT - 1) AND w.day_of_week = to_char(v_date, 'FMDay'));
          PERFORM public.write_ride_day(b.student_id, v_date, v_day, b.id, false);
          PERFORM public.settle_ride_day(b.student_id, v_date);
        END LOOP;
        UPDATE public.ride_bookings SET ends_on = NEW.ends_on WHERE id = b.id;
      END IF;
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'semester dates: booking % not moved: %', b.id, SQLERRM;
    END;
  END LOOP;
  PERFORM public.run_switch('run_admin', false);
  RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS semesters_move_end ON public.semesters;
CREATE TRIGGER semesters_move_end AFTER UPDATE OF ends_on ON public.semesters
  FOR EACH ROW WHEN (NEW.ends_on IS DISTINCT FROM OLD.ends_on) EXECUTE FUNCTION public.semesters_move_end();

-- ---------------------------------------------------------------------------
-- For the office: vans that will be too full. Seats are that day's vans, else
-- the vans this run had last time, else the biggest van.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.full_runs(p_from DATE, p_to DATE)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_privileged() THEN RAISE EXCEPTION 'Only staff can see this.' USING ERRCODE = 'insufficient_privilege'; END IF;
  RETURN (
    WITH picks AS (
      SELECT public.schedule_row_date(w.week_start, w.day_of_week) AS day, l.run_id, w.student_id
      FROM public.weekly_schedules w
      JOIN public.profiles p ON p.id = w.student_id AND p.status = 'active'
      CROSS JOIN LATERAL (VALUES (w.morning_run_id), (w.evening_run_id)) AS l(run_id)
      WHERE w.week_start BETWEEN p_from - 6 AND p_to AND l.run_id IS NOT NULL
    ), busy AS (
      SELECT k.day, k.run_id, COALESCE(
        (SELECT SUM(COALESCE(c.seat_capacity, 28)) FROM public.run_trips t JOIN public.coasters c ON c.id = t.coaster_id WHERE t.run_id = k.run_id AND t.run_date = k.day),
        (SELECT SUM(COALESCE(c.seat_capacity, 28)) FROM public.run_trips t JOIN public.coasters c ON c.id = t.coaster_id
          WHERE t.run_id = k.run_id AND t.run_date = (SELECT MAX(run_date) FROM public.run_trips WHERE run_id = k.run_id AND run_date < k.day)),
        (SELECT MAX(COALESCE(seat_capacity, 28)) FROM public.coasters), 28)::INT AS seats
      FROM picks k WHERE k.day BETWEEN p_from AND p_to AND NOT EXISTS (SELECT 1 FROM public.holidays h WHERE h.date = k.day)
      GROUP BY k.day, k.run_id
    ), over AS (
      SELECT b.day, b.run_id, b.seats, COUNT(*)::INT AS booked FROM busy b
      JOIN picks k ON k.day = b.day AND k.run_id = b.run_id AND NOT public.is_day_off(k.student_id, k.day)
      WHERE (SELECT COUNT(*) FROM picks q WHERE q.day = b.day AND q.run_id = b.run_id) > b.seats
      GROUP BY b.day, b.run_id, b.seats
    )
    SELECT COALESCE(jsonb_agg(jsonb_build_object('date', o.day, 'run_id', r.id, 'name', r.name, 'leg', r.leg, 'booked', o.booked, 'seats', o.seats,
      'time', (SELECT MIN(s.stop_time) FROM public.run_stops s WHERE s.run_id = r.id AND s.kind = CASE r.leg WHEN 'morning' THEN 'stop' ELSE 'campus' END)
    ) ORDER BY o.day, r.name), '[]')
    FROM over o JOIN public.runs r ON r.id = o.run_id WHERE o.booked > o.seats);
END;
$$;

-- ---------------------------------------------------------------------------
-- Next week at a glance, for the weekend reminders and the office's list.
--   state 'booked'  they have picked days that week
--         'empty'   nothing booked, though their university is open
--         'away'    paused, on a break or holiday all week, or the semester is over
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.week_outlook(p_week DATE)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_week DATE := p_week - (EXTRACT(ISODOW FROM p_week)::INT - 1);
BEGIN
  IF NOT public.is_privileged() THEN RAISE EXCEPTION 'Only staff can see this.' USING ERRCODE = 'insufficient_privilege'; END IF;
  RETURN (
    WITH s AS (
      SELECT p.id, p.full_name, p.phone, p.institution, p.fee_start_date, COALESCE(p.user_type, 'student') AS user_type
      FROM public.profiles p WHERE p.role = 'student' AND p.status = 'active' AND p.route_id IS NOT NULL
    ), d AS (
      SELECT s.id, g::DATE AS day FROM s CROSS JOIN generate_series(v_week, v_week + 5, INTERVAL '1 day') g
      WHERE g::DATE >= COALESCE(s.fee_start_date, v_week)
        AND NOT EXISTS (SELECT 1 FROM public.holidays h WHERE h.date = g::DATE) AND NOT public.is_day_off(s.id, g::DATE)
    ), o AS (
      SELECT s.*,
        (SELECT COUNT(*) FROM d WHERE d.id = s.id AND d.day < v_week + 5) AS open_days,
        (SELECT COUNT(*) FROM public.weekly_schedules w WHERE w.student_id = s.id AND w.week_start = v_week) AS picked,
        (SELECT jsonb_agg(jsonb_build_object('date', d.day, 'morning', w.morning_departure, 'evening', w.evening_departure) ORDER BY d.day)
          FROM d JOIN public.weekly_schedules w ON w.student_id = s.id AND w.week_start = v_week AND w.day_of_week = to_char(d.day, 'FMDay') WHERE d.id = s.id) AS rides,
        (SELECT MAX(public.schedule_row_date(w.week_start, w.day_of_week)) FROM public.weekly_schedules w WHERE w.student_id = s.id) AS last_ride,
        s.user_type <> 'faculty' AND EXISTS (SELECT 1 FROM public.semesters t WHERE public.university_key(t.university) = public.university_key(s.institution))
          AND NOT EXISTS (SELECT 1 FROM public.semesters t WHERE public.university_key(t.university) = public.university_key(s.institution)
            AND t.starts_on <= v_week + 5 AND t.ends_on >= v_week) AS out_of_term
      FROM s
    )
    SELECT COALESCE(jsonb_agg(jsonb_build_object('id', id, 'name', full_name, 'phone', phone, 'university', institution,
      'state', CASE WHEN picked > 0 AND rides IS NOT NULL THEN 'booked' WHEN picked > 0 OR open_days = 0 OR out_of_term THEN 'away' ELSE 'empty' END,
      'rides', COALESCE(rides, '[]'), 'last_ride', last_ride) ORDER BY full_name), '[]') FROM o);
END;
$$;

-- ---------------------------------------------------------------------------
-- Booked but didn't come. Telling the driver first is not counted.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.missed_since(p_student UUID, p_after DATE)
RETURNS DATE[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(array_agg(d.assignment_date ORDER BY d.assignment_date), '{}') FROM public.daily_assignments d
  WHERE d.student_id = p_student AND d.attendance_status = 'absent' AND d.late_cancel_reason IS NULL
    AND d.assignment_date BETWEEN public.pk_today() - 60 AND public.pk_today()
    AND d.assignment_date > COALESCE(p_after, DATE '2000-01-01')
    AND d.assignment_date > COALESCE((SELECT MAX(q.assignment_date) FROM public.daily_assignments q
      WHERE q.student_id = p_student AND q.attendance_status = 'present' AND q.assignment_date <= public.pk_today()), DATE '2000-01-01')
$$;

CREATE OR REPLACE FUNCTION public.my_missed_rides()
RETURNS JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object('missed', to_jsonb(public.missed_since(auth.uid(), (SELECT answered_on FROM public.ride_checks WHERE student_id = auth.uid()))))
$$;

-- "Still riding?" Yes keeps everything. No stops the booked rides.
CREATE OR REPLACE FUNCTION public.answer_still_riding(p_riding BOOLEAN)
RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_days INT := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'student') THEN
    RAISE EXCEPTION 'Please sign in again.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_riding IS NULL THEN RAISE EXCEPTION 'Please choose yes or no.' USING ERRCODE = 'check_violation'; END IF;
  INSERT INTO public.ride_checks AS c (student_id, answer, answered_on) VALUES (auth.uid(), CASE WHEN p_riding THEN 'yes' ELSE 'no' END, public.pk_today())
  ON CONFLICT (student_id) DO UPDATE SET answer = EXCLUDED.answer, answered_on = EXCLUDED.answered_on;
  IF NOT p_riding THEN v_days := public.cancel_rides(public.pk_today()); END IF;
  RETURN v_days;
END;
$$;

-- The office's flags: 3 missed in a row, or at least half of the last 3 weeks.
CREATE OR REPLACE FUNCTION public.missed_riders()
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_privileged() THEN RAISE EXCEPTION 'Only staff can see this.' USING ERRCODE = 'insufficient_privilege'; END IF;
  RETURN (
    WITH d AS (
      SELECT a.student_id, COUNT(*) FILTER (WHERE a.attendance_status = 'absent' AND a.late_cancel_reason IS NULL)::INT AS absent, COUNT(*)::INT AS recorded
      FROM public.daily_assignments a LEFT JOIN public.ride_checks c ON c.student_id = a.student_id
      WHERE a.attendance_status IS NOT NULL AND a.assignment_date BETWEEN public.pk_today() - 21 AND public.pk_today()
        AND a.assignment_date > COALESCE(c.cleared_on, DATE '2000-01-01')
      GROUP BY a.student_id HAVING COUNT(*) FILTER (WHERE a.attendance_status = 'absent' AND a.late_cancel_reason IS NULL) > 0
    ), f AS (
      SELECT p.id, p.full_name, p.phone, p.institution, d.absent, d.recorded, c.answer, c.answered_on, c.asked_on,
        public.missed_since(p.id, c.cleared_on) AS missed,
        public.missed_since(p.id, GREATEST(c.answered_on, c.cleared_on)) AS unanswered,
        (SELECT MAX(q.assignment_date) FROM public.daily_assignments q WHERE q.student_id = p.id AND q.attendance_status = 'present' AND q.assignment_date <= public.pk_today()) AS last_rode,
        (SELECT COUNT(*)::INT FROM public.weekly_schedules w WHERE w.student_id = p.id AND public.schedule_row_date(w.week_start, w.day_of_week) > public.pk_today()) AS ahead
      FROM d JOIN public.profiles p ON p.id = d.student_id AND p.status = 'active' LEFT JOIN public.ride_checks c ON c.student_id = p.id
    )
    SELECT COALESCE(jsonb_agg(jsonb_build_object('id', id, 'name', full_name, 'phone', phone, 'university', institution,
      'streak', cardinality(missed), 'absent', absent, 'recorded', recorded, 'last_rode', last_rode, 'ahead', ahead,
      'answer', CASE WHEN answered_on >= missed[1] THEN answer END, 'answered_on', CASE WHEN answered_on >= missed[1] THEN answered_on END,
      'ask', cardinality(unanswered) >= 3 AND (asked_on IS NULL OR asked_on < unanswered[1])
    ) ORDER BY cardinality(missed) DESC, absent DESC, full_name), '[]')
    FROM f WHERE cardinality(missed) >= 3 OR (recorded >= 4 AND absent * 2 >= recorded));
END;
$$;

CREATE OR REPLACE FUNCTION public.clear_missed_flag(p_student UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_privileged() OR NOT public.admin_may('operations') THEN
    RAISE EXCEPTION 'Only operations staff can clear this.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  INSERT INTO public.ride_checks AS c (student_id, cleared_on, cleared_by) VALUES (p_student, public.pk_today(), auth.uid())
  ON CONFLICT (student_id) DO UPDATE SET cleared_on = EXCLUDED.cleared_on, cleared_by = EXCLUDED.cleared_by;
END;
$$;

-- ---------------------------------------------------------------------------
-- Who may call what
-- ---------------------------------------------------------------------------
DO $$ DECLARE f TEXT; BEGIN
  FOREACH f IN ARRAY ARRAY['book_rides(text, date, jsonb, boolean, boolean)', 'change_rides(date, jsonb)', 'cancel_rides(date, integer, uuid)',
    'repeat_run_fix(uuid, date, uuid, uuid)', 'full_runs(date, date)', 'week_outlook(date)', 'my_missed_rides()', 'answer_still_riding(boolean)',
    'missed_riders()', 'clear_missed_flag(uuid)', 'university_key(text)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated, service_role', f);
  END LOOP;
  -- Parts of the functions above: they answer about or change any student.
  FOREACH f IN ARRAY ARRAY['break_for(uuid, date)', 'is_day_off(uuid, date)', 'day_off_reason(uuid, date)', 'students_on_break(date)', 'settle_ride_day(uuid, date)',
    'drop_ride_day(uuid, date)', 'check_ride_day(uuid, integer, jsonb)', 'write_ride_day(uuid, date, jsonb, uuid, boolean)', 'same_ride_day(weekly_schedules, jsonb)',
    'trim_bookings(uuid, date, date, uuid)', 'missed_since(uuid, date)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO service_role', f);
  END LOOP;
END $$;

NOTIFY pgrst, 'reload schema';
COMMIT;
