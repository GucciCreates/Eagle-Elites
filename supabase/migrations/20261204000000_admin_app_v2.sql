-- Admin app v2: punctuality rules, appeals, emergency cancels and private
-- admin settings.
--
-- Adds columns, tables and functions only. Does NOT delete or rewrite any
-- existing row (apart from adding default keys to the operations settings).
-- Idempotent. Rollback: supabase/rollback/20261204000000_admin_app_v2_rollback.sql
--
-- The rules (agreed with the owner):
--   * The van waits `wait_minutes` (default 3) after the driver taps
--     "I'm here". Picked up later than that = kept the van waiting (1/2 strike).
--   * Driver marks "Not coming" = no-show (1 strike).
--   * "Can't make it" after the 9 PM cutoff = late cancel: the first two in a
--     month are free (0 points), then 1/2 strike.
--   * The van more than 5 minutes late at the stop = no strike for the student.
--   * Points count for 30 days. Two clean weeks take one point off early.
--   * Strikes can be appealed once; an admin forgives or keeps it.
--   * Three no-shows in a row pause the seat for a week (from the day after
--     tomorrow, so tomorrow's published plan isn't touched).
BEGIN;

-- ---------------------------------------------------------------------------
-- Default keys for the new operations settings (existing values win).
--   wait_minutes             minutes the van waits at a stop
--   fee_due_day              fee counts as on time when paid by this day
--   clean_month_discount_pkr discount for a clean month; null = not decided
-- ---------------------------------------------------------------------------
UPDATE public.app_settings
SET value = jsonb_build_object('wait_minutes', 3, 'fee_due_day', 2, 'clean_month_discount_pkr', NULL) || value
WHERE key = 'operations';

