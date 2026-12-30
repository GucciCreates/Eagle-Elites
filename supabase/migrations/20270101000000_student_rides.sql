-- ---------------------------------------------------------------------------
-- The simple student dashboard (approved by the owner on 2026-12-22).
--
-- 1. The office sets the arrival and departure times. An arrival also has its
--    own stops, each with the time the van is there. A departure is only a
--    time: the office decides its vans and where they go each day.
-- 2. A student picks an arrival (with a stop) and a departure for each weekday,
--    and can change one day, or that weekday from now on. Empty = not coming.
-- 3. Two deadlines, in app_settings 'rides': arrival_cutoff is the day
--    before, departure_cutoff is the same day. After them a student can still
--    say "not coming", nothing else. "days" are the weekdays with rides.
-- 4. A bank receipt no longer needs a transaction ID; the picture is enough.
--
-- Students read their own rows and change them only through save_ride() and
-- save_ride_week(), so the deadlines can't be passed by.
--
-- Adds four tables, six functions and one setting, lets signed-in people read
-- the holidays, and loosens one check.
-- Changes no existing row, and works with the app version before it. No times
-- are filled in: the office adds the real ones. Safe to re-run.
-- Undo: supabase/rollback/20270101000000_student_rides_rollback.sql
-- ---------------------------------------------------------------------------
BEGIN;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
-- A time that has been picked can't be deleted: turn "active" off instead.
CREATE TABLE IF NOT EXISTS public.ride_times (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kind TEXT NOT NULL CHECK (kind IN ('arrival', 'departure')),
  ride_time TIME NOT NULL,
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (kind, ride_time)
);

CREATE TABLE IF NOT EXISTS public.ride_time_stops (
  ride_time_id UUID NOT NULL REFERENCES public.ride_times(id) ON DELETE CASCADE,
  stop_id UUID NOT NULL REFERENCES public.pickup_points(id) ON DELETE RESTRICT,
  stop_time TIME NOT NULL,
  PRIMARY KEY (ride_time_id, stop_id)
);

-- What a student does every Monday, every Tuesday and so on (1 = Monday).
CREATE TABLE IF NOT EXISTS public.weekly_rides (
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  weekday SMALLINT NOT NULL CHECK (weekday BETWEEN 1 AND 7),
  arrival_id UUID REFERENCES public.ride_times(id) ON DELETE RESTRICT,
  stop_id UUID REFERENCES public.pickup_points(id) ON DELETE RESTRICT,
  departure_id UUID REFERENCES public.ride_times(id) ON DELETE RESTRICT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (student_id, weekday),
  CONSTRAINT weekly_rides_stop_with_arrival CHECK ((arrival_id IS NULL) = (stop_id IS NULL))
);

-- One day that is different from the usual week.
CREATE TABLE IF NOT EXISTS public.day_rides (
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  ride_date DATE NOT NULL,
  arrival_id UUID REFERENCES public.ride_times(id) ON DELETE RESTRICT,
  stop_id UUID REFERENCES public.pickup_points(id) ON DELETE RESTRICT,
  departure_id UUID REFERENCES public.ride_times(id) ON DELETE RESTRICT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (student_id, ride_date),
  CONSTRAINT day_rides_stop_with_arrival CHECK ((arrival_id IS NULL) = (stop_id IS NULL))
);
CREATE INDEX IF NOT EXISTS day_rides_date_idx ON public.day_rides (ride_date);

INSERT INTO public.app_settings (key, value)
VALUES ('rides', '{"arrival_cutoff": "17:00", "departure_cutoff": "10:00", "days": [1, 2, 3, 4, 5]}')
ON CONFLICT (key) DO NOTHING;

