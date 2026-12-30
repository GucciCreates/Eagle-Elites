-- ---------------------------------------------------------------------------
-- Payments in the office: check what students sent, record what came in by hand,
-- a student's own fee, and who still holds cash.
--
--   A month is counted once: accepting a receipt for a month that is already
--   paid is refused (before, it was marked accepted and the money was lost), a
--   bank number can be used once, and a second tap on "record" does nothing.
--   Only accounts staff and owners see and change payments.
--
-- Needs 20270103000000_phone_alerts.sql. Changes no amount. Cash accepted before
-- this counts as handed in. Safe to re-run.
-- Undo: supabase/rollback/20270107000000_office_payments_rollback.sql
-- ---------------------------------------------------------------------------
BEGIN;

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS own_fee INTEGER;
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_own_fee_range;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_own_fee_range CHECK (own_fee BETWEEN 1 AND 1000000);

ALTER TABLE public.fee_payments
  ADD COLUMN IF NOT EXISTS method TEXT,
  ADD COLUMN IF NOT EXISTS paid_to TEXT,
  ADD COLUMN IF NOT EXISTS bank_number TEXT,
  ADD COLUMN IF NOT EXISTS handed_in_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS handed_in_by UUID;
UPDATE public.fee_payments f SET
  method = CASE r.method WHEN 'cash' THEN 'cash' ELSE 'bank' END,
  paid_to = r.paid_to,
  handed_in_at = CASE WHEN r.method = 'cash' THEN NOW() END
FROM public.fee_receipts r
WHERE f.method IS NULL AND r.student_id = f.student_id AND r.fee_month = f.fee_month AND r.status = 'accepted';
ALTER TABLE public.fee_payments DROP CONSTRAINT IF EXISTS fee_payments_how;
-- No method: recorded before this, or by an import.
ALTER TABLE public.fee_payments ADD CONSTRAINT fee_payments_how CHECK (
  method IS NULL OR (method = 'bank' AND paid_to IS NULL) OR (method = 'cash' AND paid_to IS NOT NULL AND bank_number IS NULL));

-- "FT 12-34" and "ft1234" are the same number.
CREATE OR REPLACE FUNCTION public.plain_number(p_text TEXT)
RETURNS TEXT LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT NULLIF(upper(regexp_replace(p_text, '[^A-Za-z0-9]', '', 'g')), '')
$$;
CREATE UNIQUE INDEX IF NOT EXISTS fee_payments_bank_number_once ON public.fee_payments (public.plain_number(bank_number));

DROP POLICY IF EXISTS "Staff area: finance read" ON public.fee_payments;
CREATE POLICY "Staff area: finance read" ON public.fee_payments AS RESTRICTIVE FOR SELECT TO authenticated
  USING (student_id = auth.uid() OR public.admin_may('finance'));

CREATE OR REPLACE FUNCTION public.must_run_finance()
RETURNS VOID LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_privileged() OR NOT public.admin_may('finance') THEN
    RAISE EXCEPTION 'Only accounts staff and owners can open payments.' USING ERRCODE = 'insufficient_privilege';
  END IF;
END;
$$;

-- What a student pays a month: their own fee, or the university's.
CREATE OR REPLACE FUNCTION public.student_fee(p_student UUID)
RETURNS INTEGER LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(p.own_fee, (NULLIF(r.price, 0) + CASE WHEN p.wants_ac THEN 500 ELSE 0 END)::INTEGER)
  FROM public.profiles p LEFT JOIN public.routes r ON r.id = p.route_id WHERE p.id = p_student
$$;

-- Students can't set their own fee; for someone who rides, only accounts can.
CREATE OR REPLACE FUNCTION public.profiles_own_fee_guard()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_privileged() THEN
    NEW.own_fee := CASE WHEN TG_OP = 'UPDATE' THEN OLD.own_fee END;
  ELSIF TG_OP = 'UPDATE' AND OLD.status = 'active' AND NEW.own_fee IS DISTINCT FROM OLD.own_fee AND NOT public.admin_may('finance') THEN
    RAISE EXCEPTION 'Only accounts staff and owners can change fees.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS profiles_own_fee_guard ON public.profiles;
CREATE TRIGGER profiles_own_fee_guard BEFORE INSERT OR UPDATE OF own_fee ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.profiles_own_fee_guard();

