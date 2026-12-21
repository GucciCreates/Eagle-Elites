-- Follow-up to 20261227000000_qa_db_hardening.sql.
-- trim_bookings() now splits a booking that strictly encloses a newer one
-- (a week booked inside a semester) into a "before" half and an "after" half.
-- The student's ride days after the newer booking still pointed to the
-- "before" half, so when the office later moved the semester's end date
-- earlier, those days were never dropped. This version moves them onto the
-- "after" half as it is made.
-- Undo: supabase/rollback/20261228000000_split_booking_days_rollback.sql
BEGIN;

CREATE OR REPLACE FUNCTION public.trim_bookings(p_student UUID, p_from DATE, p_to DATE, p_keep UUID DEFAULT NULL)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  b RECORD;
  v_after UUID;
  v_was_on BOOLEAN := COALESCE(current_setting('ee.run_admin', true) = 'on', false);
BEGIN
  -- Split any booking that strictly encloses p_from..p_to into before and after halves.
  FOR b IN SELECT * FROM public.ride_bookings
    WHERE student_id = p_student AND id IS DISTINCT FROM p_keep AND starts_on < p_from AND ends_on > p_to
  LOOP
    INSERT INTO public.ride_bookings (student_id, kind, starts_on, ends_on, days, created_at)
    VALUES (b.student_id, b.kind, p_to + 1, b.ends_on, b.days, b.created_at)
    RETURNING id INTO v_after;
    UPDATE public.ride_bookings SET ends_on = p_from - 1 WHERE id = b.id;
    -- Days after the newer booking belong to the "after" half now.
    IF NOT v_was_on THEN PERFORM public.run_switch('run_admin', true); END IF;
    UPDATE public.weekly_schedules SET booking_id = v_after
    WHERE booking_id = b.id AND public.schedule_row_date(week_start, day_of_week) > p_to;
    IF NOT v_was_on THEN PERFORM public.run_switch('run_admin', false); END IF;
  END LOOP;

  DELETE FROM public.ride_bookings WHERE student_id = p_student AND id IS DISTINCT FROM p_keep AND starts_on >= p_from AND ends_on <= p_to;
  UPDATE public.ride_bookings SET ends_on = p_from - 1
  WHERE student_id = p_student AND id IS DISTINCT FROM p_keep AND starts_on < p_from AND ends_on BETWEEN p_from AND p_to;
  UPDATE public.ride_bookings SET starts_on = p_to + 1
  WHERE student_id = p_student AND id IS DISTINCT FROM p_keep AND starts_on BETWEEN p_from AND p_to AND ends_on > p_to;
END;
$$;

REVOKE ALL ON FUNCTION public.trim_bookings(UUID, DATE, DATE, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.trim_bookings(UUID, DATE, DATE, UUID) TO service_role;

-- Bookings already split before this update: move their later days across too.
DO $$
DECLARE v_was_on BOOLEAN := COALESCE(current_setting('ee.run_admin', true) = 'on', false);
BEGIN
  IF NOT v_was_on THEN PERFORM public.run_switch('run_admin', true); END IF;
  UPDATE public.weekly_schedules w SET booking_id = a.id
  FROM public.ride_bookings b
  JOIN public.ride_bookings a ON a.student_id = b.student_id AND a.kind = b.kind AND a.days = b.days
    AND a.created_at = b.created_at AND a.id <> b.id AND a.starts_on > b.ends_on
  WHERE w.booking_id = b.id AND public.schedule_row_date(w.week_start, w.day_of_week) >= a.starts_on
    AND public.schedule_row_date(w.week_start, w.day_of_week) <= a.ends_on;
  IF NOT v_was_on THEN PERFORM public.run_switch('run_admin', false); END IF;
END;
$$;

NOTIFY pgrst, 'reload schema';
COMMIT;
