-- Undoes 20261215000000_score.sql: rolling strike points, the automatic
-- pause after three no-shows and the old wording come back. No data changes.
BEGIN;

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
REVOKE ALL ON FUNCTION public.student_strike_points(UUID, DATE) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.student_strike_points(UUID, DATE) TO authenticated;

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

DROP FUNCTION IF EXISTS public.ride_due(UUID, DATE);

DO $$
DECLARE v_sql TEXT;
BEGIN
  v_sql := pg_get_functiondef('public.late_cancel_ride(date, text)'::regprocedure);
  EXECUTE replace(v_sql, 'it costs no points', 'with no strike');
  v_sql := pg_get_functiondef('public.appeal_strike(uuid, text)'::regprocedure);
  EXECUTE replace(v_sql, 'This can''''t be appealed', 'This strike can''''t be appealed');
END $$;

COMMIT;
