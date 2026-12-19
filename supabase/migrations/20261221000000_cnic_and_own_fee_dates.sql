-- Sign-up with CNIC photos, and fees on each student's own date.
-- (Owner meeting, 20 December 2026.)
--
-- 1. Sign-up has no payment step. Status 'payment_pending' now means "photos
--    needed": the student is in their dashboard with rides locked. When the
--    student's and the guardian's CNIC photos are all in, the database moves
--    them to 'pending' and the seat is held. The office approves, or asks for
--    one photo again (the seat and the place in the queue are kept).
-- 2. CNIC numbers and photos live in their own tables and a private bucket.
--    Only the student and the office's operations staff and owners can read
--    them; drivers and accounts staff never can. One account per CNIC.
-- 3. No seat reservation fee: the first payment is the monthly fee (+ AC).
-- 4. Fees follow the day the student starts. profiles.fee_start_date is that
--    day, fee_due_date is the first day not paid for yet. Start 15 January:
--    due 15 January, then 15 February. Started on the 31st: the last day of
--    shorter months, then the 31st again. Paying late never moves the date.
-- 5. Ride first, pay later: nothing stops on its own. The office can give more
--    time (fee_extended_until) or pause rides from the next day. Paying in
--    full starts them again.
-- 6. Female / Male (profiles.gender), shown to drivers and the office.
--
-- Needs 20261214000000_runs.sql, 20261216000000_stop_setup.sql and
-- 20261217000000_fees_and_roles.sql first. Replaces the monthly reset.
-- Re-runnable. Undo: supabase/rollback/20261221000000_cnic_and_own_fee_dates_rollback.sql
BEGIN;

-- ---------------------------------------------------------------------------
-- Columns
-- ---------------------------------------------------------------------------
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS gender TEXT,
  ADD COLUMN IF NOT EXISTS fee_start_date DATE,
  ADD COLUMN IF NOT EXISTS fee_extended_until DATE;
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_gender_check;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_gender_check CHECK (gender IS NULL OR gender IN ('female', 'male'));

ALTER TABLE public.fee_payments
  ADD COLUMN IF NOT EXISTS period_start DATE,
  ADD COLUMN IF NOT EXISTS paid_on DATE;
-- Accounting counts money in the month it arrived.
UPDATE public.fee_payments SET paid_on = (recorded_at AT TIME ZONE 'Asia/Karachi')::DATE WHERE paid_on IS NULL;
UPDATE public.fee_payments SET period_start = fee_month WHERE period_start IS NULL;
CREATE INDEX IF NOT EXISTS fee_payments_paid_on_idx ON public.fee_payments (paid_on);

-- 'fee': the office paused rides for an unpaid fee. 'start': approved, first day still to come.
ALTER TABLE public.seat_pauses ADD COLUMN IF NOT EXISTS office_hold TEXT;
ALTER TABLE public.seat_pauses DROP CONSTRAINT IF EXISTS seat_pauses_office_hold_check;
ALTER TABLE public.seat_pauses ADD CONSTRAINT seat_pauses_office_hold_check CHECK (office_hold IS NULL OR office_hold IN ('fee', 'start'));

-- ---------------------------------------------------------------------------
-- CNIC numbers and photos
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.student_cnics (
  student_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  cnic TEXT NOT NULL CHECK (cnic ~ '^[0-9]{5}-[0-9]{7}-[0-9]$'),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT student_cnics_once UNIQUE (cnic)
);

CREATE TABLE IF NOT EXISTS public.student_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('cnic_front', 'cnic_back', 'guardian_front', 'guardian_back', 'uni_card')),
  path TEXT NOT NULL CHECK (char_length(path) BETWEEN 10 AND 300),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'rejected')),
  reason TEXT CHECK (reason IS NULL OR char_length(reason) <= 300),
  uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reviewed_by UUID,
  reviewed_at TIMESTAMPTZ,
  UNIQUE (student_id, kind)
);