-- ---------------------------------------------------------------------------
-- Who can read and change what
-- ---------------------------------------------------------------------------
DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['ride_times', 'ride_time_stops', 'weekly_rides', 'day_rides'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM anon', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated, service_role', t);
    EXECUTE format('DROP POLICY IF EXISTS "Office manages %s" ON public.%I', t, t);
    EXECUTE format('CREATE POLICY "Office manages %s" ON public.%I FOR ALL TO authenticated USING (public.is_privileged()) WITH CHECK (public.is_privileged())', t, t);
    -- Accounts staff can read, not change.
    EXECUTE format('DROP POLICY IF EXISTS "Staff area: operations insert" ON public.%I', t);
    EXECUTE format('CREATE POLICY "Staff area: operations insert" ON public.%I AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (public.admin_may(''operations''))', t);
    EXECUTE format('DROP POLICY IF EXISTS "Staff area: operations update" ON public.%I', t);
    EXECUTE format('CREATE POLICY "Staff area: operations update" ON public.%I AS RESTRICTIVE FOR UPDATE TO authenticated USING (public.admin_may(''operations'')) WITH CHECK (public.admin_may(''operations''))', t);
    EXECUTE format('DROP POLICY IF EXISTS "Staff area: operations delete" ON public.%I', t);
    EXECUTE format('CREATE POLICY "Staff area: operations delete" ON public.%I AS RESTRICTIVE FOR DELETE TO authenticated USING (public.admin_may(''operations''))', t);
  END LOOP;
  -- Holidays too: the week shows them as days without rides.
  FOREACH t IN ARRAY ARRAY['ride_times', 'ride_time_stops', 'holidays'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS "Everyone signed in reads %s" ON public.%I', t, t);
    EXECUTE format('CREATE POLICY "Everyone signed in reads %s" ON public.%I FOR SELECT TO authenticated USING (true)', t, t);
  END LOOP;
  FOREACH t IN ARRAY ARRAY['weekly_rides', 'day_rides'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS "Students read own %s" ON public.%I', t, t);
    EXECUTE format('CREATE POLICY "Students read own %s" ON public.%I FOR SELECT TO authenticated USING (student_id = auth.uid())', t, t);
  END LOOP;
END $$;

-- ---------------------------------------------------------------------------
-- Deadlines
-- ---------------------------------------------------------------------------
-- When an arrival or departure on that date closes for changes.
CREATE OR REPLACE FUNCTION public.ride_closes_at(p_kind TEXT, p_date DATE)
RETURNS TIMESTAMPTZ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT ((CASE p_kind WHEN 'arrival' THEN p_date - 1 ELSE p_date END)
    + COALESCE((SELECT (value ->> (p_kind || '_cutoff'))::TIME FROM public.app_settings
        WHERE key = 'rides' AND value ->> (p_kind || '_cutoff') ~ '^([01]\d|2[0-3]):[0-5]\d$'),
      CASE p_kind WHEN 'arrival' THEN TIME '17:00' ELSE TIME '10:00' END)) AT TIME ZONE 'Asia/Karachi'
$$;

-- What a leg becomes on that date: the new time before the deadline, only
-- "not coming" after it, and nothing new once the van has gone.
CREATE OR REPLACE FUNCTION public.ride_after_deadline(p_kind TEXT, p_date DATE, p_old UUID, p_new UUID)
RETURNS UUID LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE
    WHEN NOW() < public.ride_closes_at(p_kind, p_date) THEN p_new
    WHEN p_new IS NULL AND NOW() < (p_date + (SELECT ride_time FROM public.ride_times WHERE id = p_old)) AT TIME ZONE 'Asia/Karachi' THEN NULL
    ELSE p_old
  END
$$;

-- ---------------------------------------------------------------------------
-- Saving. The app calls the last two; the first two only help them.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.check_ride_choice(p_arrival UUID, p_stop UUID, p_departure UUID)
RETURNS VOID LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF p_arrival IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.ride_times WHERE id = p_arrival AND kind = 'arrival' AND active) THEN
    RAISE EXCEPTION 'That arrival time is no longer available. Choose another one.' USING ERRCODE = 'check_violation';
  END IF;
  IF p_arrival IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.ride_time_stops WHERE ride_time_id = p_arrival AND stop_id = p_stop) THEN
    RAISE EXCEPTION 'That arrival does not stop there. Choose one of its stops.' USING ERRCODE = 'check_violation';
  END IF;
  IF p_departure IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.ride_times WHERE id = p_departure AND kind = 'departure' AND active) THEN
    RAISE EXCEPTION 'That departure time is no longer available. Choose another one.' USING ERRCODE = 'check_violation';
  END IF;
END;
$$;

-- The usual ride on one weekday, from now on. Today or tomorrow keeps what is
-- already closed. Days marked "not coming" stay that way, except p_date.
CREATE OR REPLACE FUNCTION public.set_weekly_ride(p_student UUID, p_weekday INT, p_arrival UUID, p_stop UUID, p_departure UUID, p_date DATE)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_today DATE := public.pk_today();
  v_near DATE := (SELECT d FROM unnest(ARRAY[v_today, v_today + 1]) d WHERE EXTRACT(ISODOW FROM d) = p_weekday);
  v_usual public.weekly_rides%ROWTYPE;
  v_day public.day_rides%ROWTYPE;
  v_arrival UUID; v_stop UUID; v_departure UUID;