-- Settings only staff may read (the owner's WhatsApp number for the nightly
-- summary). app_settings is readable by every signed-in user, so not there.
CREATE TABLE IF NOT EXISTS public.admin_private_settings (
  key TEXT PRIMARY KEY CHECK (char_length(key) <= 60),
  value JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE public.admin_private_settings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admins manage private settings" ON public.admin_private_settings;
CREATE POLICY "Admins manage private settings"
  ON public.admin_private_settings FOR ALL TO authenticated
  USING (public.is_privileged())
  WITH CHECK (public.is_privileged());
INSERT INTO public.admin_private_settings (key, value)
VALUES ('daily_summary', jsonb_build_object('enabled', false, 'phone', ''))
ON CONFLICT (key) DO NOTHING;

-- ---------------------------------------------------------------------------
-- Pickup times on each trip. Set by the driver app; stamped by the server.
-- late_cancel_reason is set only through late_cancel_ride() below.
-- ---------------------------------------------------------------------------
ALTER TABLE public.daily_assignments
  ADD COLUMN IF NOT EXISTS driver_arrived_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS picked_up_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS late_cancel_reason TEXT;

DO $$ BEGIN
  ALTER TABLE public.daily_assignments
    ADD CONSTRAINT daily_assignments_late_cancel_reason_len CHECK (late_cancel_reason IS NULL OR char_length(late_cancel_reason) <= 300);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- The trip guard as in 20261023030000_operations_finance.sql, plus: the
-- late_cancel_ride() function below may mark the student's own trip.
CREATE OR REPLACE FUNCTION public.daily_assignments_guard_update()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF public.is_privileged() THEN RETURN NEW; END IF;
  -- A student's own late cancel, through late_cancel_ride() only.
  IF current_setting('ee.late_cancel', true) = 'on' THEN RETURN NEW; END IF;
  IF public.is_active_driver(auth.uid()) THEN
    IF OLD.driver_id IS DISTINCT FROM auth.uid() THEN
      RAISE EXCEPTION 'You can only record attendance for your assigned trips.' USING ERRCODE = 'insufficient_privilege';
    END IF;
    NEW.id := OLD.id;
    NEW.student_id := OLD.student_id;
    NEW.coaster_id := OLD.coaster_id;
    NEW.driver_name := OLD.driver_name;
    NEW.driver_contact := OLD.driver_contact;
    NEW.driver_id := OLD.driver_id;
    NEW.route_id := OLD.route_id;
    NEW.assignment_date := OLD.assignment_date;
    NEW.created_at := OLD.created_at;
    NEW.seat_confirmed := OLD.seat_confirmed;
    NEW.confirmed_at := OLD.confirmed_at;
    NEW.attendance_marked_by := auth.uid();
    NEW.attendance_marked_at := NOW();
    RETURN NEW;
  END IF;
  NEW.id := OLD.id;
  NEW.student_id := OLD.student_id;
  NEW.coaster_id := OLD.coaster_id;
  NEW.driver_name := OLD.driver_name;
  NEW.driver_contact := OLD.driver_contact;
  NEW.driver_id := OLD.driver_id;
  NEW.route_id := OLD.route_id;
  NEW.assignment_date := OLD.assignment_date;
  NEW.created_at := OLD.created_at;
  NEW.attendance_status := OLD.attendance_status;
  NEW.attendance_marked_at := OLD.attendance_marked_at;
  NEW.attendance_marked_by := OLD.attendance_marked_by;
  RETURN NEW;
END;
$$;

-- A queued tap from a phone that was offline keeps its own time, as long as
-- it is from today and not in the future; anything else gets the server time.
CREATE OR REPLACE FUNCTION public.trip_stamp_time(p_value TIMESTAMPTZ, p_date DATE)
RETURNS TIMESTAMPTZ
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT CASE
    WHEN p_value IS NOT NULL AND p_value <= NOW()
     AND (p_value AT TIME ZONE 'Asia/Karachi')::DATE = p_date THEN p_value
    ELSE NOW()
  END
$$;

CREATE OR REPLACE FUNCTION public.daily_assignments_pickup_times()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_driver BOOLEAN := public.is_privileged()
    OR (OLD.driver_id = auth.uid() AND public.is_active_driver(auth.uid()));
BEGIN
  -- Only the trip's driver (or staff) sets pickup times.
  IF NOT v_driver THEN
    NEW.driver_arrived_at := OLD.driver_arrived_at;
    NEW.picked_up_at := CASE WHEN NEW.attendance_status = 'present' THEN OLD.picked_up_at ELSE NULL END;
  END IF;

  -- Only the server (late_cancel_ride) sets the late-cancel reason.
  IF NEW.late_cancel_reason IS DISTINCT FROM OLD.late_cancel_reason
     AND current_setting('ee.late_cancel', true) IS DISTINCT FROM 'on'
     AND NOT public.is_privileged() THEN
    NEW.late_cancel_reason := OLD.late_cancel_reason;
  END IF;

  -- "I'm here": first tap wins; clearing it is allowed (undo).
  IF NEW.driver_arrived_at IS NOT NULL AND OLD.driver_arrived_at IS NULL THEN
    NEW.driver_arrived_at := public.trip_stamp_time(NEW.driver_arrived_at, NEW.assignment_date);
  ELSIF NEW.driver_arrived_at IS NOT NULL AND NEW.driver_arrived_at IS DISTINCT FROM OLD.driver_arrived_at
        AND NOT public.is_privileged() THEN
    NEW.driver_arrived_at := OLD.driver_arrived_at;
  END IF;

  -- Picked up: stamp when the trip becomes "present"; clear on undo.
  IF NEW.attendance_status = 'present' AND OLD.attendance_status IS DISTINCT FROM 'present' THEN
    NEW.picked_up_at := public.trip_stamp_time(NEW.picked_up_at, NEW.assignment_date);
  ELSIF NEW.attendance_status IS DISTINCT FROM 'present' THEN
    NEW.picked_up_at := NULL;
  ELSIF NEW.picked_up_at IS DISTINCT FROM OLD.picked_up_at AND NOT public.is_privileged() THEN
    NEW.picked_up_at := OLD.picked_up_at;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS daily_assignments_pickup_times ON public.daily_assignments;
CREATE TRIGGER daily_assignments_pickup_times
  BEFORE UPDATE ON public.daily_assignments
  FOR EACH ROW EXECUTE FUNCTION public.daily_assignments_pickup_times();

-- ---------------------------------------------------------------------------
-- student_strikes: one row per rule broken. Points 0 (free / forgiven),
-- 0.5 or 1. Only staff and the student can read them; nothing is public.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.student_strikes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  strike_date DATE NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('no_show', 'kept_waiting', 'late_cancel', 'missed_return', 'other')),
  points NUMERIC(2, 1) NOT NULL CHECK (points IN (0, 0.5, 1)),
  note TEXT CHECK (note IS NULL OR char_length(note) <= 300),
  auto BOOLEAN NOT NULL DEFAULT true,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'appealed', 'forgiven', 'kept')),
  appeal_reason TEXT CHECK (appeal_reason IS NULL OR char_length(appeal_reason) <= 300),
  appealed_at TIMESTAMPTZ,
  decided_by UUID REFERENCES public.admin_users(id) ON DELETE SET NULL,
  decided_at TIMESTAMPTZ,
  decision_note TEXT CHECK (decision_note IS NULL OR char_length(decision_note) <= 300),
  notified_at TIMESTAMPTZ,
  created_by UUID DEFAULT auth.uid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT student_strikes_one_per_kind UNIQUE (student_id, strike_date, kind)
);

