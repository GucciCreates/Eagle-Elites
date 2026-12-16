-- Fees month by month.
--
-- 1. A new month starts unpaid. roll_fee_month() runs once per month (the fee
--    crons and the nightly plan call it; later calls that month do nothing):
--    it records advance receipts already accepted for the new month, moves
--    students still marked paid with nothing recorded for it back to unpaid,
--    and marks paid the ones who did pay ahead. The office's own changes later
--    in the month are left alone.
-- 2. A recorded payment is the monthly fee with AC (route price + 500), or the
--    accepted receipt's amount, for the month in Pakistan time. A payment
--    already recorded for that month is never overwritten.
-- 3. Fee receipts follow the other money tables: operations staff can't read
--    or decide them (accounts staff and owners can).
-- 4. Students can read their own help messages and the office's replies (the
--    Me tab shows them under the help form).
--
-- Re-runnable. Undo: supabase/rollback/20261217000000_fees_and_roles_rollback.sql
BEGIN;

CREATE OR REPLACE FUNCTION public.pk_month(p_at TIMESTAMPTZ DEFAULT NOW())
RETURNS DATE
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT date_trunc('month', (p_at AT TIME ZONE 'Asia/Karachi')::DATE)::DATE;
$$;

CREATE OR REPLACE FUNCTION public.record_profile_fee_payment()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  this_month DATE := public.pk_month();
  fee NUMERIC(12, 2);
BEGIN
  IF NEW.fee_status = 'paid' AND NEW.role = 'student' THEN
    SELECT r.amount_pkr INTO fee
    FROM public.fee_receipts r
    WHERE r.student_id = NEW.id AND r.fee_month = this_month AND r.status = 'accepted'
    ORDER BY r.reviewed_at DESC NULLS LAST
    LIMIT 1;
    IF fee IS NULL THEN
      SELECT COALESCE(rt.price, 0) + CASE WHEN COALESCE(NEW.wants_ac, FALSE) THEN 500 ELSE 0 END INTO fee
      FROM public.routes rt WHERE rt.id = NEW.route_id;
    END IF;
    INSERT INTO public.fee_payments (student_id, fee_month, amount, recorded_by)
    VALUES (NEW.id, this_month, COALESCE(fee, 0), auth.uid())
    ON CONFLICT (student_id, fee_month) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.roll_fee_month()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  this_month DATE := public.pk_month();
  done DATE;
  recorded INTEGER := 0;
  reset INTEGER := 0;
  marked INTEGER := 0;
BEGIN
  -- One at a time, once a month.
  PERFORM pg_advisory_xact_lock(hashtext('roll_fee_month'));
  SELECT (value ->> 'month')::DATE INTO done FROM public.app_settings WHERE key = 'fee_rollover';
  IF done IS NOT NULL AND done >= this_month THEN
    RETURN jsonb_build_object('month', this_month, 'already', TRUE);
  END IF;

  -- Receipts for this month accepted ahead of time count as paid.
  INSERT INTO public.fee_payments (student_id, fee_month, amount)
  SELECT DISTINCT ON (r.student_id) r.student_id, this_month, r.amount_pkr
  FROM public.fee_receipts r
  WHERE r.fee_month = this_month AND r.status = 'accepted'
  ORDER BY r.student_id, r.reviewed_at DESC NULLS LAST
  ON CONFLICT (student_id, fee_month) DO NOTHING;
  GET DIAGNOSTICS recorded = ROW_COUNT;

  UPDATE public.profiles p SET fee_status = 'unpaid'
  WHERE p.role = 'student' AND p.fee_status = 'paid'
    AND NOT EXISTS (SELECT 1 FROM public.fee_payments f WHERE f.student_id = p.id AND f.fee_month = this_month);
  GET DIAGNOSTICS reset = ROW_COUNT;

  UPDATE public.profiles p SET fee_status = 'paid'
  WHERE p.role = 'student' AND p.fee_status IS DISTINCT FROM 'paid'
    AND EXISTS (SELECT 1 FROM public.fee_payments f WHERE f.student_id = p.id AND f.fee_month = this_month);
  GET DIAGNOSTICS marked = ROW_COUNT;

  INSERT INTO public.app_settings (key, value) VALUES ('fee_rollover', jsonb_build_object('month', this_month))
  ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value;
  RETURN jsonb_build_object('month', this_month, 'recorded', recorded, 'reset', reset, 'marked', marked);
END;
$$;
REVOKE ALL ON FUNCTION public.roll_fee_month() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.roll_fee_month() TO service_role;

DO $$
BEGIN
  IF to_regclass('public.fee_receipts') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Staff area: finance" ON public.fee_receipts;
    CREATE POLICY "Staff area: finance" ON public.fee_receipts AS RESTRICTIVE FOR ALL TO authenticated
      USING (public.admin_may('finance')) WITH CHECK (public.admin_may('finance'));
  END IF;
END $$;

DO $$
BEGIN
  IF to_regclass('public.help_messages') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Students read own help messages and replies" ON public.help_messages;
    CREATE POLICY "Students read own help messages and replies" ON public.help_messages FOR SELECT TO authenticated
      USING (student_id = auth.uid());
  END IF;
END $$;

COMMIT;
