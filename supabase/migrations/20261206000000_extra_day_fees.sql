-- ---------------------------------------------------------------------------
-- Extra-day fees. The office sometimes charges for an extra day and sometimes
-- doesn't, so the fee is set per request by staff (empty = no fee). There is
-- no fixed price: the app never picks an amount. Staff mark the fee paid.
-- Students can see their fee but never change it.
-- Re-runnable. Undo: supabase/rollback/20261206000000_extra_day_fees_rollback.sql
-- ---------------------------------------------------------------------------

ALTER TABLE public.extra_ride_requests
  ADD COLUMN IF NOT EXISTS fee NUMERIC(10, 2),
  ADD COLUMN IF NOT EXISTS fee_paid_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS fee_paid_by UUID REFERENCES public.admin_users(id) ON DELETE SET NULL;

ALTER TABLE public.extra_ride_requests DROP CONSTRAINT IF EXISTS extra_ride_requests_fee_valid;
ALTER TABLE public.extra_ride_requests
  ADD CONSTRAINT extra_ride_requests_fee_valid
  CHECK ((fee IS NULL OR (fee > 0 AND fee <= 100000)) AND (fee_paid_at IS NULL OR fee IS NOT NULL));

CREATE INDEX IF NOT EXISTS extra_ride_requests_unpaid_idx
  ON public.extra_ride_requests (ride_date)
  WHERE fee IS NOT NULL AND fee_paid_at IS NULL AND status = 'given';

-- Same rules as before, plus: students can't set or change the fee or its
-- payment; staff get who-marked-it-paid stamped.
CREATE OR REPLACE FUNCTION public.extra_ride_requests_guard()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_today DATE := (NOW() AT TIME ZONE 'Asia/Karachi')::DATE;
BEGIN
  -- Staff, or the seat swap (it runs while a student marks a day off).
  IF public.is_privileged() OR current_setting('ee.seat_swap', true) = 'on' THEN
    IF TG_OP = 'UPDATE' AND NEW.status IS DISTINCT FROM OLD.status THEN NEW.decided_at := NOW(); END IF;
    IF NEW.fee IS NULL THEN
      NEW.fee_paid_at := NULL;
    END IF;
    IF NEW.fee_paid_at IS NULL THEN
      NEW.fee_paid_by := NULL;
    ELSIF TG_OP = 'INSERT' OR OLD.fee_paid_at IS NULL THEN
      NEW.fee_paid_by := auth.uid();
    ELSE
      NEW.fee_paid_by := OLD.fee_paid_by;
    END IF;
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.ride_date <= v_today OR NEW.ride_date > v_today + 14 THEN
      RAISE EXCEPTION 'Ask for a day from tomorrow up to two weeks ahead.' USING ERRCODE = 'check_violation';
    END IF;
    NEW.status := 'waiting';
    NEW.decided_at := NULL;
    NEW.created_at := NOW();
    NEW.fee := NULL;
    NEW.fee_paid_at := NULL;
    NEW.fee_paid_by := NULL;
    RETURN NEW;
  END IF;
  -- UPDATE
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
  NEW.fee := OLD.fee;
  NEW.fee_paid_at := OLD.fee_paid_at;
  NEW.fee_paid_by := OLD.fee_paid_by;
  -- Asking again puts the student at the back of the line.
  NEW.created_at := CASE WHEN NEW.status = 'waiting' THEN NOW() ELSE OLD.created_at END;
  RETURN NEW;
END;
$$;
