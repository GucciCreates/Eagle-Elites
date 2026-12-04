-- Undo 20261208000000_van_location_trip_gate.sql: restores the location rules
-- from 20261205000000_safety_and_seats.sql. Locations already removed stay removed.
DROP TRIGGER IF EXISTS trip_events_clear_location ON public.trip_events;
DROP FUNCTION IF EXISTS public.trip_events_clear_location();

DROP POLICY IF EXISTS "Riders see their van" ON public.van_locations;
CREATE POLICY "Riders see their van"
  ON public.van_locations FOR SELECT TO authenticated
  USING (
    updated_at > NOW() - INTERVAL '10 minutes'
    AND EXISTS (
      SELECT 1 FROM public.daily_assignments da
      WHERE da.student_id = auth.uid()
        AND da.driver_id = van_locations.driver_id
        AND da.assignment_date = van_locations.trip_date
        AND da.attendance_status IS DISTINCT FROM 'absent'
    )
  );

CREATE OR REPLACE FUNCTION public.van_locations_stamp()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at := NOW();
  NEW.trip_date := (NOW() AT TIME ZONE 'Asia/Karachi')::DATE;
  RETURN NEW;
END;
$$;

DROP FUNCTION IF EXISTS public.van_trip_live(UUID, DATE, TEXT);
DROP FUNCTION IF EXISTS public.van_trip_running(UUID, DATE, TEXT);
