-- Driver app v2: call button, fuel and repair log, day-off requests.
--
-- 1. driver_trip_stops() also returns each rider's phone number, but only
--    for TODAY's trip (Pakistan time). Other dates still show no number.
-- 2. vehicle_expenses: fuel and repair spending per van, with an optional
--    receipt photo. Drivers add their own; admins see and manage all.
-- 3. driver_leave_requests: a driver asks for days off; admins decide.
-- 4. A private "expense-receipts" storage bucket for receipt photos.
--
-- Adds two tables and a bucket and replaces one read-only function. Does
-- NOT change or delete any existing row. Safe to re-run.
-- Rollback: supabase/rollback/20261202000000_driver_app_v2_rollback.sql
BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Roster with phone numbers for today's trip only.
-- The return type changes, so the function is dropped and created again.
-- ---------------------------------------------------------------------------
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

-- ---------------------------------------------------------------------------
-- 2. vehicle_expenses: fuel, repairs and other running costs.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.vehicle_expenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  coaster_id UUID REFERENCES public.coasters(id) ON DELETE SET NULL,
  driver_id UUID REFERENCES public.drivers(id) ON DELETE SET NULL,
  recorded_by UUID NOT NULL DEFAULT auth.uid(),
  expense_date DATE NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('fuel', 'repair', 'other')),
  amount_pkr INTEGER NOT NULL CHECK (amount_pkr > 0 AND amount_pkr <= 5000000),
  litres NUMERIC(6, 2) CHECK (litres IS NULL OR (litres > 0 AND litres <= 1000)),
  odometer_km INTEGER CHECK (odometer_km IS NULL OR (odometer_km >= 0 AND odometer_km <= 5000000)),
  note TEXT CHECK (note IS NULL OR char_length(note) <= 500),
  receipt_path TEXT CHECK (receipt_path IS NULL OR char_length(receipt_path) <= 300),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS vehicle_expenses_date_idx
  ON public.vehicle_expenses (expense_date DESC, coaster_id);
CREATE INDEX IF NOT EXISTS vehicle_expenses_driver_idx
  ON public.vehicle_expenses (driver_id, expense_date DESC);

ALTER TABLE public.vehicle_expenses ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins manage vehicle expenses" ON public.vehicle_expenses;
CREATE POLICY "Admins manage vehicle expenses"
  ON public.vehicle_expenses FOR ALL TO authenticated
  USING (public.is_privileged())
  WITH CHECK (public.is_privileged());

DROP POLICY IF EXISTS "Drivers read own expenses" ON public.vehicle_expenses;
CREATE POLICY "Drivers read own expenses"
  ON public.vehicle_expenses FOR SELECT TO authenticated
  USING (driver_id = auth.uid() AND public.is_active_driver(auth.uid()));

-- A driver logs fuel or a repair for themselves, dated within the last week.
DROP POLICY IF EXISTS "Drivers log own fuel and repairs" ON public.vehicle_expenses;
CREATE POLICY "Drivers log own fuel and repairs"
  ON public.vehicle_expenses FOR INSERT TO authenticated
  WITH CHECK (
    driver_id = auth.uid()
    AND recorded_by = auth.uid()
    AND public.is_active_driver(auth.uid())
    AND kind IN ('fuel', 'repair')
    AND expense_date BETWEEN (NOW() AT TIME ZONE 'Asia/Karachi')::date - 7
                         AND (NOW() AT TIME ZONE 'Asia/Karachi')::date
    AND (receipt_path IS NULL OR receipt_path LIKE auth.uid()::text || '/%')
  );

-- ---------------------------------------------------------------------------
-- 3. driver_leave_requests: days off, asked by the driver, decided by admins.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.driver_leave_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  driver_id UUID NOT NULL REFERENCES public.drivers(id) ON DELETE CASCADE,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  reason TEXT CHECK (reason IS NULL OR char_length(reason) <= 300),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'declined')),
  decided_by UUID REFERENCES public.admin_users(id) ON DELETE SET NULL,
  decided_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT driver_leave_dates_in_order CHECK (end_date >= start_date),
  CONSTRAINT driver_leave_max_length CHECK (end_date - start_date <= 30)
);

CREATE INDEX IF NOT EXISTS driver_leave_requests_dates_idx
  ON public.driver_leave_requests (start_date, status);

ALTER TABLE public.driver_leave_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins manage driver leave" ON public.driver_leave_requests;
CREATE POLICY "Admins manage driver leave"
  ON public.driver_leave_requests FOR ALL TO authenticated
  USING (public.is_privileged())
  WITH CHECK (public.is_privileged());

DROP POLICY IF EXISTS "Drivers read own leave" ON public.driver_leave_requests;
CREATE POLICY "Drivers read own leave"
  ON public.driver_leave_requests FOR SELECT TO authenticated
  USING (driver_id = auth.uid() AND public.is_active_driver(auth.uid()));

-- A new request is always pending and can't start in the past.
DROP POLICY IF EXISTS "Drivers ask for leave" ON public.driver_leave_requests;
CREATE POLICY "Drivers ask for leave"
  ON public.driver_leave_requests FOR INSERT TO authenticated
  WITH CHECK (
    driver_id = auth.uid()
    AND public.is_active_driver(auth.uid())
    AND status = 'pending'
    AND decided_by IS NULL
    AND decided_at IS NULL
    AND start_date >= (NOW() AT TIME ZONE 'Asia/Karachi')::date
  );

-- ---------------------------------------------------------------------------
-- 4. Private bucket for receipt photos: "<uploader id>/<file>".
-- Skipped where the storage schema doesn't exist (local test databases).
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  IF to_regclass('storage.buckets') IS NULL THEN
    RETURN;
  END IF;

  INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  VALUES ('expense-receipts', 'expense-receipts', false, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/heic'])
  ON CONFLICT (id) DO NOTHING;

  DROP POLICY IF EXISTS "Staff upload own expense receipts" ON storage.objects;
  CREATE POLICY "Staff upload own expense receipts"
    ON storage.objects FOR INSERT TO authenticated
    WITH CHECK (
      bucket_id = 'expense-receipts'
      AND (storage.foldername(name))[1] = auth.uid()::text
      AND (public.is_active_driver(auth.uid()) OR public.is_privileged())
    );

  DROP POLICY IF EXISTS "Staff read expense receipts" ON storage.objects;
  CREATE POLICY "Staff read expense receipts"
    ON storage.objects FOR SELECT TO authenticated
    USING (
      bucket_id = 'expense-receipts'
      AND ((storage.foldername(name))[1] = auth.uid()::text OR public.is_privileged())
    );
END $$;

COMMIT;
