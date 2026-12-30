-- Undoes 20270101000000_student_rides.sql. The times the office set and every
-- student's choices are deleted. Go back to the app version before it first.
BEGIN;
DROP FUNCTION IF EXISTS public.save_ride_week(JSONB);
DROP FUNCTION IF EXISTS public.save_ride(DATE, BOOLEAN, UUID, UUID, UUID);
DROP FUNCTION IF EXISTS public.set_weekly_ride(UUID, INT, UUID, UUID, UUID, DATE);
DROP FUNCTION IF EXISTS public.check_ride_choice(UUID, UUID, UUID);
DROP FUNCTION IF EXISTS public.ride_after_deadline(TEXT, DATE, UUID, UUID);
DROP FUNCTION IF EXISTS public.ride_closes_at(TEXT, DATE);
DROP TABLE IF EXISTS public.day_rides, public.weekly_rides, public.ride_time_stops, public.ride_times;
DROP POLICY IF EXISTS "Everyone signed in reads holidays" ON public.holidays;
DELETE FROM public.app_settings WHERE key = 'rides';
-- Receipts sent with only a picture stay valid: NOT VALID checks new ones only.
ALTER TABLE public.fee_receipts DROP CONSTRAINT IF EXISTS fee_receipts_how_paid;
ALTER TABLE public.fee_receipts ADD CONSTRAINT fee_receipts_how_paid CHECK (
  (method = 'online' AND transaction_id IS NOT NULL AND paid_to IS NULL)
  OR (method = 'cash' AND transaction_id IS NULL AND paid_on IS NOT NULL
      AND paid_to IS NOT NULL AND char_length(btrim(paid_to)) BETWEEN 2 AND 80)
) NOT VALID;
COMMIT;
