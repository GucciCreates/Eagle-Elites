-- ---------------------------------------------------------------------------
-- Delete my account (both app stores ask for it).
--
-- 1. delete_my_account(): a logged-in student deletes their own account. It is
--    gone at once: the login, details, CNIC, guardian, rides and messages.
-- 2. erase_student(id): the same, for the office when someone asks by WhatsApp
--    or email. Run it here, in the SQL editor: select erase_student('<id>');
-- 3. What stays, for the company's accounts: the fees the office recorded, with
--    the name, and the receipts it had not checked yet, without the picture.
-- 4. The pictures are files, which SQL can't delete. deleted_accounts lists
--    whose files still have to go; /api/cron/tick removes them every day.
--
-- Adds one table, one column and two functions. Changes no existing row, and
-- works with the app version before it. Safe to re-run.
-- Undo: supabase/rollback/20270102000000_delete_account_rollback.sql
-- ---------------------------------------------------------------------------
BEGIN;

-- A payment belongs to a student, or carries the name of one who left.
ALTER TABLE public.fee_payments ADD COLUMN IF NOT EXISTS student_name TEXT;
ALTER TABLE public.fee_payments ALTER COLUMN student_id DROP NOT NULL;
ALTER TABLE public.fee_payments DROP CONSTRAINT IF EXISTS fee_payments_whose;
ALTER TABLE public.fee_payments ADD CONSTRAINT fee_payments_whose CHECK (student_id IS NOT NULL OR student_name IS NOT NULL);

CREATE TABLE IF NOT EXISTS public.deleted_accounts (
  -- The old account's id, which is also the name of its folder of files.
  id UUID PRIMARY KEY,
  -- Only when there are fees to remember.
  full_name TEXT,
  -- [{"fee_month", "amount", "method", "paid_to", "paid_on", "sent_on"}]
  unchecked_receipts JSONB NOT NULL DEFAULT '[]',
  deleted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  files_gone_at TIMESTAMPTZ
);
ALTER TABLE public.deleted_accounts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Finance read" ON public.deleted_accounts;
CREATE POLICY "Finance read" ON public.deleted_accounts FOR SELECT TO authenticated
  USING (public.is_privileged() AND public.admin_may('finance'));
REVOKE ALL ON public.deleted_accounts FROM anon, authenticated;
GRANT SELECT ON public.deleted_accounts TO authenticated;
GRANT ALL ON public.deleted_accounts TO service_role;

