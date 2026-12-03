-- Student app v2: pause my seat, rate the ride, monthly fee receipts.
-- Idempotent. Rollback: supabase/rollback/20261203000000_student_app_v2_rollback.sql
BEGIN;

-- ---------------------------------------------------------------------------
-- seat_pauses: "I'm away from … to …" (holidays, exams, travel).
-- While paused, the daily plan leaves the student out and any unmarked trip
-- in the range is removed. Fees are not changed by a pause.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.seat_pauses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  reason TEXT CHECK (reason IS NULL OR char_length(reason) <= 300),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT seat_pauses_order CHECK (end_date >= start_date),
  CONSTRAINT seat_pauses_length CHECK (end_date - start_date <= 120)
);

CREATE INDEX IF NOT EXISTS seat_pauses_student_idx ON public.seat_pauses (student_id, start_date);
CREATE INDEX IF NOT EXISTS seat_pauses_range_idx ON public.seat_pauses (start_date, end_date);

ALTER TABLE public.seat_pauses ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins manage seat pauses" ON public.seat_pauses;
CREATE POLICY "Admins manage seat pauses"
  ON public.seat_pauses FOR ALL TO authenticated
  USING (public.is_privileged())
  WITH CHECK (public.is_privileged());

DROP POLICY IF EXISTS "Students read own seat pauses" ON public.seat_pauses;
CREATE POLICY "Students read own seat pauses"
  ON public.seat_pauses FOR SELECT TO authenticated
  USING (student_id = auth.uid());

DROP POLICY IF EXISTS "Students add own seat pauses" ON public.seat_pauses;
CREATE POLICY "Students add own seat pauses"
  ON public.seat_pauses FOR INSERT TO authenticated
  WITH CHECK (student_id = auth.uid());

DROP POLICY IF EXISTS "Students shorten own seat pauses" ON public.seat_pauses;
CREATE POLICY "Students shorten own seat pauses"
  ON public.seat_pauses FOR UPDATE TO authenticated
  USING (student_id = auth.uid())
  WITH CHECK (student_id = auth.uid());

DROP POLICY IF EXISTS "Students cancel own seat pauses" ON public.seat_pauses;
CREATE POLICY "Students cancel own seat pauses"
  ON public.seat_pauses FOR DELETE TO authenticated
  USING (student_id = auth.uid());

-- Same timing rule as "not riding" days: the earliest day a student can
-- change is tomorrow, or the day after once tomorrow's cutoff has passed.
CREATE OR REPLACE FUNCTION public.seat_pauses_guard()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now TIMESTAMP := NOW() AT TIME ZONE 'Asia/Karachi';
  v_cutoff TIME := COALESCE(NULLIF(public.operations_setting('skip_cutoff'), '')::TIME, TIME '21:00');
  v_earliest DATE;
BEGIN
  IF public.is_privileged() THEN
    RETURN COALESCE(NEW, OLD);
  END IF;
  v_earliest := v_now::DATE + CASE WHEN v_now::TIME >= v_cutoff THEN 2 ELSE 1 END;

  IF TG_OP = 'INSERT' THEN
    IF NEW.start_date < v_earliest THEN
      RAISE EXCEPTION 'A pause can start from %.', to_char(v_earliest, 'FMDay FMDD Mon')
        USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.start_date > v_now::DATE + 120 THEN
      RAISE EXCEPTION 'A pause can start up to four months ahead.' USING ERRCODE = 'check_violation';
    END IF;
    IF EXISTS (
      SELECT 1 FROM public.seat_pauses p
      WHERE p.student_id = NEW.student_id
        AND daterange(p.start_date, p.end_date, '[]') && daterange(NEW.start_date, NEW.end_date, '[]')
    ) THEN
      RAISE EXCEPTION 'You already have a pause on some of these days.' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    -- Students may only bring the end date forward ("I'm back early").
    IF NEW.student_id <> OLD.student_id OR NEW.start_date <> OLD.start_date
       OR NEW.end_date > OLD.end_date THEN
      RAISE EXCEPTION 'You can only end a pause early.' USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.end_date < GREATEST(OLD.start_date, v_earliest - 1) THEN
      RAISE EXCEPTION 'The earliest you can ride again is %.', to_char(GREATEST(OLD.start_date + 1, v_earliest), 'FMDay FMDD Mon')
        USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;

  -- DELETE: only a pause that hasn't started and isn't locked.
  IF OLD.start_date < v_earliest THEN
    RAISE EXCEPTION 'This pause has started. End it early instead.' USING ERRCODE = 'check_violation';
  END IF;
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS seat_pauses_guard ON public.seat_pauses;
CREATE TRIGGER seat_pauses_guard
  BEFORE INSERT OR UPDATE OR DELETE ON public.seat_pauses
  FOR EACH ROW EXECUTE FUNCTION public.seat_pauses_guard();