-- As in 20261221000000_cnic_and_own_fee_dates.sql, with the student's own fee.
CREATE OR REPLACE FUNCTION public.add_fee_payment(p_student UUID, p_amount NUMERIC, p_by UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_due DATE;
BEGIN
  SELECT COALESCE(fee_due_date, public.pk_today()) INTO v_due FROM public.profiles WHERE id = p_student AND role = 'student';
  IF v_due IS NULL THEN RAISE EXCEPTION 'That student no longer exists.' USING ERRCODE = 'check_violation'; END IF;
  INSERT INTO public.fee_payments (student_id, fee_month, amount, recorded_by, paid_on, period_start)
  VALUES (p_student, date_trunc('month', v_due::TIMESTAMP)::DATE, COALESCE(p_amount, public.student_fee(p_student), 0), p_by, public.pk_today(), v_due)
  ON CONFLICT (student_id, fee_month) DO NOTHING;
END;
$$;

-- Accepting a receipt records its month, or is refused when that month is paid.
CREATE OR REPLACE FUNCTION public.fee_receipt_accepted()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.fee_payments (student_id, fee_month, amount, recorded_by, paid_on, method, paid_to, bank_number)
  VALUES (NEW.student_id, NEW.fee_month, NEW.amount_pkr, auth.uid(), COALESCE(NEW.paid_on, (NEW.created_at AT TIME ZONE 'Asia/Karachi')::DATE),
    CASE NEW.method WHEN 'cash' THEN 'cash' ELSE 'bank' END, NEW.paid_to, NEW.transaction_id)
  ON CONFLICT (student_id, fee_month) DO NOTHING;
  IF NOT FOUND THEN
    RAISE EXCEPTION '% is already paid. Send this one back.', to_char(NEW.fee_month, 'FMMonth') USING ERRCODE = 'check_violation';
  END IF;
  RETURN NULL;
END;
$$;

-- Whose payment already has this bank number, or nothing.
CREATE OR REPLACE FUNCTION public.bank_number_used(p_number TEXT, p_receipt UUID DEFAULT NULL)
RETURNS TEXT LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT who FROM (
    SELECT COALESCE(p.full_name, f.student_name) || ', ' || to_char(f.fee_month, 'FMMonth') AS who
    FROM public.fee_payments f LEFT JOIN public.profiles p ON p.id = f.student_id
    WHERE public.plain_number(f.bank_number) = public.plain_number(p_number)
    UNION ALL
    SELECT p.full_name || ', ' || to_char(r.fee_month, 'FMMonth') FROM public.fee_receipts r JOIN public.profiles p ON p.id = r.student_id
    WHERE r.status <> 'rejected' AND r.id IS DISTINCT FROM p_receipt AND public.plain_number(r.transaction_id) = public.plain_number(p_number)
  ) x LIMIT 1
$$;

CREATE OR REPLACE FUNCTION public.must_be_new_number(p_number TEXT, p_receipt UUID DEFAULT NULL)
RETURNS VOID LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_who TEXT;
BEGIN
  IF p_number IS NULL THEN RETURN; END IF;
  IF char_length(p_number) > 64 OR COALESCE(char_length(public.plain_number(p_number)), 0) < 4 THEN
    RAISE EXCEPTION 'Check the bank number. It has at least 4 letters or digits.' USING ERRCODE = 'check_violation';
  END IF;
  v_who := public.bank_number_used(p_number, p_receipt);
  IF v_who IS NOT NULL THEN
    RAISE EXCEPTION 'This bank number is already used: %. It can’t be counted twice.', v_who USING ERRCODE = 'check_violation';
  END IF;
END;
$$;

-- ---------------------------------------------------------------------------
-- What the Payments page shows
-- ---------------------------------------------------------------------------
-- Receipts waiting to be checked whose picture was already sent with another
-- one: {"receipt id": "Hira Shah, November"}. Quiet when the photo store can't be read.
CREATE OR REPLACE FUNCTION public.same_receipt_pictures()
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v JSONB;
BEGIN
  WITH live AS (
    SELECT r.id, r.status, r.created_at, p.full_name || ', ' || to_char(r.fee_month, 'FMMonth') AS who, o.metadata ->> 'eTag' AS mark
    FROM public.fee_receipts r JOIN public.profiles p ON p.id = r.student_id
    JOIN storage.objects o ON o.bucket_id = 'fee-receipts' AND o.name = r.proof_path
    WHERE r.status <> 'rejected' AND o.metadata ->> 'eTag' IS NOT NULL
  )
  SELECT jsonb_object_agg(a.id, (SELECT b.who FROM live b WHERE b.mark = a.mark AND b.id <> a.id ORDER BY b.created_at LIMIT 1)) INTO v
  FROM live a WHERE a.status = 'pending' AND EXISTS (SELECT 1 FROM live b WHERE b.mark = a.mark AND b.id <> a.id);
  RETURN COALESCE(v, '{}');
EXCEPTION WHEN undefined_table OR undefined_column OR invalid_schema_name OR insufficient_privilege THEN
  RETURN '{}';
END;
$$;

CREATE OR REPLACE FUNCTION public.office_payments()
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_same JSONB;
BEGIN
  PERFORM public.must_run_finance();
  v_same := public.same_receipt_pictures();
  RETURN jsonb_build_object(
    'students', (SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'id', p.id, 'name', p.full_name, 'phone', p.phone, 'university', p.institution, 'fee', public.student_fee(p.id), 'own_fee', p.own_fee,
        'fee_status', p.fee_status, 'fee_start_date', p.fee_start_date, 'fee_due_date', p.fee_due_date, 'fee_extended_until', p.fee_extended_until) ORDER BY p.full_name), '[]')
      FROM public.profiles p WHERE p.role = 'student' AND p.status = 'active'),
    'waiting', (SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'id', r.id, 'student', r.student_id, 'name', p.full_name, 'fee', public.student_fee(p.id), 'month', r.fee_month, 'amount', r.amount_pkr, 'method', r.method,
        'paid_to', r.paid_to, 'paid_on', r.paid_on, 'number', r.transaction_id, 'picture', r.proof_path, 'sent_at', r.created_at, 'same', v_same ->> r.id::TEXT,
        'paid', EXISTS (SELECT 1 FROM public.fee_payments f WHERE f.student_id = r.student_id AND f.fee_month = r.fee_month)) ORDER BY r.created_at), '[]')
      FROM public.fee_receipts r JOIN public.profiles p ON p.id = r.student_id WHERE r.status = 'pending'),
    'cash', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', f.id, 'name', COALESCE(p.full_name, f.student_name), 'amount', f.amount, 'paid_to', f.paid_to, 'paid_on', f.paid_on) ORDER BY f.paid_on, f.recorded_at), '[]')
      FROM public.fee_payments f LEFT JOIN public.profiles p ON p.id = f.student_id WHERE f.method = 'cash' AND f.handed_in_at IS NULL),
    'takers', (SELECT COALESCE(jsonb_agg(DISTINCT paid_to), '[]') FROM public.fee_payments WHERE method = 'cash'));
