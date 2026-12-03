-- Rollback for 20261204000000_admin_app_v2.sql.
-- Removes strikes, appeals, private admin settings and the pickup-time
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
DROP TABLE IF EXISTS public.student_strikes;
DROP TABLE IF EXISTS public.admin_private_settings;

ALTER TABLE public.daily_assignments
  DROP CONSTRAINT IF EXISTS daily_assignments_late_cancel_reason_len,
  DROP COLUMN IF EXISTS late_cancel_reason,
  DROP COLUMN IF EXISTS picked_up_at,
  DROP COLUMN IF EXISTS driver_arrived_at;

COMMIT;