DO $$ DECLARE t TEXT; BEGIN
  FOREACH t IN ARRAY ARRAY['student_cnics', 'student_documents'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS "Own or operations read" ON public.%I', t);
    EXECUTE format('CREATE POLICY "Own or operations read" ON public.%I FOR SELECT TO authenticated '
      'USING (student_id = auth.uid() OR (public.is_privileged() AND public.admin_may(''operations'')))', t);
    -- Saved only through the functions below.
    EXECUTE format('REVOKE ALL ON public.%I FROM anon, authenticated', t);
    EXECUTE format('GRANT SELECT ON public.%I TO authenticated', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
  END LOOP;
END $$;

DO $$ BEGIN
  IF to_regclass('storage.buckets') IS NULL THEN RETURN; END IF;
  INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  VALUES ('student-documents', 'student-documents', false, 5242880,
          ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'application/pdf'])
  ON CONFLICT (id) DO UPDATE SET public = false;
  DROP POLICY IF EXISTS "Students upload own documents" ON storage.objects;
  CREATE POLICY "Students upload own documents" ON storage.objects FOR INSERT TO authenticated
    WITH CHECK (bucket_id = 'student-documents' AND (storage.foldername(name))[1] = auth.uid()::TEXT);
  DROP POLICY IF EXISTS "Read student documents" ON storage.objects;
  CREATE POLICY "Read student documents" ON storage.objects FOR SELECT TO authenticated
    USING (bucket_id = 'student-documents' AND ((storage.foldername(name))[1] = auth.uid()::TEXT
      OR (public.is_privileged() AND public.admin_may('operations'))));
END $$;

CREATE OR REPLACE FUNCTION public.save_cnic(p_cnic TEXT)
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_digits TEXT := regexp_replace(COALESCE(p_cnic, ''), '[^0-9]', '', 'g');
  v_cnic TEXT;
  v_status TEXT;
BEGIN
  SELECT COALESCE(status, 'incomplete') INTO v_status FROM public.profiles WHERE id = auth.uid() AND role = 'student';
  IF v_status IS NULL THEN
    RAISE EXCEPTION 'Please sign in again.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF char_length(v_digits) <> 13 THEN
    RAISE EXCEPTION 'A CNIC number has 13 digits.' USING ERRCODE = 'check_violation';
  END IF;
  v_cnic := substr(v_digits, 1, 5) || '-' || substr(v_digits, 6, 7) || '-' || substr(v_digits, 13, 1);
  IF EXISTS (SELECT 1 FROM public.student_cnics WHERE student_id = auth.uid() AND cnic = v_cnic) THEN RETURN v_cnic; END IF;
  IF v_status IN ('pending', 'active') AND EXISTS (SELECT 1 FROM public.student_cnics WHERE student_id = auth.uid()) THEN
    RAISE EXCEPTION 'Please ask the office to change your CNIC number.' USING ERRCODE = 'check_violation';
  END IF;
  INSERT INTO public.student_cnics (student_id, cnic) VALUES (auth.uid(), v_cnic)
  ON CONFLICT (student_id) DO UPDATE SET cnic = EXCLUDED.cnic, updated_at = NOW();
  RETURN v_cnic;
EXCEPTION WHEN unique_violation THEN
  RAISE EXCEPTION 'This CNIC already has an account. Sign in to that one, or message the office.' USING ERRCODE = 'unique_violation';
END;
$$;

-- Details filled in and all four CNIC photos in (none sent back).
CREATE OR REPLACE FUNCTION public.application_ready(p_student UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = p_student AND p.gender IS NOT NULL
      AND btrim(COALESCE(p.guardian_name, '')) <> '' AND btrim(COALESCE(p.guardian_relation, '')) <> '' AND btrim(COALESCE(p.guardian_phone, '')) <> ''
  ) AND EXISTS (SELECT 1 FROM public.student_cnics WHERE student_id = p_student)
    AND (SELECT COUNT(*) = 4 FROM public.student_documents
         WHERE student_id = p_student AND kind <> 'uni_card' AND status <> 'rejected')
$$;

-- One photo, saved as soon as it is uploaded. Sending it again replaces it.
CREATE OR REPLACE FUNCTION public.submit_document(p_kind TEXT, p_path TEXT)
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_status TEXT;
BEGIN
  SELECT COALESCE(status, 'incomplete') INTO v_status FROM public.profiles WHERE id = auth.uid() AND role = 'student' FOR UPDATE;
  IF v_status IS NULL THEN
    RAISE EXCEPTION 'Please sign in again.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF v_status IN ('incomplete', 'rejected') THEN
    RAISE EXCEPTION 'Fill in your details first.' USING ERRCODE = 'check_violation';
  END IF;
  IF COALESCE(p_path, '') NOT LIKE auth.uid()::TEXT || '/%' THEN
    RAISE EXCEPTION 'That file is not yours.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_kind <> 'uni_card' AND EXISTS (SELECT 1 FROM public.student_documents WHERE student_id = auth.uid() AND kind = p_kind AND status = 'accepted') THEN
    RAISE EXCEPTION 'The office has already accepted this photo.' USING ERRCODE = 'check_violation';
  END IF;
  INSERT INTO public.student_documents (student_id, kind, path) VALUES (auth.uid(), p_kind, p_path)
  ON CONFLICT (student_id, kind) DO UPDATE
    SET path = EXCLUDED.path, status = 'pending', reason = NULL, uploaded_at = NOW(), reviewed_by = NULL, reviewed_at = NULL;
  SELECT status INTO v_status FROM public.profiles WHERE id = auth.uid();
  RETURN v_status;
END;
$$;

-- The office looks at one photo. p_path is the photo on their screen, so a
-- newer one sent in the meantime is never judged unseen.
CREATE OR REPLACE FUNCTION public.review_document(p_id UUID, p_path TEXT, p_accept BOOLEAN, p_reason TEXT DEFAULT NULL)
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE d public.student_documents%ROWTYPE; v_status TEXT;
BEGIN
  IF NOT public.is_privileged() OR NOT public.admin_may('operations') THEN
    RAISE EXCEPTION 'Only operations staff can check photos.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  SELECT * INTO d FROM public.student_documents WHERE id = p_id FOR UPDATE;
  IF d.id IS NULL OR d.path <> p_path THEN
    RAISE EXCEPTION 'The student has sent a newer photo. Reload to see it.' USING ERRCODE = 'check_violation';
  END IF;
  IF NOT p_accept AND char_length(btrim(COALESCE(p_reason, ''))) < 3 THEN
    RAISE EXCEPTION 'Tell the student what is wrong with the photo.' USING ERRCODE = 'check_violation';
  END IF;
  UPDATE public.student_documents SET status = CASE WHEN p_accept THEN 'accepted' ELSE 'rejected' END,
    reason = CASE WHEN p_accept THEN NULL ELSE btrim(p_reason) END, reviewed_by = auth.uid(), reviewed_at = NOW()
  WHERE id = p_id;
  SELECT status INTO v_status FROM public.profiles WHERE id = d.student_id;
  RETURN v_status;
END;
$$;

-- All photos in: the application goes to the office. One sent back: it returns to the student.
CREATE OR REPLACE FUNCTION public.student_documents_settle()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.status = 'rejected' AND NEW.kind <> 'uni_card' THEN
    UPDATE public.profiles SET status = 'payment_pending' WHERE id = NEW.student_id AND status = 'pending';
  ELSIF public.application_ready(NEW.student_id) THEN
    UPDATE public.profiles SET status = 'pending', applied_at = COALESCE(applied_at, NOW())
    WHERE id = NEW.student_id AND status = 'payment_pending';
  END IF;
  RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS student_documents_settle ON public.student_documents;
CREATE TRIGGER student_documents_settle AFTER INSERT OR UPDATE ON public.student_documents
  FOR EACH ROW EXECUTE FUNCTION public.student_documents_settle();

-- ---------------------------------------------------------------------------
-- Sign-up rules
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.onboarding_amount_due(p_route UUID, p_ac BOOLEAN)
RETURNS INTEGER
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT r.price + CASE WHEN p_ac THEN 500 ELSE 0 END
  FROM public.routes r WHERE r.id = p_route;
$$;

CREATE OR REPLACE FUNCTION public.route_availability()
RETURNS TABLE (route_id UUID, seat_capacity INTEGER, seats_taken INTEGER, seats_left INTEGER)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT r.id,
         r.seat_capacity,
         COUNT(p.id)::INTEGER,
         CASE WHEN r.seat_capacity IS NULL THEN NULL
              ELSE GREATEST(r.seat_capacity - COUNT(p.id)::INTEGER, 0) END
  FROM public.routes r
  LEFT JOIN public.profiles p
    ON COALESCE(p.route_id, p.requested_route_id) = r.id
   AND (p.status IN ('pending', 'active') OR (p.status = 'payment_pending' AND p.applied_at IS NOT NULL))
   AND NOT p.waitlisted
  GROUP BY r.id, r.seat_capacity;
$$;

CREATE OR REPLACE FUNCTION public.profiles_guard_update()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  old_status TEXT := COALESCE(OLD.status, 'incomplete');
  new_status TEXT := COALESCE(NEW.status, old_status);
  in_onboarding BOOLEAN;
BEGIN
  IF public.is_privileged() THEN
    RETURN NEW;
  END IF;

  -- Never changeable by students.
  NEW.id := OLD.id;
  NEW.role := OLD.role;
  NEW.fee_status := OLD.fee_status;
  NEW.route_id := OLD.route_id;
  NEW.coaster_number := OLD.coaster_number;
  NEW.driver_name := OLD.driver_name;
  NEW.driver_contact := OLD.driver_contact;
  NEW.approved_at := OLD.approved_at;
  NEW.rejected_reason := OLD.rejected_reason;
  NEW.created_at := OLD.created_at;

  -- Allowed status changes (student side):
  --   incomplete      -> payment_pending   (profile step)
  --   payment_pending -> pending           (all CNIC photos are in)
  --   rejected        -> payment_pending   (re-apply)
  --   pending (never applied, legacy default) -> payment_pending
  IF new_status IS DISTINCT FROM old_status THEN
    IF NOT (
      (old_status = 'incomplete' AND new_status = 'payment_pending')
      OR (old_status = 'payment_pending' AND new_status = 'pending')
      OR (old_status = 'rejected' AND new_status = 'payment_pending')
      OR (old_status = 'pending' AND OLD.applied_at IS NULL AND new_status = 'payment_pending')
    ) THEN
      RAISE EXCEPTION 'You are not allowed to change your account status.'
        USING ERRCODE = 'insufficient_privilege';
    END IF;
  END IF;

  -- applied_at is set by the server when the application is submitted.
  -- Sending one photo again keeps the place in the queue; applying again after
  -- a rejection starts a new one.
  IF new_status = 'pending' AND old_status = 'payment_pending' THEN
    IF NOT public.application_ready(OLD.id) THEN
      RAISE EXCEPTION 'Add your details and all four CNIC photos first.' USING ERRCODE = 'check_violation';
    END IF;
    NEW.applied_at := COALESCE(OLD.applied_at, NOW());
  ELSIF new_status = 'payment_pending' AND old_status = 'rejected' THEN
    NEW.applied_at := NULL;
  ELSE
    NEW.applied_at := OLD.applied_at;
  END IF;

  -- Onboarding-only fields are frozen once the application is submitted.
  in_onboarding := old_status IN ('incomplete', 'payment_pending', 'rejected')
    OR (old_status = 'pending' AND OLD.applied_at IS NULL);
  IF NOT in_onboarding THEN
    NEW.departure_group_id := OLD.departure_group_id;
    NEW.payment_transaction_id := OLD.payment_transaction_id;
    NEW.payment_proof_url := OLD.payment_proof_url;
  END IF;

  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS profiles_guard_update ON public.profiles;
CREATE TRIGGER profiles_guard_update BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.profiles_guard_update();

CREATE OR REPLACE FUNCTION public.profiles_onboarding_v2()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  privileged BOOLEAN := public.is_privileged();
  old_status TEXT;
  in_onboarding BOOLEAN;
  target_route UUID;
  left_seats INTEGER;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NOT privileged THEN
      NEW.rejection_code := NULL;
      NEW.waitlisted := FALSE;
      NEW.resubmission_count := 0;
      NEW.payment_reference := NULL;
      NEW.amount_due := NULL;
    END IF;
  ELSE
    old_status := COALESCE(OLD.status, 'incomplete');

    IF NOT privileged THEN
      -- Server-managed columns.
      NEW.rejection_code := OLD.rejection_code;
      NEW.waitlisted := OLD.waitlisted;
      NEW.resubmission_count := OLD.resubmission_count;
      NEW.payment_reference := OLD.payment_reference;
      NEW.amount_due := OLD.amount_due;

      -- Student-editable only while onboarding (same rule as the guard).
      in_onboarding := old_status IN ('incomplete', 'payment_pending', 'rejected')
        OR (old_status = 'pending' AND OLD.applied_at IS NULL);
      IF NOT in_onboarding THEN
        NEW.requested_route_id := OLD.requested_route_id;
        NEW.pickup_point_id := OLD.pickup_point_id;
        NEW.student_id_card_path := OLD.student_id_card_path;
        -- Female / Male: chosen once; after that the office changes it.
        IF OLD.gender IS NOT NULL THEN NEW.gender := OLD.gender; END IF;
      END IF;
      -- AC changes the monthly fee, so it is the student's choice until the first payment.
      IF EXISTS (SELECT 1 FROM public.fee_payments f WHERE f.student_id = OLD.id) THEN
        NEW.wants_ac := OLD.wants_ac;
      END IF;
    END IF;

    -- Fix-and-resubmit: clear the previous rejection.
    IF old_status = 'rejected' AND NEW.status = 'payment_pending' THEN
      NEW.resubmission_count := OLD.resubmission_count + 1;
      NEW.rejected_reason := NULL;
      NEW.rejection_code := NULL;
    END IF;
  END IF;

  -- Pickup point must belong to the chosen route.
  IF NEW.pickup_point_id IS NOT NULL AND NEW.requested_route_id IS NOT NULL
     AND NOT EXISTS (
       SELECT 1 FROM public.pickup_points
       WHERE id = NEW.pickup_point_id AND route_id = NEW.requested_route_id
     ) THEN
    RAISE EXCEPTION 'The selected pickup point is not on the selected route.'
      USING ERRCODE = 'check_violation';
  END IF;

  IF NEW.payment_reference IS NULL THEN
    NEW.payment_reference := public.new_payment_reference();
  END IF;

  -- Amount due = the first payment: one month's fee (+ AC).
  target_route := COALESCE(NEW.requested_route_id, NEW.route_id);
  IF NOT privileged OR NEW.amount_due IS NULL
     OR (TG_OP = 'UPDATE' AND (
          NEW.requested_route_id IS DISTINCT FROM OLD.requested_route_id
          OR NEW.wants_ac IS DISTINCT FROM OLD.wants_ac)) THEN
    IF target_route IS NOT NULL THEN
      NEW.amount_due := public.onboarding_amount_due(target_route, NEW.wants_ac);
    ELSIF NOT privileged THEN
      NEW.amount_due := NULL;
    END IF;
  END IF;

  -- When the photos are in, join the waitlist if the route is full. A student
  -- who only sends a photo again keeps the seat they had.
  IF TG_OP = 'UPDATE' AND NEW.requested_route_id IS NOT NULL AND (
       (NEW.status = 'pending' AND COALESCE(OLD.status, '') <> 'pending' AND OLD.applied_at IS NULL)
       OR (NOT privileged AND OLD.applied_at IS NOT NULL AND NEW.status IN ('payment_pending', 'pending')
           AND NEW.requested_route_id IS DISTINCT FROM OLD.requested_route_id)
     ) THEN
    SELECT a.seats_left INTO left_seats
    FROM public.route_availability() a WHERE a.route_id = NEW.requested_route_id;
    NEW.waitlisted := left_seats IS NOT NULL AND left_seats <= 0;
  END IF;

  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS profiles_zz_onboarding_v2 ON public.profiles;
CREATE TRIGGER profiles_zz_onboarding_v2 BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.profiles_onboarding_v2();

-- ---------------------------------------------------------------------------
-- Fees on each student's own date
-- ---------------------------------------------------------------------------
-- The fee day in a month: start day 31 gives 28 February, then 31 March.
CREATE OR REPLACE FUNCTION public.fee_day_in(p_start DATE, p_month DATE)
RETURNS DATE LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT LEAST(
    date_trunc('month', p_month::TIMESTAMP)::DATE + EXTRACT(DAY FROM p_start)::INT - 1,
    (date_trunc('month', p_month::TIMESTAMP) + INTERVAL '1 month' - INTERVAL '1 day')::DATE)
$$;

-- The first fee day from p_from on that has no payment. Each payment covers the
-- month its fee day falls in (fee_month), so there is at most one per month.
CREATE OR REPLACE FUNCTION public.fee_first_unpaid(p_student UUID, p_start DATE, p_from DATE)
RETURNS DATE LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_due DATE := p_from; v_month DATE;
BEGIN
  LOOP
    v_month := date_trunc('month', v_due::TIMESTAMP)::DATE;
    EXIT WHEN NOT EXISTS (SELECT 1 FROM public.fee_payments WHERE student_id = p_student AND fee_month = v_month);
    v_due := public.fee_day_in(p_start, (v_month + INTERVAL '1 month')::DATE);
  END LOOP;
  RETURN v_due;
END;
$$;

CREATE OR REPLACE FUNCTION public.fee_status_for(p_start DATE, p_due DATE)
RETURNS TEXT LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT CASE WHEN p_due > public.pk_today() AND p_due > p_start THEN 'paid' ELSE 'unpaid' END
$$;

-- Students can't touch fee dates. Keeps fee_status in step with the dates, so
-- every screen that asks "paid?" keeps working.
CREATE OR REPLACE FUNCTION public.profiles_fee_due_date_guard()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_insert BOOLEAN := TG_OP = 'INSERT';
  v_moved BOOLEAN;
BEGIN
  IF NOT public.is_privileged() THEN
    NEW.fee_start_date := CASE WHEN v_insert THEN NULL ELSE OLD.fee_start_date END;
    NEW.fee_due_date := CASE WHEN v_insert THEN NULL ELSE OLD.fee_due_date END;
    NEW.fee_extended_until := CASE WHEN v_insert THEN NULL ELSE OLD.fee_extended_until END;
    RETURN NEW;
  END IF;
  IF NOT v_insert AND NOT public.admin_may('finance') AND (
       NEW.fee_extended_until IS DISTINCT FROM OLD.fee_extended_until
       OR NEW.fee_due_date IS DISTINCT FROM OLD.fee_due_date
       OR (NEW.fee_status = 'paid' AND OLD.fee_status IS DISTINCT FROM 'paid')
       OR (OLD.status = 'active' AND NEW.fee_start_date IS DISTINCT FROM OLD.fee_start_date)
     ) THEN
    RAISE EXCEPTION 'Only accounts staff and owners can change fees.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF NEW.role IS DISTINCT FROM 'student' THEN RETURN NEW; END IF;

  IF NEW.status = 'active' AND NEW.fee_start_date IS NULL THEN
    NEW.fee_start_date := public.pk_today() + 1;
  END IF;
  IF NEW.fee_start_date IS NULL THEN RETURN NEW; END IF;

  -- A new start date starts the fees over from it (unless the due date was given too).
  IF NEW.fee_due_date IS NULL OR (NOT v_insert AND NEW.fee_start_date IS DISTINCT FROM OLD.fee_start_date
       AND NEW.fee_due_date IS NOT DISTINCT FROM OLD.fee_due_date) THEN
    NEW.fee_due_date := public.fee_first_unpaid(NEW.id, NEW.fee_start_date, NEW.fee_start_date);
    NEW.fee_extended_until := NULL;
  END IF;
  v_moved := v_insert OR NEW.fee_due_date IS DISTINCT FROM OLD.fee_due_date OR NEW.fee_start_date IS DISTINCT FROM OLD.fee_start_date;
  IF v_moved THEN NEW.fee_status := public.fee_status_for(NEW.fee_start_date, NEW.fee_due_date); END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS profiles_fee_due_date_guard ON public.profiles;
CREATE TRIGGER profiles_fee_due_date_guard BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.profiles_fee_due_date_guard();

CREATE OR REPLACE FUNCTION public.fee_payments_fill()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_start DATE;
BEGIN
  NEW.fee_month := date_trunc('month', NEW.fee_month::TIMESTAMP)::DATE;
  IF NEW.paid_on IS NULL THEN NEW.paid_on := (COALESCE(NEW.recorded_at, NOW()) AT TIME ZONE 'Asia/Karachi')::DATE; END IF;
  IF NEW.period_start IS NULL THEN
    SELECT fee_start_date INTO v_start FROM public.profiles WHERE id = NEW.student_id;
    NEW.period_start := public.fee_day_in(COALESCE(v_start, NEW.fee_month), NEW.fee_month);
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS fee_payments_fill ON public.fee_payments;
CREATE TRIGGER fee_payments_fill BEFORE INSERT ON public.fee_payments
  FOR EACH ROW EXECUTE FUNCTION public.fee_payments_fill();

-- Lifts an office pause from today and puts already planned rides back.
CREATE OR REPLACE FUNCTION public.lift_fee_pause(p_student UUID)
RETURNS BOOLEAN LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_today DATE := public.pk_today(); v_found BOOLEAN; x RECORD;
BEGIN
  SELECT EXISTS (SELECT 1 FROM public.seat_pauses WHERE student_id = p_student AND office_hold = 'fee' AND end_date >= v_today) INTO v_found;
  IF NOT v_found THEN RETURN false; END IF;
  UPDATE public.seat_pauses SET end_date = v_today - 1
  WHERE student_id = p_student AND office_hold = 'fee' AND end_date >= v_today AND start_date < v_today;
  DELETE FROM public.seat_pauses WHERE student_id = p_student AND office_hold = 'fee' AND start_date >= v_today;
  FOR x IN SELECT run_date, leg FROM public.run_riders
    WHERE student_id = p_student AND status = 'skipped' AND run_date > v_today LOOP
    IF NOT public.is_day_off(p_student, x.run_date) THEN PERFORM public.place_rider(p_student, x.run_date, x.leg); END IF;
  END LOOP;
  RETURN true;
END;
$$;

-- A payment moves the due date on to the next unpaid month.
CREATE OR REPLACE FUNCTION public.fee_payments_move_due()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_student UUID := COALESCE(NEW.student_id, OLD.student_id);
  v_start DATE; v_old DATE; v_due DATE;
BEGIN
  SELECT fee_start_date, fee_due_date INTO v_start, v_old FROM public.profiles WHERE id = v_student FOR UPDATE;
  IF v_start IS NULL THEN RETURN NULL; END IF;
  v_due := v_old;
  IF TG_OP = 'DELETE' AND OLD.period_start >= v_start THEN v_due := LEAST(v_old, OLD.period_start); END IF;
  v_due := public.fee_first_unpaid(v_student, v_start, v_due);
  IF v_due IS DISTINCT FROM v_old THEN
    UPDATE public.profiles SET fee_due_date = v_due, fee_extended_until = NULL WHERE id = v_student;
  END IF;
  IF v_due > public.pk_today() THEN PERFORM public.lift_fee_pause(v_student); END IF;
  RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS fee_payments_move_due ON public.fee_payments;
CREATE TRIGGER fee_payments_move_due AFTER INSERT OR DELETE ON public.fee_payments
  FOR EACH ROW EXECUTE FUNCTION public.fee_payments_move_due();

-- Records the oldest unpaid month. The amount is what was paid, or the fee.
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

CREATE OR REPLACE FUNCTION public.record_fee_payment(p_student UUID, p_amount INTEGER DEFAULT NULL)
RETURNS DATE LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_privileged() OR NOT public.admin_may('finance') THEN
    RAISE EXCEPTION 'Only accounts staff and owners can record payments.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_amount IS NOT NULL AND (p_amount <= 0 OR p_amount > 1000000) THEN
    RAISE EXCEPTION 'Enter the amount received, in rupees.' USING ERRCODE = 'check_violation';
  END IF;
  PERFORM public.add_fee_payment(p_student, p_amount, auth.uid());
  RETURN (SELECT fee_due_date FROM public.profiles WHERE id = p_student);
END;
$$;

-- Setting fee_status to 'paid' by hand still records the month that is due.
CREATE OR REPLACE FUNCTION public.record_profile_fee_payment()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.role = 'student' AND NEW.fee_status = 'paid' AND OLD.fee_status IS DISTINCT FROM 'paid'
     AND (NEW.fee_due_date IS NULL OR NEW.fee_due_date <= public.pk_today() OR NEW.fee_due_date = NEW.fee_start_date) THEN
    PERFORM public.add_fee_payment(NEW.id, NULL, auth.uid());
  END IF;
  RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS record_profile_fee_payment ON public.profiles;
CREATE TRIGGER record_profile_fee_payment AFTER UPDATE OF fee_status ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.record_profile_fee_payment();

-- Students say how they paid: online (with the transaction ID) or cash (with
-- who took it). Both wait for the office.
ALTER TABLE public.fee_receipts
  ADD COLUMN IF NOT EXISTS method TEXT NOT NULL DEFAULT 'online',
  ADD COLUMN IF NOT EXISTS paid_to TEXT,
  ADD COLUMN IF NOT EXISTS paid_on DATE,
  ALTER COLUMN transaction_id DROP NOT NULL;
ALTER TABLE public.fee_receipts DROP CONSTRAINT IF EXISTS fee_receipts_how_paid;
ALTER TABLE public.fee_receipts ADD CONSTRAINT fee_receipts_how_paid CHECK (
  (method = 'online' AND transaction_id IS NOT NULL AND paid_to IS NULL)
  OR (method = 'cash' AND transaction_id IS NULL AND paid_on IS NOT NULL
      AND paid_to IS NOT NULL AND char_length(btrim(paid_to)) BETWEEN 2 AND 80)
);
DROP POLICY IF EXISTS "Students send own fee receipts" ON public.fee_receipts;
CREATE POLICY "Students send own fee receipts"
  ON public.fee_receipts FOR INSERT TO authenticated
  WITH CHECK (
    student_id = auth.uid()
    AND status = 'pending'
    AND reviewed_by IS NULL
    AND reviewed_at IS NULL
    AND review_note IS NULL
    AND (proof_path IS NULL OR proof_path LIKE auth.uid()::TEXT || '/%')
    AND (paid_on IS NULL OR paid_on BETWEEN public.pk_today() - 120 AND public.pk_today())
    AND fee_month BETWEEN (date_trunc('month', public.pk_today()::TIMESTAMP) - INTERVAL '4 months')::DATE
                      AND (date_trunc('month', public.pk_today()::TIMESTAMP) + INTERVAL '3 months')::DATE
  );

-- Accepting a receipt records its month, on the day the student paid.
CREATE OR REPLACE FUNCTION public.fee_receipt_accepted()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.fee_payments (student_id, fee_month, amount, recorded_by, paid_on)
  VALUES (NEW.student_id, NEW.fee_month, NEW.amount_pkr, auth.uid(), COALESCE(NEW.paid_on, (NEW.created_at AT TIME ZONE 'Asia/Karachi')::DATE))
  ON CONFLICT (student_id, fee_month) DO NOTHING;
  RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS fee_receipt_accepted ON public.fee_receipts;
CREATE TRIGGER fee_receipt_accepted AFTER UPDATE OF status ON public.fee_receipts
  FOR EACH ROW WHEN (NEW.status = 'accepted' AND OLD.status IS DISTINCT FROM 'accepted')
  EXECUTE FUNCTION public.fee_receipt_accepted();

-- Once a day (the morning fee job and the evening plan): a due day that has
-- arrived turns "paid" into "unpaid". Safe to run any time.
CREATE OR REPLACE FUNCTION public.refresh_fee_status()
RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_count INTEGER;
BEGIN
  UPDATE public.profiles SET fee_status = public.fee_status_for(fee_start_date, fee_due_date)
  WHERE role = 'student' AND fee_due_date IS NOT NULL
    AND fee_status IS DISTINCT FROM public.fee_status_for(fee_start_date, fee_due_date);
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;
DROP FUNCTION IF EXISTS public.roll_fee_month();
DELETE FROM public.app_settings WHERE key = 'fee_rollover';

-- Pause rides from tomorrow (by hand, never automatic) and start them again.
CREATE OR REPLACE FUNCTION public.pause_rides_for_fee(p_student UUID)
RETURNS DATE LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_from DATE := public.pk_today() + 1;
BEGIN
  IF NOT public.is_privileged() OR NOT public.admin_may('finance') THEN
    RAISE EXCEPTION 'Only accounts staff and owners can pause rides for fees.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_student AND status = 'active' AND fee_due_date <= public.pk_today()) THEN
    RAISE EXCEPTION 'This student has nothing to pay right now.' USING ERRCODE = 'check_violation';
  END IF;
  IF EXISTS (SELECT 1 FROM public.seat_pauses WHERE student_id = p_student AND office_hold = 'fee' AND end_date >= v_from) THEN
    RAISE EXCEPTION 'Rides are already paused.' USING ERRCODE = 'check_violation';
  END IF;
  INSERT INTO public.seat_pauses (student_id, start_date, end_date, reason, office_hold)
  VALUES (p_student, v_from, v_from + 120, 'Fee not paid', 'fee');
  RETURN v_from;
END;
$$;

CREATE OR REPLACE FUNCTION public.resume_rides(p_student UUID)
RETURNS BOOLEAN LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_privileged() OR NOT public.admin_may('finance') THEN
    RAISE EXCEPTION 'Only accounts staff and owners can start rides again.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN public.lift_fee_pause(p_student);
END;
$$;

-- Students can't add, shorten or remove an office pause.
CREATE OR REPLACE FUNCTION public.seat_pauses_office_only()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_privileged() AND (
       (TG_OP <> 'INSERT' AND OLD.office_hold IS NOT NULL) OR (TG_OP <> 'DELETE' AND NEW.office_hold IS NOT NULL)) THEN
    RAISE EXCEPTION 'The office set this pause. Please message them.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;
DROP TRIGGER IF EXISTS seat_pauses_a_office_only ON public.seat_pauses;
CREATE TRIGGER seat_pauses_a_office_only BEFORE INSERT OR UPDATE OR DELETE ON public.seat_pauses
  FOR EACH ROW EXECUTE FUNCTION public.seat_pauses_office_only();

-- A paused student can't board as a walk-on either.
CREATE OR REPLACE FUNCTION public.run_riders_paused()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.seat_pauses WHERE student_id = NEW.student_id AND office_hold = 'fee' AND NEW.run_date BETWEEN start_date AND end_date) THEN
    RAISE EXCEPTION 'The office has paused this student''s rides. Ask them to call the office.' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS run_riders_a_paused ON public.run_riders;
