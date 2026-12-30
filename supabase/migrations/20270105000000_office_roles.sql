-- ---------------------------------------------------------------------------
-- Office roles, enforced by the database and not only by the screens.
--
--   Settings: only an owner changes the bank account (and any setting not named
--     here). Operations and owners change the ride rules.
--   Approving: accounts staff can't change a student's status.
--   Pictures: receipts and payment proofs are for accounts and owners, passport
--     photos for operations and owners. A driver opens the photos of their own
--     riders, from yesterday on.
--   Reports: only an owner deletes incidents, help messages, strikes, leave and
--     extra ride requests. Operations can also clear app errors.
--
-- Students still see and send their own pictures and messages. The server's own
-- key and SQL run by the owner in Supabase are not limited.
-- Changes no existing row. Safe to re-run. Needs nothing after 20261230000000.
-- Undo: supabase/rollback/20270105000000_office_roles_rollback.sql
-- ---------------------------------------------------------------------------
BEGIN;

-- 1. Settings. admin_may('owner') is true for owners only.
CREATE OR REPLACE FUNCTION public.may_change_setting(p_key TEXT)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.admin_may(CASE WHEN p_key IN ('operations', 'rides') THEN 'operations' ELSE 'owner' END);
$$;
REVOKE ALL ON FUNCTION public.may_change_setting(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.may_change_setting(TEXT) TO authenticated, service_role;

DROP POLICY IF EXISTS "Staff area: settings insert" ON public.app_settings;
CREATE POLICY "Staff area: settings insert" ON public.app_settings AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (public.may_change_setting(key));
DROP POLICY IF EXISTS "Staff area: settings update" ON public.app_settings;
CREATE POLICY "Staff area: settings update" ON public.app_settings AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (public.may_change_setting(key)) WITH CHECK (public.may_change_setting(key));
DROP POLICY IF EXISTS "Staff area: settings delete" ON public.app_settings;
CREATE POLICY "Staff area: settings delete" ON public.app_settings AS RESTRICTIVE FOR DELETE TO authenticated
  USING (public.may_change_setting(key));

-- 2. Approving. Students have their own guard (profiles_guard_update).
CREATE OR REPLACE FUNCTION public.profiles_staff_guard()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF (NEW.status IS DISTINCT FROM OLD.status OR NEW.approved_at IS DISTINCT FROM OLD.approved_at)
     AND NOT public.admin_may('operations') THEN
    RAISE EXCEPTION 'Only operations staff and owners can approve students.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.profiles_staff_guard() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS profiles_staff_guard ON public.profiles;
CREATE TRIGGER profiles_staff_guard BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.profiles_staff_guard();

-- 3. Pictures. A picture's folder is the id of the person it belongs to.
CREATE OR REPLACE FUNCTION public.drives_student(p_student TEXT)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.is_active_driver(auth.uid()) AND (
    EXISTS (
      SELECT 1 FROM public.run_riders r JOIN public.run_trips t ON t.id = r.trip_id
      WHERE r.student_id::TEXT = p_student AND t.driver_id = auth.uid() AND t.run_date >= public.pk_today() - 1)
    OR EXISTS (
      SELECT 1 FROM public.daily_assignments a
      WHERE a.student_id::TEXT = p_student AND a.driver_id = auth.uid() AND a.assignment_date >= public.pk_today() - 1));
$$;
REVOKE ALL ON FUNCTION public.drives_student(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.drives_student(TEXT) TO authenticated, service_role;

DO $$ BEGIN
  IF to_regclass('storage.objects') IS NULL THEN RETURN; END IF;

  DROP POLICY IF EXISTS "Read student passport photos" ON storage.objects;
  CREATE POLICY "Read student passport photos" ON storage.objects FOR SELECT TO authenticated
    USING (bucket_id = 'student-photos' AND (
      (storage.foldername(name))[1] = auth.uid()::TEXT
      OR (public.is_privileged() AND public.admin_may('operations'))
      OR public.drives_student((storage.foldername(name))[1])));

  DROP POLICY IF EXISTS "Read fee receipts" ON storage.objects;
  CREATE POLICY "Read fee receipts" ON storage.objects FOR SELECT TO authenticated
    USING (bucket_id = 'fee-receipts' AND (
      (storage.foldername(name))[1] = auth.uid()::TEXT
      OR (public.is_privileged() AND public.admin_may('finance'))));

  -- Students keep "Students can read own payment proof".
  DROP POLICY IF EXISTS "Admins can read all payment proofs" ON storage.objects;
  CREATE POLICY "Admins can read all payment proofs" ON storage.objects FOR SELECT TO authenticated
    USING (bucket_id = 'payment-proofs' AND public.is_privileged() AND public.admin_may('finance'));

  DROP POLICY IF EXISTS "Staff read expense receipts" ON storage.objects;
  CREATE POLICY "Staff read expense receipts" ON storage.objects FOR SELECT TO authenticated
    USING (bucket_id = 'expense-receipts' AND (
      (storage.foldername(name))[1] = auth.uid()::TEXT
      OR (public.is_privileged() AND public.admin_may('finance'))));
END $$;

-- 4. Reports.
DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['incidents', 'help_messages', 'student_strikes', 'driver_leave_requests', 'extra_ride_requests', 'app_errors'] LOOP
    IF to_regclass('public.' || t) IS NULL THEN CONTINUE; END IF;
    EXECUTE format('DROP POLICY IF EXISTS "Staff area: delete" ON public.%I', t);
    EXECUTE format('CREATE POLICY "Staff area: delete" ON public.%I AS RESTRICTIVE FOR DELETE TO authenticated USING (public.admin_may(%L))',
      t, CASE WHEN t = 'app_errors' THEN 'operations' ELSE 'owner' END);
  END LOOP;
END $$;

COMMIT;