CREATE OR REPLACE FUNCTION public.erase_student(p_student UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_name TEXT;
  v_receipts JSONB;
  v_paid BOOLEAN;
  v_claims TEXT := COALESCE(current_setting('request.jwt.claims', true), '');
  v_sub TEXT := COALESCE(current_setting('request.jwt.claim.sub', true), '');
  v_table REGCLASS;
BEGIN
  IF p_student IS NULL THEN RAISE EXCEPTION 'Whose account?' USING ERRCODE = 'check_violation'; END IF;
  -- One at a time, so a second tap waits and then finds nothing left to do.
  PERFORM pg_advisory_xact_lock(hashtextextended(p_student::TEXT, 0));
  IF EXISTS (SELECT 1 FROM public.admin_users WHERE id = p_student)
     OR EXISTS (SELECT 1 FROM public.drivers WHERE id = p_student)
     OR EXISTS (SELECT 1 FROM public.profiles WHERE id = p_student AND role IS DISTINCT FROM 'student') THEN
    RAISE EXCEPTION 'Only a student account can be deleted here.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  SELECT full_name INTO v_name FROM public.profiles WHERE id = p_student FOR UPDATE;

  SELECT COALESCE(jsonb_agg(jsonb_build_object('fee_month', r.fee_month, 'amount', r.amount_pkr, 'method', r.method, 'paid_to', r.paid_to,
      'paid_on', r.paid_on, 'sent_on', (r.created_at AT TIME ZONE 'Asia/Karachi')::DATE) ORDER BY r.created_at), '[]')
    INTO v_receipts FROM public.fee_receipts r WHERE r.student_id = p_student AND r.status = 'pending';
  v_paid := EXISTS (SELECT 1 FROM public.fee_payments WHERE student_id = p_student);
  INSERT INTO public.deleted_accounts (id, full_name, unchecked_receipts)
  VALUES (p_student, CASE WHEN v_paid OR v_receipts <> '[]' THEN COALESCE(NULLIF(btrim(v_name), ''), 'No name') END, v_receipts)
  ON CONFLICT (id) DO NOTHING;
  UPDATE public.fee_payments SET student_name = COALESCE(NULLIF(btrim(v_name), ''), 'No name'), student_id = NULL WHERE student_id = p_student;

  -- Students can't remove an office pause or a past day themselves. Here those
  -- rules step aside, as they do for the office. It ends with this function.
  PERFORM set_config('request.jwt.claims', '{"role":"service_role"}', true), set_config('request.jwt.claim.sub', '', true);

  -- Every table with a student_id that points at a profile, also ones made
  -- outside these files. Rides go first: removing a skipped day would book it again.
  FOR v_table IN
    SELECT c.conrelid::REGCLASS
    FROM pg_constraint c
    JOIN pg_attribute a ON a.attrelid = c.conrelid AND c.conkey = ARRAY[a.attnum] AND a.attname = 'student_id'
    JOIN pg_class t ON t.oid = c.conrelid
    WHERE c.contype = 'f' AND c.confrelid = 'public.profiles'::REGCLASS
    ORDER BY array_position(ARRAY['run_riders', 'daily_assignments'], t.relname::TEXT) NULLS LAST, t.relname
  LOOP
    EXECUTE format('DELETE FROM %s WHERE student_id = $1', v_table) USING p_student;
  END LOOP;

  -- Tables that know the student only by their id or name.
  DELETE FROM public.inbox_messages WHERE user_id = p_student;
  DELETE FROM public.incidents WHERE reporter_id = p_student;
  UPDATE public.app_errors SET last_user = NULL WHERE last_user = p_student;
  UPDATE public.imports SET
    accounts = (SELECT COALESCE(jsonb_agg(x), '[]') FROM jsonb_array_elements(accounts) x WHERE x::TEXT NOT LIKE '%' || p_student || '%'),
    emails = (SELECT COALESCE(jsonb_agg(x), '[]') FROM jsonb_array_elements(emails) x WHERE x::TEXT NOT LIKE '%' || p_student || '%'),
    changes = CASE WHEN changes IS NOT NULL THEN (SELECT COALESCE(jsonb_agg(x), '[]') FROM jsonb_array_elements(changes) x WHERE x::TEXT NOT LIKE '%' || p_student || '%') END
  WHERE (accounts::TEXT || emails::TEXT || COALESCE(changes::TEXT, '')) LIKE '%' || p_student || '%';
  UPDATE public.admin_activity_log SET details = jsonb_set(details, '{student_ids}', (details -> 'student_ids') - p_student::TEXT)
  WHERE jsonb_typeof(details -> 'student_ids') = 'array' AND details -> 'student_ids' ? p_student::TEXT;
  -- The office's log keeps what was done, not to whom. Someone else with the same name keeps theirs.
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE full_name = v_name AND id <> p_student) THEN
    UPDATE public.admin_activity_log SET details = details || '{"student_name": "Deleted account"}' WHERE details ->> 'student_name' = v_name;
  END IF;

  DELETE FROM public.profiles WHERE id = p_student;
  DELETE FROM auth.users WHERE id = p_student;

  PERFORM set_config('request.jwt.claims', v_claims, true), set_config('request.jwt.claim.sub', v_sub, true);
END;
$$;

CREATE OR REPLACE FUNCTION public.delete_my_account()
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Please log in first.' USING ERRCODE = 'insufficient_privilege'; END IF;
  PERFORM public.erase_student(auth.uid());
END;
$$;

REVOKE ALL ON FUNCTION public.erase_student(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.erase_student(UUID) TO service_role;
REVOKE ALL ON FUNCTION public.delete_my_account() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_my_account() TO authenticated;

COMMIT;
