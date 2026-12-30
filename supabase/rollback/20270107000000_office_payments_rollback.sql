-- Undo 20270107000000_office_payments.sql. Loses students' own fees, bank numbers,
-- and which cash was handed in. The payments themselves stay.
BEGIN;

DROP FUNCTION IF EXISTS public.remind_fees(UUID[]);
DROP FUNCTION IF EXISTS public.set_student_fee(UUID, INTEGER);
DROP FUNCTION IF EXISTS public.hand_in_cash(UUID[]);
DROP FUNCTION IF EXISTS public.remove_payment(UUID);
DROP FUNCTION IF EXISTS public.record_payment(UUID, DATE, INTEGER, TEXT, DATE, TEXT);
DROP FUNCTION IF EXISTS public.check_payment(UUID, BOOLEAN, INTEGER, TEXT, TEXT, TEXT);
DROP FUNCTION IF EXISTS public.office_payments();
DROP FUNCTION IF EXISTS public.same_receipt_pictures();
DROP FUNCTION IF EXISTS public.must_be_new_number(TEXT, UUID);
DROP FUNCTION IF EXISTS public.bank_number_used(TEXT, UUID);

CREATE OR REPLACE FUNCTION public.add_fee_payment(p_student UUID, p_amount NUMERIC, p_by UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_due DATE; v_amount NUMERIC := p_amount; v_paid_on DATE := public.pk_today(); r RECORD;
BEGIN
  SELECT COALESCE(fee_due_date, public.pk_today()) INTO v_due FROM public.profiles WHERE id = p_student AND role = 'student';
  IF v_due IS NULL THEN RAISE EXCEPTION 'That student no longer exists.' USING ERRCODE = 'check_violation'; END IF;
  IF v_amount IS NULL THEN
    SELECT COALESCE(rt.price, 0) + CASE WHEN p.wants_ac THEN 500 ELSE 0 END INTO v_amount
    FROM public.profiles p LEFT JOIN public.routes rt ON rt.id = p.route_id WHERE p.id = p_student;
  END IF;
  INSERT INTO public.fee_payments (student_id, fee_month, amount, recorded_by, paid_on, period_start)
  VALUES (p_student, date_trunc('month', v_due::TIMESTAMP)::DATE, COALESCE(v_amount, 0), p_by, v_paid_on, v_due)
  ON CONFLICT (student_id, fee_month) DO NOTHING;
END;
$$;

CREATE OR REPLACE FUNCTION public.fee_receipt_accepted()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.fee_payments (student_id, fee_month, amount, recorded_by, paid_on)
  VALUES (NEW.student_id, NEW.fee_month, NEW.amount_pkr, auth.uid(), COALESCE(NEW.paid_on, (NEW.created_at AT TIME ZONE 'Asia/Karachi')::DATE))
  ON CONFLICT (student_id, fee_month) DO NOTHING;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS profiles_own_fee_guard ON public.profiles;
DROP FUNCTION IF EXISTS public.profiles_own_fee_guard();
DROP FUNCTION IF EXISTS public.student_fee(UUID);
DROP FUNCTION IF EXISTS public.must_run_finance();
DROP POLICY IF EXISTS "Staff area: finance read" ON public.fee_payments;
DROP INDEX IF EXISTS public.fee_payments_bank_number_once;
DROP FUNCTION IF EXISTS public.plain_number(TEXT);
ALTER TABLE public.fee_payments DROP CONSTRAINT IF EXISTS fee_payments_how;
ALTER TABLE public.fee_payments DROP COLUMN IF EXISTS method, DROP COLUMN IF EXISTS paid_to, DROP COLUMN IF EXISTS bank_number, DROP COLUMN IF EXISTS handed_in_at, DROP COLUMN IF EXISTS handed_in_by;
ALTER TABLE public.profiles DROP COLUMN IF EXISTS own_fee;

COMMIT;
