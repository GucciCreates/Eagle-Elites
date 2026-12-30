-- Undo 20270105000000_office_roles.sql: the rules as they were before it.
BEGIN;

DROP POLICY IF EXISTS "Staff area: settings insert" ON public.app_settings;
DROP POLICY IF EXISTS "Staff area: settings update" ON public.app_settings;
DROP POLICY IF EXISTS "Staff area: settings delete" ON public.app_settings;
DROP FUNCTION IF EXISTS public.may_change_setting(TEXT);

DROP TRIGGER IF EXISTS profiles_staff_guard ON public.profiles;
DROP FUNCTION IF EXISTS public.profiles_staff_guard();

DO $$ BEGIN
  IF to_regclass('storage.objects') IS NULL THEN RETURN; END IF;
  DROP POLICY IF EXISTS "Read student passport photos" ON storage.objects;
  CREATE POLICY "Read student passport photos" ON storage.objects FOR SELECT TO authenticated
    USING (bucket_id = 'student-photos' AND (
      (storage.foldername(name))[1] = auth.uid()::TEXT OR public.is_privileged() OR public.is_active_driver(auth.uid())));
  DROP POLICY IF EXISTS "Read fee receipts" ON storage.objects;
  CREATE POLICY "Read fee receipts" ON storage.objects FOR SELECT TO authenticated
    USING (bucket_id = 'fee-receipts' AND ((storage.foldername(name))[1] = auth.uid()::TEXT OR public.is_privileged()));
  DROP POLICY IF EXISTS "Admins can read all payment proofs" ON storage.objects;
  CREATE POLICY "Admins can read all payment proofs" ON storage.objects FOR SELECT TO authenticated
    USING (bucket_id = 'payment-proofs' AND EXISTS (SELECT 1 FROM public.admin_users WHERE id = auth.uid()));
  DROP POLICY IF EXISTS "Staff read expense receipts" ON storage.objects;
  CREATE POLICY "Staff read expense receipts" ON storage.objects FOR SELECT TO authenticated
    USING (bucket_id = 'expense-receipts' AND ((storage.foldername(name))[1] = auth.uid()::TEXT OR public.is_privileged()));
END $$;
DROP FUNCTION IF EXISTS public.drives_student(TEXT);

DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['incidents', 'help_messages', 'student_strikes', 'driver_leave_requests', 'extra_ride_requests', 'app_errors'] LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN EXECUTE format('DROP POLICY IF EXISTS "Staff area: delete" ON public.%I', t); END IF;
  END LOOP;
END $$;

COMMIT;