CREATE TRIGGER run_riders_a_paused BEFORE INSERT OR UPDATE ON public.run_riders
  FOR EACH ROW WHEN (NEW.walk_on AND NEW.status = 'boarded') EXECUTE FUNCTION public.run_riders_paused();

-- Approved: photos still waiting count as accepted, and rides stay closed until
-- the first day. Details corrected after a rejection: back in the queue.
CREATE OR REPLACE FUNCTION public.profiles_after_review()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_today DATE := public.pk_today();
BEGIN
  IF NEW.status = 'active' AND OLD.status IS DISTINCT FROM 'active' THEN
    UPDATE public.student_documents SET status = 'accepted', reviewed_by = auth.uid(), reviewed_at = NOW()
    WHERE student_id = NEW.id AND status = 'pending';
  END IF;
  IF NEW.status = 'payment_pending' AND OLD.status IS DISTINCT FROM 'payment_pending' AND public.application_ready(NEW.id) THEN
    UPDATE public.profiles SET status = 'pending', applied_at = COALESCE(applied_at, NOW()) WHERE id = NEW.id;
  END IF;
  -- Not for someone already riding whose fee date the office moves.
  IF NEW.role = 'student' AND NEW.status = 'active' AND (OLD.status IS DISTINCT FROM 'active' OR NEW.fee_start_date IS DISTINCT FROM OLD.fee_start_date)
     AND NOT (OLD.status = 'active' AND COALESCE(OLD.fee_start_date, v_today) <= v_today) THEN
    DELETE FROM public.seat_pauses WHERE student_id = NEW.id AND office_hold = 'start';
    IF NEW.fee_start_date > v_today THEN
      INSERT INTO public.seat_pauses (student_id, start_date, end_date, reason, office_hold)
      VALUES (NEW.id, v_today, LEAST(NEW.fee_start_date - 1, v_today + 120), 'Rides not started yet', 'start');
    END IF;
  END IF;
  RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS profiles_after_review ON public.profiles;