-- Free the seat on every paused day that has no attendance yet.
CREATE OR REPLACE FUNCTION public.seat_pauses_free_seats()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  DELETE FROM public.daily_assignments
  WHERE student_id = NEW.student_id
    AND assignment_date BETWEEN NEW.start_date AND NEW.end_date
    AND assignment_date > (NOW() AT TIME ZONE 'Asia/Karachi')::DATE
    AND attendance_status IS NULL;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS seat_pauses_free_seats ON public.seat_pauses;
CREATE TRIGGER seat_pauses_free_seats
  AFTER INSERT ON public.seat_pauses
  FOR EACH ROW EXECUTE FUNCTION public.seat_pauses_free_seats();

-- ---------------------------------------------------------------------------
-- ride_ratings: stars plus optional issues for one trip leg.
-- Drivers never see these; staff use them for driver performance.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ride_ratings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
  trip_date DATE NOT NULL,
  leg TEXT NOT NULL CHECK (leg IN ('morning', 'evening')),
  driver_id UUID REFERENCES public.drivers(id) ON DELETE SET NULL,
  coaster_id UUID REFERENCES public.coasters(id) ON DELETE SET NULL,
  stars SMALLINT NOT NULL CHECK (stars BETWEEN 1 AND 5),
  issues TEXT[] NOT NULL DEFAULT '{}'
    CHECK (issues <@ ARRAY['late', 'driving', 'behaviour', 'van', 'crowded', 'other']::TEXT[]),
  note TEXT CHECK (note IS NULL OR char_length(note) <= 500),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (student_id, trip_date, leg)
);

CREATE INDEX IF NOT EXISTS ride_ratings_driver_idx ON public.ride_ratings (driver_id, trip_date);
CREATE INDEX IF NOT EXISTS ride_ratings_date_idx ON public.ride_ratings (trip_date);

ALTER TABLE public.ride_ratings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins manage ride ratings" ON public.ride_ratings;
CREATE POLICY "Admins manage ride ratings"
  ON public.ride_ratings FOR ALL TO authenticated
  USING (public.is_privileged())
  WITH CHECK (public.is_privileged());

DROP POLICY IF EXISTS "Students read own ride ratings" ON public.ride_ratings;
CREATE POLICY "Students read own ride ratings"
  ON public.ride_ratings FOR SELECT TO authenticated
  USING (student_id = auth.uid());

-- Only for a trip they were on (not marked absent), within the last 3 days.
DROP POLICY IF EXISTS "Students rate own rides" ON public.ride_ratings;
CREATE POLICY "Students rate own rides"
  ON public.ride_ratings FOR INSERT TO authenticated
  WITH CHECK (
    student_id = auth.uid()
    AND trip_date BETWEEN (NOW() AT TIME ZONE 'Asia/Karachi')::DATE - 3 AND (NOW() AT TIME ZONE 'Asia/Karachi')::DATE
    AND EXISTS (
      SELECT 1 FROM public.daily_assignments da
      WHERE da.student_id = auth.uid()
        AND da.assignment_date = trip_date
        AND da.attendance_status IS DISTINCT FROM 'absent'
    )
  );

