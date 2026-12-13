-- The score that replaces strikes. Every student starts each month at 100:
-- not at the stop -10, kept the van waiting -5, cancelled after the cutoff -5
-- (the first two a month are free). Under 70 warns the student, under 50 goes
-- to the office. The app works the score out from student_strikes, where a
-- row's points 1 and 0.5 mean 10 and 5 points off; nothing stored changes.
--
-- What changes here:
--   * three no-shows in a row no longer pause the seat by themselves;
--   * a van that comes early starts its wait at the stop's own time, so
--     boarding on time never counts as keeping it waiting;
--   * a ride on a run is judged by that run's stop time;
--   * student_strike_points (a rolling 30 days) is no longer used;
--   * messages to students stop saying "strike".
--
-- Needs 20261214000000_runs.sql; to undo both, undo this one first.
-- Safe before or after the app update. Re-runnable.
-- Rollback: supabase/rollback/20261215000000_score_rollback.sql
BEGIN;

-- When this student had to be at their stop that morning.
CREATE OR REPLACE FUNCTION public.ride_due(p_student UUID, p_date DATE)
RETURNS TIME
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (SELECT r.stop_time FROM public.run_riders r
     WHERE r.student_id = p_student AND r.run_date = p_date AND r.leg = 'morning' AND r.trip_id IS NOT NULL),
    (SELECT w.morning_departure FROM public.weekly_schedules w
     WHERE w.student_id = p_student
       AND w.week_start = p_date - (EXTRACT(ISODOW FROM p_date)::INT - 1)
       AND w.day_of_week = to_char(p_date, 'FMDay')
     LIMIT 1))
$$;
REVOKE ALL ON FUNCTION public.ride_due(UUID, DATE) FROM PUBLIC, anon, authenticated;

-- Was the van more than 5 minutes late at this student's stop?
CREATE OR REPLACE FUNCTION public.van_was_late(p_student UUID, p_date DATE, p_arrived TIMESTAMPTZ)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE((p_arrived AT TIME ZONE 'Asia/Karachi')::TIME > public.ride_due(p_student, p_date) + INTERVAL '5 minutes', false)
  WHERE p_arrived IS NOT NULL
$$;

-- Records lost points from what the driver taps, and takes them back on undo.
CREATE OR REPLACE FUNCTION public.daily_assignments_strikes()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_wait INT := COALESCE(NULLIF(public.operations_setting('wait_minutes'), '')::INT, 3);
  v_late BOOLEAN := COALESCE(public.van_was_late(NEW.student_id, NEW.assignment_date, NEW.driver_arrived_at), false);
  v_due TIME := public.ride_due(NEW.student_id, NEW.assignment_date);
  -- A van that comes early waits for the stop's own time first.
  v_from TIMESTAMPTZ := GREATEST(NEW.driver_arrived_at, (NEW.assignment_date + v_due) AT TIME ZONE 'Asia/Karachi');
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
    RETURN NEW;
  END IF;

  -- Kept the van waiting: picked up more than wait_minutes after "I'm here".
  IF NEW.attendance_status = 'present' AND OLD.attendance_status IS DISTINCT FROM 'present'
     AND NEW.driver_arrived_at IS NOT NULL AND NEW.picked_up_at IS NOT NULL
     AND NEW.picked_up_at > v_from + make_interval(mins => v_wait)
     AND NOT v_late THEN
    INSERT INTO public.student_strikes (student_id, strike_date, kind, points, note, created_by)
    VALUES (
      NEW.student_id, NEW.assignment_date, 'kept_waiting', 0.5,
      'Van waited ' || ROUND(EXTRACT(EPOCH FROM NEW.picked_up_at - v_from) / 60)::INT || ' min',
      NULL)
    ON CONFLICT (student_id, strike_date, kind) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;

DROP FUNCTION IF EXISTS public.student_strike_points(UUID, DATE);

-- Only the wording of these two changes.
DO $$
DECLARE v_sql TEXT;
BEGIN
  v_sql := pg_get_functiondef('public.late_cancel_ride(date, text)'::regprocedure);
  EXECUTE replace(v_sql, 'with no strike', 'it costs no points');
  v_sql := pg_get_functiondef('public.appeal_strike(uuid, text)'::regprocedure);
  EXECUTE replace(v_sql, 'This strike can''''t be appealed', 'This can''''t be appealed');
END $$;

COMMIT;