CREATE TRIGGER profiles_after_review AFTER UPDATE OF status, fee_start_date ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.profiles_after_review();

-- Students see what they have paid.
DROP POLICY IF EXISTS "Students read own fee payments" ON public.fee_payments;
CREATE POLICY "Students read own fee payments" ON public.fee_payments FOR SELECT TO authenticated
  USING (student_id = auth.uid());

-- ---------------------------------------------------------------------------
-- Female / Male on the driver's lists
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.driver_day(p_date DATE)
RETURNS JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', t.id, 'run_id', t.run_id, 'name', t.name, 'leg', t.leg, 'starts_at', t.starts_at,
    'started_at', t.started_at, 'finished_at', t.finished_at,
    'coaster_id', t.coaster_id, 'coaster_number', c.coaster_number, 'seats', c.seat_capacity,
    'stops', (
      SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'id', s.id, 'kind', s.kind, 'position', s.position, 'time', s.stop_time,
        'pickup_point_id', s.pickup_point_id, 'route_id', s.route_id, 'name', COALESCE(pp.name, ro.name),
        'latitude', pp.latitude, 'longitude', pp.longitude
      ) ORDER BY s.position, s.stop_time NULLS LAST, s.id), '[]')
      FROM public.run_stops s
      LEFT JOIN public.pickup_points pp ON pp.id = s.pickup_point_id
      LEFT JOIN public.routes ro ON ro.id = s.route_id
      WHERE s.run_id = t.run_id
    ),
    'riders', (
      SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'id', r.id, 'student_id', r.student_id, 'name', p.full_name, 'gender', p.gender,
        'phone', CASE WHEN t.run_date = public.pk_today() THEN p.phone END,
        'route_id', r.route_id, 'pickup_point_id', r.pickup_point_id, 'stop_name', r.stop_name, 'stop_time', r.stop_time,
        'status', r.status, 'confirmed', r.seat_confirmed, 'walk_on', r.walk_on,
        'van_arrived_at', r.van_arrived_at, 'boarded_at', r.boarded_at, 'dropped_at', r.dropped_at, 'marked_at', r.marked_at
      ) ORDER BY r.stop_time NULLS LAST, p.full_name), '[]')
      FROM public.run_riders r JOIN public.profiles p ON p.id = r.student_id
      WHERE r.trip_id = t.id
    )
  ) ORDER BY t.starts_at NULLS LAST, t.name), '[]')
  FROM public.run_trips t
  LEFT JOIN public.coasters c ON c.id = t.coaster_id
  WHERE t.driver_id = auth.uid() AND t.run_date = p_date AND public.is_active_driver(auth.uid())