END;
$$;

-- ---------------------------------------------------------------------------
-- What the office does there
-- ---------------------------------------------------------------------------
-- Accept what a student sent (the office may correct the amount and who took the
-- cash, and note the bank number), or send it back with the reason. The student
-- gets the alert from 20270103000000_phone_alerts.sql.
CREATE OR REPLACE FUNCTION public.check_payment(p_id UUID, p_ok BOOLEAN, p_amount INTEGER DEFAULT NULL, p_paid_to TEXT DEFAULT NULL, p_number TEXT DEFAULT NULL, p_note TEXT DEFAULT NULL)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r public.fee_receipts%ROWTYPE; v_number TEXT := NULLIF(btrim(p_number), ''); v_to TEXT := NULLIF(btrim(p_paid_to), '');
BEGIN
  PERFORM public.must_run_finance();
  PERFORM pg_advisory_xact_lock(hashtext('fee_payments'));
  SELECT * INTO r FROM public.fee_receipts WHERE id = p_id FOR UPDATE;
  IF r.id IS NULL OR r.status <> 'pending' THEN
    RAISE EXCEPTION 'This payment is already checked.' USING ERRCODE = 'check_violation';
  END IF;
  IF NOT p_ok THEN
    IF char_length(COALESCE(btrim(p_note), '')) NOT BETWEEN 3 AND 300 THEN
      RAISE EXCEPTION 'Say what is wrong with it.' USING ERRCODE = 'check_violation';
    END IF;
    UPDATE public.fee_receipts SET status = 'rejected', review_note = btrim(p_note), reviewed_by = auth.uid(), reviewed_at = NOW() WHERE id = p_id;
    RETURN;
  END IF;
  IF COALESCE(p_amount, r.amount_pkr) NOT BETWEEN 1 AND 1000000 THEN
    RAISE EXCEPTION 'Write the amount in rupees.' USING ERRCODE = 'check_violation';
  END IF;
  v_to := CASE WHEN r.method = 'cash' THEN COALESCE(v_to, r.paid_to) END;
  IF char_length(v_to) NOT BETWEEN 2 AND 80 THEN RAISE EXCEPTION 'Write who took the cash.' USING ERRCODE = 'check_violation'; END IF;
  v_number := CASE WHEN r.method = 'online' THEN COALESCE(v_number, r.transaction_id) END;
  PERFORM public.must_be_new_number(v_number, p_id);
  UPDATE public.fee_receipts SET status = 'accepted', amount_pkr = COALESCE(p_amount, amount_pkr), paid_to = v_to, transaction_id = v_number,
    review_note = NULL, reviewed_by = auth.uid(), reviewed_at = NOW() WHERE id = p_id;
