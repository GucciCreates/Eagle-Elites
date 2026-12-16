-- Undoes 20261217000000_fees_and_roles.sql: no monthly reset, the old payment
-- recording (route price, UTC month, overwrites) and operations staff can
-- read receipts again. Students' own help messages: back to how they were. Recorded payments and fee statuses are kept.
BEGIN;
DROP FUNCTION IF EXISTS public.roll_fee_month();
DELETE FROM public.app_settings WHERE key = 'fee_rollover';
CREATE OR REPLACE FUNCTION public.record_profile_fee_payment()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  route_price NUMERIC(12, 2);
BEGIN
  IF NEW.fee_status = 'paid' AND NEW.role = 'student' THEN
    SELECT COALESCE(r.price, 0) INTO route_price
    FROM public.routes r WHERE r.id = NEW.route_id;
    INSERT INTO public.fee_payments(student_id, fee_month, amount, recorded_by)
    VALUES (NEW.id, date_trunc('month', CURRENT_DATE)::date, COALESCE(route_price, 0), auth.uid())
    ON CONFLICT (student_id, fee_month) DO UPDATE
      SET amount = EXCLUDED.amount, recorded_at = NOW(), recorded_by = EXCLUDED.recorded_by;
  END IF;
  RETURN NEW;
END;
$$;
DROP FUNCTION IF EXISTS public.pk_month(TIMESTAMPTZ);
DO $$ BEGIN
  IF to_regclass('public.fee_receipts') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Staff area: finance" ON public.fee_receipts;
  END IF;
  IF to_regclass('public.help_messages') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Students read own help messages and replies" ON public.help_messages;
  END IF;
END $$;
COMMIT;