BEGIN
  PERFORM public.check_ride_choice(p_arrival, p_stop, p_departure);
  SELECT * INTO v_usual FROM public.weekly_rides WHERE student_id = p_student AND weekday = p_weekday;
  IF FOUND AND p_date IS NULL AND (v_usual.arrival_id, v_usual.stop_id, v_usual.departure_id) IS NOT DISTINCT FROM (p_arrival, p_stop, p_departure) THEN
    RETURN;
  END IF;
  IF v_near IS NOT NULL THEN
    SELECT * INTO v_day FROM public.day_rides WHERE student_id = p_student AND ride_date = v_near;
    IF NOT FOUND THEN
      v_day.arrival_id := v_usual.arrival_id; v_day.stop_id := v_usual.stop_id; v_day.departure_id := v_usual.departure_id;
    END IF;
    v_arrival := public.ride_after_deadline('arrival', v_near, v_day.arrival_id, p_arrival);
    v_stop := CASE WHEN v_arrival IS NULL THEN NULL WHEN NOW() < public.ride_closes_at('arrival', v_near) THEN p_stop ELSE v_day.stop_id END;
    v_departure := public.ride_after_deadline('departure', v_near, v_day.departure_id, p_departure);
  END IF;

  DELETE FROM public.day_rides
  WHERE student_id = p_student AND ride_date >= v_today AND EXTRACT(ISODOW FROM ride_date) = p_weekday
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

-- One day, or (p_every) that weekday from now on.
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
  IF NOT FOUND THEN
    v_old.arrival_id := v_usual.arrival_id; v_old.stop_id := v_usual.stop_id; v_old.departure_id := v_usual.departure_id;
  END IF;
  -- What stays as it was isn't checked again: the office may have hidden it since.
  PERFORM public.check_ride_choice(
    CASE WHEN (p_arrival, p_stop) IS DISTINCT FROM (v_old.arrival_id, v_old.stop_id) THEN p_arrival END, p_stop,
    CASE WHEN p_departure IS DISTINCT FROM v_old.departure_id THEN p_departure END);
  IF public.ride_after_deadline('arrival', p_date, v_old.arrival_id, p_arrival) IS DISTINCT FROM p_arrival
     OR (p_stop IS DISTINCT FROM v_old.stop_id AND p_arrival IS NOT NULL AND NOW() >= public.ride_closes_at('arrival', p_date)) THEN
    RAISE EXCEPTION 'The time to change this arrival has passed.' USING ERRCODE = 'check_violation';
  END IF;
  IF public.ride_after_deadline('departure', p_date, v_old.departure_id, p_departure) IS DISTINCT FROM p_departure THEN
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

-- The first time: every weekday at once, [{"day": 1, "arrival": id, "stop": id, "departure": id}, …].
CREATE OR REPLACE FUNCTION public.save_ride_week(p_days JSONB)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_me UUID := auth.uid(); x RECORD;
BEGIN
  PERFORM 1 FROM public.profiles WHERE id = v_me AND role = 'student' AND status = 'active' FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'You can choose rides once the office approves you.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  FOR x IN SELECT * FROM jsonb_to_recordset(p_days) AS t(day INT, arrival UUID, stop UUID, departure UUID) LOOP
    PERFORM public.set_weekly_ride(v_me, x.day, x.arrival, x.stop, x.departure, NULL);
  END LOOP;
END;
$$;

DO $$ DECLARE f TEXT; BEGIN
  FOREACH f IN ARRAY ARRAY['ride_closes_at(text, date)', 'ride_after_deadline(text, date, uuid, uuid)', 'check_ride_choice(uuid, uuid, uuid)', 'set_weekly_ride(uuid, int, uuid, uuid, uuid, date)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon, authenticated', f);
  END LOOP;
  FOREACH f IN ARRAY ARRAY['save_ride(date, boolean, uuid, uuid, uuid)', 'save_ride_week(jsonb)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated', f);
  END LOOP;
END $$;

-- ---------------------------------------------------------------------------
-- Fees: a picture of the bank receipt, or a transaction ID as before
-- ---------------------------------------------------------------------------
ALTER TABLE public.fee_receipts DROP CONSTRAINT IF EXISTS fee_receipts_how_paid;
ALTER TABLE public.fee_receipts ADD CONSTRAINT fee_receipts_how_paid CHECK (
  (method = 'online' AND paid_to IS NULL AND (transaction_id IS NOT NULL OR proof_path IS NOT NULL))
  OR (method = 'cash' AND transaction_id IS NULL AND paid_on IS NOT NULL
      AND paid_to IS NOT NULL AND char_length(btrim(paid_to)) BETWEEN 2 AND 80)
);

COMMIT;
