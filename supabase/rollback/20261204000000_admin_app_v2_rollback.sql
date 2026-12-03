-- Rollback for 20261204000000_admin_app_v2.sql.
-- Restores the "not riding" guard. Removes strikes, appeals, private admin settings and the pickup-time
-- columns (their values are lost). Seat pauses created automatically are kept.
-- The added operations setting keys are left in place (they do nothing).
BEGIN;

DROP TRIGGER IF EXISTS daily_assignments_strikes ON public.daily_assignments;
DROP TRIGGER IF EXISTS daily_assignments_pickup_times ON public.daily_assignments;
DROP FUNCTION IF EXISTS public.daily_assignments_strikes();
DROP FUNCTION IF EXISTS public.daily_assignments_pickup_times();
DROP FUNCTION IF EXISTS public.late_cancel_ride(DATE, TEXT);
DROP FUNCTION IF EXISTS public.appeal_strike(UUID, TEXT);
DROP FUNCTION IF EXISTS public.student_strike_points(UUID, DATE);
DROP FUNCTION IF EXISTS public.van_was_late(UUID, DATE, TIMESTAMPTZ);
DROP FUNCTION IF EXISTS public.trip_stamp_time(TIMESTAMPTZ, DATE);
DROP FUNCTION IF EXISTS public.record_late_cancel(UUID, DATE, TEXT);

-- The trip guard as it was in 20261023030000_operations_finance.sql.
CREATE OR REPLACE FUNCTION public.daily_assignments_guard_update()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF public.is_privileged() THEN RETURN NEW; END IF;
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

-- The "not riding" guard as it was in 20261127040000_admin_operations.sql.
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
DROP TABLE IF EXISTS public.student_strikes;
DROP TABLE IF EXISTS public.admin_private_settings;

ALTER TABLE public.daily_assignments
  DROP CONSTRAINT IF EXISTS daily_assignments_late_cancel_reason_len,
  DROP COLUMN IF EXISTS late_cancel_reason,
  DROP COLUMN IF EXISTS picked_up_at,
  DROP COLUMN IF EXISTS driver_arrived_at;

COMMIT;