-- The driver and van come from the trip itself, never from the student.
CREATE OR REPLACE FUNCTION public.ride_ratings_fill_trip()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF public.is_privileged() AND (NEW.driver_id IS NOT NULL OR NEW.coaster_id IS NOT NULL) THEN
    RETURN NEW;
  END IF;
  SELECT da.driver_id, da.coaster_id INTO NEW.driver_id, NEW.coaster_id
  FROM public.daily_assignments da
  WHERE da.student_id = NEW.student_id AND da.assignment_date = NEW.trip_date
  LIMIT 1;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS ride_ratings_fill_trip ON public.ride_ratings;
CREATE TRIGGER ride_ratings_fill_trip
  BEFORE INSERT ON public.ride_ratings
  FOR EACH ROW EXECUTE FUNCTION public.ride_ratings_fill_trip();

-- ---------------------------------------------------------------------------
-- fee_receipts: a student's bank transfer for a month, waiting for staff.
-- Staff accept or reject; accepting is how the fee is then marked paid.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.fee_receipts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
  fee_month DATE NOT NULL CHECK (EXTRACT(DAY FROM fee_month) = 1),
  amount_pkr INTEGER NOT NULL CHECK (amount_pkr > 0 AND amount_pkr <= 1000000),
  transaction_id TEXT NOT NULL CHECK (char_length(btrim(transaction_id)) BETWEEN 4 AND 64),
  proof_path TEXT CHECK (proof_path IS NULL OR char_length(proof_path) <= 300),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'rejected')),
  review_note TEXT CHECK (review_note IS NULL OR char_length(review_note) <= 300),
  reviewed_by UUID,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- One live receipt per month; a rejected one can be sent again.
CREATE UNIQUE INDEX IF NOT EXISTS fee_receipts_one_live_per_month
  ON public.fee_receipts (student_id, fee_month) WHERE status <> 'rejected';
CREATE INDEX IF NOT EXISTS fee_receipts_status_idx ON public.fee_receipts (status, created_at);

ALTER TABLE public.fee_receipts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins manage fee receipts" ON public.fee_receipts;
CREATE POLICY "Admins manage fee receipts"
  ON public.fee_receipts FOR ALL TO authenticated
  USING (public.is_privileged())
  WITH CHECK (public.is_privileged());

DROP POLICY IF EXISTS "Students read own fee receipts" ON public.fee_receipts;
CREATE POLICY "Students read own fee receipts"
  ON public.fee_receipts FOR SELECT TO authenticated
  USING (student_id = auth.uid());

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
    AND fee_month BETWEEN date_trunc('month', (NOW() AT TIME ZONE 'Asia/Karachi')::DATE - INTERVAL '2 months')::DATE
                      AND date_trunc('month', (NOW() AT TIME ZONE 'Asia/Karachi')::DATE + INTERVAL '1 month')::DATE
  );

-- ---------------------------------------------------------------------------
-- Private bucket for fee receipts, one folder per student.
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  IF to_regclass('storage.buckets') IS NULL THEN
    RETURN;
  END IF;

  INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  VALUES ('fee-receipts', 'fee-receipts', false, 5242880,
          ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'application/pdf'])
  ON CONFLICT (id) DO NOTHING;

  DROP POLICY IF EXISTS "Students upload own fee receipts" ON storage.objects;
  CREATE POLICY "Students upload own fee receipts"
    ON storage.objects FOR INSERT TO authenticated
    WITH CHECK (bucket_id = 'fee-receipts' AND (storage.foldername(name))[1] = auth.uid()::TEXT);

  DROP POLICY IF EXISTS "Read fee receipts" ON storage.objects;
  CREATE POLICY "Read fee receipts"
    ON storage.objects FOR SELECT TO authenticated
    USING (bucket_id = 'fee-receipts' AND ((storage.foldername(name))[1] = auth.uid()::TEXT OR public.is_privileged()));
END $$;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.seat_pauses TO authenticated;
GRANT SELECT, INSERT ON public.ride_ratings TO authenticated;
GRANT SELECT, INSERT ON public.fee_receipts TO authenticated;
GRANT UPDATE, DELETE ON public.ride_ratings, public.fee_receipts TO authenticated;

COMMIT;