END;
$$;

-- Money the office got without the student sending it in the app. p_month is the
-- month shown on the screen, so a second tap can't pay the next one.
CREATE OR REPLACE FUNCTION public.record_payment(p_student UUID, p_month DATE, p_amount INTEGER, p_paid_to TEXT, p_paid_on DATE, p_number TEXT DEFAULT NULL)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_name TEXT; v_due DATE; v_to TEXT := NULLIF(btrim(p_paid_to), ''); v_number TEXT := NULLIF(btrim(p_number), '');
  v_month DATE := date_trunc('month', p_month::TIMESTAMP)::DATE; v_id UUID;
BEGIN
  PERFORM public.must_run_finance();
  PERFORM pg_advisory_xact_lock(hashtext('fee_payments'));
  SELECT full_name, COALESCE(fee_due_date, public.pk_today()) INTO v_name, v_due FROM public.profiles WHERE id = p_student AND role = 'student' AND status = 'active' FOR UPDATE;
  IF v_due IS NULL THEN RAISE EXCEPTION 'That student is no longer on the list.' USING ERRCODE = 'check_violation'; END IF;
  IF p_amount IS NULL OR p_amount NOT BETWEEN 1 AND 1000000 THEN
    RAISE EXCEPTION 'Write the amount in rupees.' USING ERRCODE = 'check_violation';
  ELSIF p_paid_on IS NULL OR p_paid_on > public.pk_today() OR p_paid_on < public.pk_today() - 366 THEN
    RAISE EXCEPTION 'Check the day it was paid.' USING ERRCODE = 'check_violation';
  ELSIF char_length(v_to) NOT BETWEEN 2 AND 80 THEN
    RAISE EXCEPTION 'Write who took the cash.' USING ERRCODE = 'check_violation';
  ELSIF v_month IS NULL OR EXISTS (SELECT 1 FROM public.fee_payments WHERE student_id = p_student AND fee_month = v_month) OR v_month < date_trunc('month', v_due::TIMESTAMP)::DATE THEN
    RAISE EXCEPTION '% is already paid for %.', v_name, to_char(p_month, 'FMMonth') USING ERRCODE = 'check_violation';
  ELSIF EXISTS (SELECT 1 FROM public.fee_receipts WHERE student_id = p_student AND fee_month = v_month AND status = 'pending') THEN
    RAISE EXCEPTION '% already sent a payment for %. Check that one.', v_name, to_char(p_month, 'FMMonth') USING ERRCODE = 'check_violation';
  END IF;
  IF v_to IS NOT NULL THEN v_number := NULL; END IF;
  PERFORM public.must_be_new_number(v_number);
  INSERT INTO public.fee_payments (student_id, fee_month, amount, recorded_by, paid_on, method, paid_to, bank_number)
  VALUES (p_student, v_month, p_amount, auth.uid(), p_paid_on, CASE WHEN v_to IS NULL THEN 'bank' ELSE 'cash' END, v_to, v_number) RETURNING id INTO v_id;
  PERFORM public.queue_message(p_student, 'payment_recorded', 'Payment recorded', 'The office has your PKR ' || to_char(p_amount, 'FM999,999,990') || ' for ' || to_char(v_month, 'FMMonth') || '.', '/dashboard#fees', 'payment_recorded:' || v_id);
END;
$$;