CREATE INDEX IF NOT EXISTS student_strikes_student_date_idx ON public.student_strikes (student_id, strike_date DESC);
CREATE INDEX IF NOT EXISTS student_strikes_status_idx ON public.student_strikes (status) WHERE status = 'appealed';

ALTER TABLE public.student_strikes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins manage strikes" ON public.student_strikes;
CREATE POLICY "Admins manage strikes"
  ON public.student_strikes FOR ALL TO authenticated
  USING (public.is_privileged())
  WITH CHECK (public.is_privileged());

DROP POLICY IF EXISTS "Students read own strikes" ON public.student_strikes;
CREATE POLICY "Students read own strikes"
  ON public.student_strikes FOR SELECT TO authenticated
  USING (student_id = auth.uid());

-- Points that count right now: active or waiting on an appeal, in the last
-- 30 days, minus one point after two clean weeks.
CREATE OR REPLACE FUNCTION public.student_strike_points(p_student UUID, p_on DATE DEFAULT NULL)
RETURNS NUMERIC
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH d AS (SELECT COALESCE(p_on, (NOW() AT TIME ZONE 'Asia/Karachi')::DATE) AS day),
  s AS (
    SELECT st.points, st.strike_date
    FROM public.student_strikes st, d
    WHERE st.student_id = p_student
      AND st.status IN ('active', 'appealed', 'kept')
      AND st.points > 0
      AND st.strike_date > d.day - 30 AND st.strike_date <= d.day
  )
  SELECT GREATEST(
    COALESCE((SELECT SUM(points) FROM s), 0)
      - CASE WHEN EXISTS (SELECT 1 FROM s) AND NOT EXISTS (SELECT 1 FROM s, d WHERE s.strike_date > d.day - 14) THEN 1 ELSE 0 END,
    0)
  WHERE p_student = auth.uid() OR public.is_privileged() OR auth.uid() IS NULL
$$;

-- Was the van more than 5 minutes late at this student's stop?
CREATE OR REPLACE FUNCTION public.van_was_late(p_student UUID, p_date DATE, p_arrived TIMESTAMPTZ)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE((
    SELECT (p_arrived AT TIME ZONE 'Asia/Karachi')::TIME > w.morning_departure + INTERVAL '5 minutes'
    FROM public.weekly_schedules w
    WHERE w.student_id = p_student
      AND w.week_start = p_date - (EXTRACT(ISODOW FROM p_date)::INT - 1)
      AND w.day_of_week = to_char(p_date, 'FMDay')
      AND w.morning_departure IS NOT NULL
    LIMIT 1
  ), false)
  WHERE p_arrived IS NOT NULL
