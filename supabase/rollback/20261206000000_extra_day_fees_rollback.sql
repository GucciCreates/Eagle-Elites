-- Undo 20261206000000_extra_day_fees.sql. Removes the fee columns (and any
-- fees recorded in them), then restores the earlier guard.
DROP INDEX IF EXISTS public.extra_ride_requests_unpaid_idx;
ALTER TABLE public.extra_ride_requests DROP CONSTRAINT IF EXISTS extra_ride_requests_fee_valid;
ALTER TABLE public.extra_ride_requests
  DROP COLUMN IF EXISTS fee_paid_by,
  DROP COLUMN IF EXISTS fee_paid_at,
  DROP COLUMN IF EXISTS fee;

CREATE OR REPLACE FUNCTION public.extra_ride_requests_guard()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_today DATE := (NOW() AT TIME ZONE 'Asia/Karachi')::DATE;
BEGIN
  IF public.is_privileged() OR current_setting('ee.seat_swap', true) = 'on' THEN
    IF TG_OP = 'UPDATE' AND NEW.status IS DISTINCT FROM OLD.status THEN NEW.decided_at := NOW(); END IF;
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.ride_date <= v_today OR NEW.ride_date > v_today + 14 THEN
      RAISE EXCEPTION 'Ask for a day from tomorrow up to two weeks ahead.' USING ERRCODE = 'check_violation';
    END IF;
    NEW.status := 'waiting';
    NEW.decided_at := NULL;
    NEW.created_at := NOW();
    RETURN NEW;
  END IF;
  IF OLD.ride_date <= v_today THEN
    RAISE EXCEPTION 'This day has passed.' USING ERRCODE = 'check_violation';
  END IF;
  IF NOT ((OLD.status = 'waiting' AND NEW.status = 'cancelled') OR (OLD.status = 'cancelled' AND NEW.status = 'waiting')) THEN
    RAISE EXCEPTION 'Only a waiting request can be withdrawn.' USING ERRCODE = 'check_violation';
  END IF;
  NEW.id := OLD.id;
  NEW.student_id := OLD.student_id;
  NEW.ride_date := OLD.ride_date;
  NEW.decided_at := OLD.decided_at;
  NEW.created_at := CASE WHEN NEW.status = 'waiting' THEN NOW() ELSE OLD.created_at END;
  RETURN NEW;
END;
$$;
