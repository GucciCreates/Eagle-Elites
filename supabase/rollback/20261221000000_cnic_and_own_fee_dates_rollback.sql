-- Undoes 20261221000000_cnic_and_own_fee_dates.sql: the old sign-up rules, the
-- shared due day with its monthly reset, and driver lists without Female / Male.
-- Payments are kept. CNIC numbers, photos and the new columns are kept too, so
-- nothing students sent is lost; remove them by hand if they are not wanted:
--   DROP TABLE public.student_documents, public.student_cnics;
BEGIN;
DROP TRIGGER IF EXISTS profiles_after_review ON public.profiles;
DROP TRIGGER IF EXISTS run_riders_a_paused ON public.run_riders;
DROP TRIGGER IF EXISTS seat_pauses_a_office_only ON public.seat_pauses;
DROP TRIGGER IF EXISTS fee_receipt_accepted ON public.fee_receipts;
DROP TRIGGER IF EXISTS fee_payments_move_due ON public.fee_payments;
DROP TRIGGER IF EXISTS fee_payments_fill ON public.fee_payments;
DROP TRIGGER IF EXISTS student_documents_settle ON public.student_documents;
DROP POLICY IF EXISTS "Students read own fee payments" ON public.fee_payments;
DELETE FROM public.seat_pauses WHERE office_hold IS NOT NULL AND end_date >= public.pk_today();

-- Cash receipts stay, marked CASH where the old app expects a transaction ID.
ALTER TABLE public.fee_receipts DROP CONSTRAINT IF EXISTS fee_receipts_how_paid;
UPDATE public.fee_receipts SET transaction_id = 'CASH-' || left(id::TEXT, 8) WHERE transaction_id IS NULL;
ALTER TABLE public.fee_receipts ALTER COLUMN transaction_id SET NOT NULL;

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
  --   payment_pending -> pending           (payment proof submitted)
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
  IF new_status = 'pending' AND old_status = 'payment_pending' THEN
    NEW.applied_at := NOW();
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
        NEW.wants_ac := OLD.wants_ac;
        NEW.student_id_card_path := OLD.student_id_card_path;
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

  -- Amount due = monthly fee (+ AC) + PKR 1,000 seat reservation.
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

  -- On submission, join the waitlist if the route is full.
  IF TG_OP = 'UPDATE' AND NEW.status = 'pending'
     AND COALESCE(OLD.status, '') <> 'pending' AND NEW.requested_route_id IS NOT NULL THEN
    SELECT a.seats_left INTO left_seats
    FROM public.route_availability() a WHERE a.route_id = NEW.requested_route_id;
    NEW.waitlisted := left_seats IS NOT NULL AND left_seats <= 0;
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.onboarding_amount_due(p_route UUID, p_ac BOOLEAN)
RETURNS INTEGER
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT r.price + CASE WHEN p_ac THEN 500 ELSE 0 END + 1000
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
   AND p.status IN ('pending', 'active')
   AND NOT p.waitlisted
  GROUP BY r.id, r.seat_capacity;
$$;

CREATE OR REPLACE FUNCTION public.profiles_fee_due_date_guard()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF public.is_privileged() THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.fee_due_date := NULL;
  ELSE
    NEW.fee_due_date := OLD.fee_due_date;
  END IF;
  RETURN NEW;
END;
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
        'id', r.id, 'student_id', r.student_id, 'name', p.full_name,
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
  phone TEXT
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
    CASE WHEN p_date = (NOW() AT TIME ZONE 'Asia/Karachi')::date THEN p.phone::TEXT END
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

DROP FUNCTION IF EXISTS public.save_cnic(TEXT), public.submit_document(TEXT, TEXT), public.review_document(UUID, TEXT, BOOLEAN, TEXT),
  public.record_fee_payment(UUID, INTEGER), public.pause_rides_for_fee(UUID), public.resume_rides(UUID), public.refresh_fee_status(),
  public.lift_fee_pause(UUID), public.add_fee_payment(UUID, NUMERIC, UUID), public.application_ready(UUID),
  public.fee_first_unpaid(UUID, DATE, DATE), public.fee_status_for(DATE, DATE), public.fee_day_in(DATE, DATE),
  public.student_documents_settle(), public.fee_payments_fill(), public.fee_payments_move_due(), public.fee_receipt_accepted(),
  public.seat_pauses_office_only(), public.run_riders_paused(), public.profiles_after_review();
COMMIT;