$$;

-- A late cancel: the first two in a calendar month are free, then 1/2 strike.
CREATE OR REPLACE FUNCTION public.record_late_cancel(p_student UUID, p_date DATE, p_reason TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_free_used INT;
BEGIN
  SELECT COUNT(*) INTO v_free_used
  FROM public.student_strikes
  WHERE student_id = p_student AND kind = 'late_cancel' AND points = 0 AND auto
    AND date_trunc('month', strike_date) = date_trunc('month', p_date);
  INSERT INTO public.student_strikes (student_id, strike_date, kind, points, note, created_by)
  VALUES (
    p_student, p_date, 'late_cancel',
    CASE WHEN v_free_used < 2 THEN 0 ELSE 0.5 END,
    CASE WHEN v_free_used < 2 THEN 'Free emergency cancel (' || (v_free_used + 1) || ' of 2 this month): ' ELSE '' END || p_reason,
    NULL)
  ON CONFLICT (student_id, strike_date, kind) DO NOTHING;
END;
$$;

-- Records strikes from what the driver taps, and takes them back on undo.
CREATE OR REPLACE FUNCTION public.daily_assignments_strikes()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_wait INT := COALESCE(NULLIF(public.operations_setting('wait_minutes'), '')::INT, 3);
  v_late BOOLEAN := COALESCE(public.van_was_late(NEW.student_id, NEW.assignment_date, NEW.driver_arrived_at), false);
  v_start DATE;
BEGIN
  -- Undo of "not coming" / "picked up": remove the automatic strike unless
  -- someone already acted on it.
  IF OLD.attendance_status = 'absent' AND NEW.attendance_status IS DISTINCT FROM 'absent' THEN
    DELETE FROM public.student_strikes
    WHERE student_id = NEW.student_id AND strike_date = NEW.assignment_date
      AND kind IN ('no_show', 'late_cancel') AND auto AND status = 'active';
  END IF;
  IF OLD.attendance_status = 'present' AND NEW.attendance_status IS DISTINCT FROM 'present' THEN
    DELETE FROM public.student_strikes
    WHERE student_id = NEW.student_id AND strike_date = NEW.assignment_date
      AND kind = 'kept_waiting' AND auto AND status = 'active';
  END IF;

  -- Late cancel (through late_cancel_ride): first two a month are free.
  IF NEW.attendance_status = 'absent' AND OLD.attendance_status IS DISTINCT FROM 'absent'
     AND NEW.late_cancel_reason IS NOT NULL THEN
    PERFORM public.record_late_cancel(NEW.student_id, NEW.assignment_date, NEW.late_cancel_reason);
    RETURN NEW;
  END IF;

  -- No-show: the driver marked "Not coming today".
  IF NEW.attendance_status = 'absent' AND OLD.attendance_status IS DISTINCT FROM 'absent' THEN
    IF v_late THEN RETURN NEW; END IF;
    INSERT INTO public.student_strikes (student_id, strike_date, kind, points, note, created_by)
    VALUES (NEW.student_id, NEW.assignment_date, 'no_show', 1, 'Not at the stop', NULL)
    ON CONFLICT (student_id, strike_date, kind) DO NOTHING;

    -- Three no-shows in a row (counting trips, not calendar days): pause
    -- the seat for a week from the day after tomorrow.
    IF (
      SELECT COUNT(*) = 3 AND bool_and(x.attendance_status = 'absent' AND x.late_cancel_reason IS NULL)
      FROM (
        SELECT attendance_status, late_cancel_reason
        FROM public.daily_assignments
        WHERE student_id = NEW.student_id AND assignment_date <= NEW.assignment_date
          AND attendance_status IS NOT NULL
        ORDER BY assignment_date DESC
        LIMIT 3
      ) x
    ) THEN
      v_start := (NOW() AT TIME ZONE 'Asia/Karachi')::DATE + 2;
      IF NOT EXISTS (
        SELECT 1 FROM public.seat_pauses p
        WHERE p.student_id = NEW.student_id
          AND daterange(p.start_date, p.end_date, '[]') && daterange(v_start, v_start + 6, '[]')
      ) THEN
        INSERT INTO public.seat_pauses (student_id, start_date, end_date, reason)
        VALUES (NEW.student_id, v_start, v_start + 6, 'Paused automatically: 3 no-shows in a row');
      END IF;
    END IF;
    RETURN NEW;
  END IF;

  -- Kept the van waiting: picked up more than wait_minutes after "I'm here".
  IF NEW.attendance_status = 'present' AND OLD.attendance_status IS DISTINCT FROM 'present'
     AND NEW.driver_arrived_at IS NOT NULL AND NEW.picked_up_at IS NOT NULL
     AND NEW.picked_up_at > NEW.driver_arrived_at + make_interval(mins => v_wait)
     AND NOT v_late THEN
    INSERT INTO public.student_strikes (student_id, strike_date, kind, points, note, created_by)
    VALUES (
      NEW.student_id, NEW.assignment_date, 'kept_waiting', 0.5,
      'Van waited ' || ROUND(EXTRACT(EPOCH FROM NEW.picked_up_at - NEW.driver_arrived_at) / 60)::INT || ' min',
      NULL)
    ON CONFLICT (student_id, strike_date, kind) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS daily_assignments_strikes ON public.daily_assignments;
CREATE TRIGGER daily_assignments_strikes
  AFTER UPDATE OF attendance_status ON public.daily_assignments
  FOR EACH ROW EXECUTE FUNCTION public.daily_assignments_strikes();

-- ---------------------------------------------------------------------------
-- Student actions (security definer, each checks the caller).
-- ---------------------------------------------------------------------------

-- "Can't make it": after the "not riding" cutoff for tomorrow, or today
-- before the van has reached the student.
CREATE OR REPLACE FUNCTION public.late_cancel_ride(p_date DATE, p_reason TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now TIMESTAMP := NOW() AT TIME ZONE 'Asia/Karachi';
  v_cutoff TIME := COALESCE(NULLIF(public.operations_setting('skip_cutoff'), '')::TIME, TIME '21:00');
  v_reason TEXT := btrim(COALESCE(p_reason, ''));
  v_trip public.daily_assignments%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Please log in again.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF char_length(v_reason) < 3 OR char_length(v_reason) > 300 THEN
    RAISE EXCEPTION 'Please give a short reason.' USING ERRCODE = 'check_violation';
  END IF;
  IF p_date = v_now::DATE + 1 AND v_now::TIME < v_cutoff THEN
    RAISE EXCEPTION 'It is before the cutoff. Use "Not riding" instead, with no strike.' USING ERRCODE = 'check_violation';
  END IF;
  IF p_date NOT IN (v_now::DATE, v_now::DATE + 1) THEN
    RAISE EXCEPTION 'You can only do this for today or tomorrow.' USING ERRCODE = 'check_violation';
  END IF;

  SELECT * INTO v_trip FROM public.daily_assignments
  WHERE student_id = auth.uid() AND assignment_date = p_date
  FOR UPDATE;
  IF NOT FOUND THEN
    -- Tomorrow's plan may not be out yet (between the cutoff and ~9:30 PM):
    -- mark the day as not riding so the plan leaves the student out.
    IF p_date = v_now::DATE + 1 AND EXISTS (
      SELECT 1 FROM public.weekly_schedules w
      WHERE w.student_id = auth.uid()
        AND w.week_start = p_date - (EXTRACT(ISODOW FROM p_date)::INT - 1)
        AND w.day_of_week = to_char(p_date, 'FMDay')
    ) THEN
      IF EXISTS (SELECT 1 FROM public.ride_skips WHERE student_id = auth.uid() AND skip_date = p_date) THEN
        RAISE EXCEPTION 'You already said you are not riding that day.' USING ERRCODE = 'check_violation';
      END IF;
      PERFORM set_config('ee.late_cancel', 'on', true);
      INSERT INTO public.ride_skips (student_id, skip_date) VALUES (auth.uid(), p_date);
      PERFORM set_config('ee.late_cancel', 'off', true);
      PERFORM public.record_late_cancel(auth.uid(), p_date, v_reason);
      RETURN;
    END IF;
    RAISE EXCEPTION 'You have no ride that day.' USING ERRCODE = 'no_data_found';
  END IF;
  IF v_trip.attendance_status IS NOT NULL OR v_trip.driver_arrived_at IS NOT NULL THEN
    RAISE EXCEPTION 'The van has already reached you. Please call the driver.' USING ERRCODE = 'check_violation';
  END IF;

  PERFORM set_config('ee.late_cancel', 'on', true);
  UPDATE public.daily_assignments
  SET attendance_status = 'absent', late_cancel_reason = v_reason
  WHERE id = v_trip.id;
  PERFORM set_config('ee.late_cancel', 'off', true);
END;
$$;

-- Same rules as before (20261127040000), plus: the late_cancel_ride()
-- function above may add tomorrow after the cutoff.
CREATE OR REPLACE FUNCTION public.ride_skips_guard()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now TIMESTAMP := NOW() AT TIME ZONE 'Asia/Karachi';
  v_cutoff TIME := COALESCE(NULLIF(public.operations_setting('skip_cutoff'), '')::TIME, TIME '21:00');
  v_date DATE := CASE WHEN TG_OP = 'DELETE' THEN OLD.skip_date ELSE NEW.skip_date END;
BEGIN
  IF public.is_privileged() THEN
    RETURN COALESCE(NEW, OLD);
  END IF;
  IF TG_OP = 'INSERT' AND current_setting('ee.late_cancel', true) = 'on' THEN
    RETURN NEW;
  END IF;
  IF v_date <= v_now::DATE OR v_date > v_now::DATE + 14 THEN
    RAISE EXCEPTION 'You can change days from tomorrow up to two weeks ahead.'
      USING ERRCODE = 'check_violation';
  END IF;
  IF v_date = v_now::DATE + 1 AND v_now::TIME >= v_cutoff THEN
    RAISE EXCEPTION 'Changes for tomorrow closed at %.', to_char(v_cutoff, 'FMHH12:MI AM')
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;

-- One appeal per strike, with a reason.
CREATE OR REPLACE FUNCTION public.appeal_strike(p_strike UUID, p_reason TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_reason TEXT := btrim(COALESCE(p_reason, ''));
BEGIN
  IF char_length(v_reason) < 3 OR char_length(v_reason) > 300 THEN
    RAISE EXCEPTION 'Please say what happened.' USING ERRCODE = 'check_violation';
  END IF;
  UPDATE public.student_strikes
  SET status = 'appealed', appeal_reason = v_reason, appealed_at = NOW()
  WHERE id = p_strike AND student_id = auth.uid() AND status = 'active' AND appealed_at IS NULL AND points > 0;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'This strike can''t be appealed.' USING ERRCODE = 'check_violation';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.late_cancel_ride(DATE, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.appeal_strike(UUID, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.student_strike_points(UUID, DATE) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.van_was_late(UUID, DATE, TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.record_late_cancel(UUID, DATE, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.late_cancel_ride(DATE, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.appeal_strike(UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.student_strike_points(UUID, DATE) TO authenticated;

COMMIT;
