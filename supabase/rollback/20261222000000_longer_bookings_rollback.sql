-- Undoes 20261222000000_longer_bookings.sql: booking goes back to one day at a
-- time. Days already booked stay. Semester and break dates, booking records
-- and the two new columns are kept, so nothing entered is lost; to remove them:
--   ALTER TABLE public.weekly_schedules DROP COLUMN booking_id, DROP COLUMN by_hand;
--   DROP TABLE public.ride_bookings, public.semesters, public.term_breaks, public.ride_reminders, public.ride_checks;
BEGIN;
DROP TRIGGER IF EXISTS weekly_schedules_z_by_hand ON public.weekly_schedules;
DROP TRIGGER IF EXISTS term_breaks_settle ON public.term_breaks;
DROP TRIGGER IF EXISTS semesters_check ON public.semesters;
DROP TRIGGER IF EXISTS semesters_move_end ON public.semesters;

CREATE OR REPLACE FUNCTION public.is_day_off(p_student UUID, p_date DATE)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.ride_skips WHERE student_id = p_student AND skip_date = p_date)
    OR EXISTS (SELECT 1 FROM public.seat_pauses WHERE student_id = p_student AND p_date BETWEEN start_date AND end_date)
$$;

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

DROP FUNCTION IF EXISTS public.book_rides(TEXT, DATE, JSONB, BOOLEAN, BOOLEAN), public.change_rides(DATE, JSONB), public.answer_still_riding(BOOLEAN),
  public.cancel_rides(DATE, INTEGER, UUID), public.repeat_run_fix(UUID, DATE, UUID, UUID), public.full_runs(DATE, DATE), public.week_outlook(DATE),
  public.my_missed_rides(), public.missed_riders(), public.clear_missed_flag(UUID), public.missed_since(UUID, DATE),
  public.weekly_schedules_by_hand(), public.term_breaks_settle(), public.semesters_check(), public.semesters_move_end(),
  public.drop_ride_day(UUID, DATE), public.settle_ride_day(UUID, DATE), public.check_ride_day(UUID, INTEGER, JSONB),
  public.write_ride_day(UUID, DATE, JSONB, UUID, BOOLEAN), public.same_ride_day(public.weekly_schedules, JSONB), public.trim_bookings(UUID, DATE, DATE, UUID),
  public.students_on_break(DATE), public.day_off_reason(UUID, DATE), public.break_for(UUID, DATE);
NOTIFY pgrst, 'reload schema';
COMMIT;
