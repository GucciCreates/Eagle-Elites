-- Rollback for 20261202000000_driver_app_v2.sql.
-- WARNING: dropping the tables deletes the fuel/repair log and leave
-- requests recorded since the migration. Export them first if you need them.
-- Receipt photos in the "expense-receipts" bucket are left in place; remove
-- them in the Supabase dashboard if you no longer need them.
BEGIN;

DO $$
BEGIN
  IF to_regclass('storage.objects') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Staff upload own expense receipts" ON storage.objects;
    DROP POLICY IF EXISTS "Staff read expense receipts" ON storage.objects;
  END IF;
END $$;

DROP TABLE IF EXISTS public.driver_leave_requests;
DROP TABLE IF EXISTS public.vehicle_expenses;

-- Put back the roster without phone numbers (as in 20261127030000).
DROP FUNCTION IF EXISTS public.driver_trip_stops(DATE);
CREATE FUNCTION public.driver_trip_stops(p_date DATE)
RETURNS TABLE (
  student_id UUID,
  full_name TEXT,
  institution TEXT,
  cnic_last4 TEXT,
  pickup_point TEXT,
  morning_time TEXT,
  evening_time TEXT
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
    ws.evening_departure::TEXT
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

COMMIT;