-- Recorded or accepted by mistake: the month is unpaid again and the student is told.
CREATE OR REPLACE FUNCTION public.remove_payment(p_id UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE f public.fee_payments%ROWTYPE;
BEGIN
  PERFORM public.must_run_finance();
  PERFORM pg_advisory_xact_lock(hashtext('fee_payments'));
  DELETE FROM public.fee_payments WHERE id = p_id AND student_id IS NOT NULL RETURNING * INTO f;
  IF f.id IS NULL THEN RAISE EXCEPTION 'That payment is no longer on the list.' USING ERRCODE = 'check_violation'; END IF;
  UPDATE public.fee_receipts SET status = 'rejected', review_note = 'The office took this payment back. Please ask them.', reviewed_by = auth.uid(), reviewed_at = NOW()
  WHERE student_id = f.student_id AND fee_month = f.fee_month AND status = 'accepted';
  IF NOT FOUND THEN
    PERFORM public.queue_message(f.student_id, 'payment_recorded', 'Payment taken back', 'The office took back PKR ' || to_char(f.amount, 'FM999,999,990') || ' for ' || to_char(f.fee_month, 'FMMonth') || '. Please ask them.', '/dashboard#fees', 'payment_removed:' || f.id);
  END IF;
  INSERT INTO public.admin_activity_log (admin_id, action, details) VALUES (auth.uid(), 'Removed a payment', to_jsonb(f));
END;
$$;

-- Someone handed the office the cash they held: exactly the payments on screen.
CREATE OR REPLACE FUNCTION public.hand_in_cash(p_ids UUID[])
RETURNS NUMERIC LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_total NUMERIC; v_who TEXT;
BEGIN
  PERFORM public.must_run_finance();
  WITH done AS (
    UPDATE public.fee_payments SET handed_in_at = NOW(), handed_in_by = auth.uid()
    WHERE id = ANY (p_ids) AND method = 'cash' AND handed_in_at IS NULL RETURNING amount, paid_to)
  SELECT SUM(amount), MIN(paid_to) INTO v_total, v_who FROM done;
  IF v_total IS NULL THEN RAISE EXCEPTION 'This cash is already handed in.' USING ERRCODE = 'check_violation'; END IF;
  INSERT INTO public.admin_activity_log (admin_id, action, details) VALUES (auth.uid(), 'Cash handed in', jsonb_build_object('from', v_who, 'amount', v_total, 'payments', p_ids));
  RETURN v_total;
END;
$$;

-- A student's own monthly fee, for example for a brother or sister. Empty: the usual one.
CREATE OR REPLACE FUNCTION public.set_student_fee(p_student UUID, p_fee INTEGER)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_old INTEGER;
BEGIN
  PERFORM public.must_run_finance();
  IF p_fee NOT BETWEEN 1 AND 1000000 THEN RAISE EXCEPTION 'Write the fee in rupees.' USING ERRCODE = 'check_violation'; END IF;
  SELECT own_fee INTO v_old FROM public.profiles WHERE id = p_student AND role = 'student' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'That student is no longer on the list.' USING ERRCODE = 'check_violation'; END IF;
  UPDATE public.profiles SET own_fee = p_fee WHERE id = p_student;
  INSERT INTO public.admin_activity_log (admin_id, action, details) VALUES (auth.uid(), 'Changed a monthly fee', jsonb_build_object('student_id', p_student, 'from', v_old, 'to', p_fee));
END;
$$;

-- Once a day for each student, and only who still has something to pay and send.
CREATE OR REPLACE FUNCTION public.remind_fees(p_students UUID[])
RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_count INTEGER;
BEGIN
  PERFORM public.must_run_finance();
  INSERT INTO public.inbox_messages (user_id, kind, title, body, url, dedupe_key)
  SELECT p.id, 'fee_reminder', 'Your monthly fee is due', 'Please pay it and send the receipt in the app. Already paid? Tell the office.', '/dashboard#fees', 'fee_reminder:' || p.id || ':' || public.pk_today()
  FROM public.profiles p
  WHERE p.id = ANY (p_students) AND p.role = 'student' AND p.status = 'active' AND p.fee_due_date <= public.pk_today()
  ON CONFLICT (dedupe_key) DO NOTHING;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

DO $$
DECLARE f TEXT;
BEGIN
  FOREACH f IN ARRAY ARRAY['must_run_finance()', 'student_fee(uuid)', 'profiles_own_fee_guard()', 'add_fee_payment(uuid, numeric, uuid)', 'fee_receipt_accepted()',
    'bank_number_used(text, uuid)', 'must_be_new_number(text, uuid)', 'same_receipt_pictures()'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon, authenticated', f);
  END LOOP;
  FOREACH f IN ARRAY ARRAY['office_payments()', 'check_payment(uuid, boolean, integer, text, text, text)', 'record_payment(uuid, date, integer, text, date, text)',
    'remove_payment(uuid)', 'hand_in_cash(uuid[])', 'set_student_fee(uuid, integer)', 'remind_fees(uuid[])'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated', f);
  END LOOP;
END $$;

COMMIT;