$$;

DROP FUNCTION IF EXISTS public.driver_trip_stops(DATE);
CREATE FUNCTION public.driver_trip_stops(p_date DATE)
RETURNS TABLE (
  student_id UUID,
  full_name TEXT,
  institution TEXT,
  cnic_last4 TEXT,
  pickup_point TEXT,
  morning_time TEXT,
  evening_time TEXT,
  phone TEXT,
  gender TEXT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    p.id,
    p.full_name::TEXT,
    p.institution::TEXT,
    p.cnic_last4::TEXT,
    COALESCE(sp.name, pp.name)::TEXT,
    ws.morning_departure::TEXT,
    ws.evening_departure::TEXT,
    CASE WHEN p_date = (NOW() AT TIME ZONE 'Asia/Karachi')::date THEN p.phone::TEXT END,
    p.gender::TEXT
  FROM public.daily_assignments d
  JOIN public.profiles p ON p.id = d.student_id
  LEFT JOIN public.weekly_schedules ws
    ON ws.student_id = d.student_id
   AND ws.week_start = p_date - (EXTRACT(ISODOW FROM p_date)::INT - 1)
   AND lower(ws.day_of_week) = lower(to_char(p_date, 'FMDay'))
  LEFT JOIN public.pickup_points sp ON sp.id = ws.pickup_point_id
  LEFT JOIN public.pickup_points pp ON pp.id = p.pickup_point_id
  WHERE d.driver_id = auth.uid()
    AND d.assignment_date = p_date
    AND public.is_active_driver(auth.uid())
  ORDER BY ws.morning_departure NULLS LAST, COALESCE(sp.name, pp.name) NULLS LAST, p.full_name;
$$;

REVOKE ALL ON FUNCTION public.driver_trip_stops(DATE) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.driver_trip_stops(DATE) TO authenticated;

-- ---------------------------------------------------------------------------
-- Who may call what
-- ---------------------------------------------------------------------------
DO $$ DECLARE f TEXT; BEGIN
  FOREACH f IN ARRAY ARRAY['save_cnic(text)', 'submit_document(text, text)', 'review_document(uuid, text, boolean, text)',
    'record_fee_payment(uuid, integer)', 'pause_rides_for_fee(uuid)', 'resume_rides(uuid)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated, service_role', f);
  END LOOP;
  -- These answer about any student or change fees, so no app user may call them.
  FOREACH f IN ARRAY ARRAY['application_ready(uuid)', 'fee_first_unpaid(uuid, date, date)', 'lift_fee_pause(uuid)',
    'add_fee_payment(uuid, numeric, uuid)', 'refresh_fee_status()'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO service_role', f);
  END LOOP;
END $$;

-- ---------------------------------------------------------------------------
-- Students already riding paid by calendar month, so their fee day stays the
-- 1st until the office gives them their own date.
-- ---------------------------------------------------------------------------
UPDATE public.profiles p SET
  fee_start_date = m.this_month,
  fee_due_date = CASE WHEN p.fee_status = 'paid' THEN GREATEST(m.next_month, public.fee_first_unpaid(p.id, m.this_month, m.this_month))
                      ELSE public.fee_first_unpaid(p.id, m.this_month, m.this_month) END
FROM (SELECT date_trunc('month', public.pk_today()::TIMESTAMP)::DATE AS this_month,
             (date_trunc('month', public.pk_today()::TIMESTAMP) + INTERVAL '1 month')::DATE AS next_month) m
WHERE p.role = 'student' AND p.status = 'active' AND p.fee_start_date IS NULL;

-- The old reservation fee leaves applications still under way.
UPDATE public.profiles SET amount_due = public.onboarding_amount_due(COALESCE(requested_route_id, route_id), wants_ac)
WHERE COALESCE(status, 'incomplete') <> 'active' AND amount_due IS NOT NULL AND COALESCE(requested_route_id, route_id) IS NOT NULL;

COMMIT;
