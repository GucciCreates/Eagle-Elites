-- Safety and seats: live van location, extra-ride waitlist (seat swap),
-- SOS / incident log, driver verification and the ride agreement.
--
-- Adds columns, tables and functions only. Does NOT delete or rewrite any
-- existing row. Idempotent. Rollback: supabase/rollback/20261205000000_safety_and_seats_rollback.sql
BEGIN;

-- ---------------------------------------------------------------------------
-- Stop coordinates, so a student can see how far the van is from their stop.
-- Stop names are already public; coordinates of a public stop are too.
-- ---------------------------------------------------------------------------
ALTER TABLE public.pickup_points
  ADD COLUMN IF NOT EXISTS latitude NUMERIC(9, 6),
  ADD COLUMN IF NOT EXISTS longitude NUMERIC(9, 6);

DO $$ BEGIN
  ALTER TABLE public.pickup_points
    ADD CONSTRAINT pickup_points_coordinates_valid CHECK (
      (latitude IS NULL AND longitude IS NULL)
      OR (latitude BETWEEN -90 AND 90 AND longitude BETWEEN -180 AND 180)
    );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ---------------------------------------------------------------------------
-- van_locations: the latest position of each driver while a trip is running.
-- One row per driver, overwritten every few seconds and removed when the
-- trip ends. No history is kept. Riders on that driver's trip today can read
-- it for 10 minutes after the last update; nobody else but staff.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.van_locations (
  driver_id UUID PRIMARY KEY REFERENCES public.drivers(id) ON DELETE CASCADE,
  trip_date DATE NOT NULL,
  leg TEXT NOT NULL CHECK (leg IN ('morning', 'evening')),
  latitude NUMERIC(9, 6) NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude NUMERIC(9, 6) NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  accuracy_m INTEGER CHECK (accuracy_m IS NULL OR accuracy_m BETWEEN 0 AND 100000),
  speed_kmh SMALLINT CHECK (speed_kmh IS NULL OR speed_kmh BETWEEN 0 AND 300),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.van_locations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins read van locations" ON public.van_locations;
CREATE POLICY "Admins read van locations"
  ON public.van_locations FOR ALL TO authenticated
  USING (public.is_privileged())
  WITH CHECK (public.is_privileged());

DROP POLICY IF EXISTS "Drivers share own location" ON public.van_locations;
CREATE POLICY "Drivers share own location"
  ON public.van_locations FOR ALL TO authenticated
  USING (driver_id = auth.uid() AND public.is_active_driver(auth.uid()))
  WITH CHECK (driver_id = auth.uid() AND public.is_active_driver(auth.uid()));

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

-- The server sets the date and time, never the phone.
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

DROP TRIGGER IF EXISTS van_locations_stamp ON public.van_locations;
CREATE TRIGGER van_locations_stamp
  BEFORE INSERT OR UPDATE ON public.van_locations
  FOR EACH ROW EXECUTE FUNCTION public.van_locations_stamp();

-- ---------------------------------------------------------------------------
-- extra_ride_requests: an active student asks for a seat on a day they don't
-- usually ride. They get it when a seat on their route is free: at planning
-- time, or the moment another rider marks that day "not riding" or pauses.
-- No extra charge is made by the app; the office decides any fee.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.extra_ride_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
  ride_date DATE NOT NULL,
  note TEXT CHECK (note IS NULL OR char_length(note) <= 200),
  status TEXT NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'given', 'declined', 'cancelled')),
  decided_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT extra_ride_requests_one_per_day UNIQUE (student_id, ride_date)
);

CREATE INDEX IF NOT EXISTS extra_ride_requests_waiting_idx
  ON public.extra_ride_requests (ride_date, created_at) WHERE status = 'waiting';

ALTER TABLE public.extra_ride_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins manage extra rides" ON public.extra_ride_requests;
CREATE POLICY "Admins manage extra rides"
  ON public.extra_ride_requests FOR ALL TO authenticated
  USING (public.is_privileged())
  WITH CHECK (public.is_privileged());

DROP POLICY IF EXISTS "Students read own extra rides" ON public.extra_ride_requests;
CREATE POLICY "Students read own extra rides"
  ON public.extra_ride_requests FOR SELECT TO authenticated
  USING (student_id = auth.uid());

DROP POLICY IF EXISTS "Students ask for extra rides" ON public.extra_ride_requests;
CREATE POLICY "Students ask for extra rides"
  ON public.extra_ride_requests FOR INSERT TO authenticated
  WITH CHECK (
    student_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.status = 'active' AND p.route_id IS NOT NULL
    )
  );

DROP POLICY IF EXISTS "Students withdraw own extra rides" ON public.extra_ride_requests;
CREATE POLICY "Students withdraw own extra rides"
  ON public.extra_ride_requests FOR UPDATE TO authenticated
  USING (student_id = auth.uid())
  WITH CHECK (student_id = auth.uid());

-- Students: dates from tomorrow to 14 days ahead; they can only switch a
-- request between waiting and cancelled, before the day.
CREATE OR REPLACE FUNCTION public.extra_ride_requests_guard()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_today DATE := (NOW() AT TIME ZONE 'Asia/Karachi')::DATE;
BEGIN
  -- Staff, or the seat swap below (it runs while a student marks a day off).
  IF public.is_privileged() OR current_setting('ee.seat_swap', true) = 'on' THEN
    IF TG_OP = 'UPDATE' AND NEW.status IS DISTINCT FROM OLD.status THEN NEW.decided_at := NOW(); END IF;
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.ride_date <= v_today OR NEW.ride_date > v_today + 14 THEN
      RAISE EXCEPTION 'Ask for a day from tomorrow up to two weeks ahead.' USING ERRCODE = 'check_violation';
    END IF;
    NEW.status := 'waiting';
    NEW.decided_at := NULL;
    NEW.created_at := NOW();
    RETURN NEW;
  END IF;
  -- UPDATE
  IF OLD.ride_date <= v_today THEN
    RAISE EXCEPTION 'This day has passed.' USING ERRCODE = 'check_violation';
  END IF;
  IF NOT ((OLD.status = 'waiting' AND NEW.status = 'cancelled') OR (OLD.status = 'cancelled' AND NEW.status = 'waiting')) THEN
    RAISE EXCEPTION 'Only a waiting request can be withdrawn.' USING ERRCODE = 'check_violation';
  END IF;
  NEW.id := OLD.id;
  NEW.student_id := OLD.student_id;
  NEW.ride_date := OLD.ride_date;
  NEW.decided_at := OLD.decided_at;
  -- Asking again puts the student at the back of the line.
  NEW.created_at := CASE WHEN NEW.status = 'waiting' THEN NOW() ELSE OLD.created_at END;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS extra_ride_requests_guard ON public.extra_ride_requests;
CREATE TRIGGER extra_ride_requests_guard
  BEFORE INSERT OR UPDATE ON public.extra_ride_requests
  FOR EACH ROW EXECUTE FUNCTION public.extra_ride_requests_guard();

-- Seat swap: when a planned seat is freed because its rider marked the day
-- "not riding" or paused their seat, the first student waiting for an extra
-- ride on that route and day gets it (same van, same driver). Seats removed
-- for any other reason (an admin change, a holiday) are not given away.
CREATE OR REPLACE FUNCTION public.daily_assignments_give_freed_seat()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_request public.extra_ride_requests%ROWTYPE;
BEGIN
  IF OLD.route_id IS NULL OR OLD.attendance_status IS NOT NULL
     OR OLD.assignment_date <= (NOW() AT TIME ZONE 'Asia/Karachi')::DATE THEN
    RETURN OLD;
  END IF;
  IF EXISTS (SELECT 1 FROM public.holidays h WHERE h.date = OLD.assignment_date) THEN
    RETURN OLD;
  END IF;
  IF NOT (
    EXISTS (SELECT 1 FROM public.ride_skips s WHERE s.student_id = OLD.student_id AND s.skip_date = OLD.assignment_date)
    OR EXISTS (
      SELECT 1 FROM public.seat_pauses p
      WHERE p.student_id = OLD.student_id AND OLD.assignment_date BETWEEN p.start_date AND p.end_date
    )
  ) THEN
    RETURN OLD;
  END IF;

  SELECT r.* INTO v_request
  FROM public.extra_ride_requests r
  JOIN public.profiles p ON p.id = r.student_id
  WHERE r.ride_date = OLD.assignment_date
    AND r.status = 'waiting'
    AND p.status = 'active'
    AND p.route_id = OLD.route_id
    AND NOT EXISTS (SELECT 1 FROM public.daily_assignments da WHERE da.student_id = r.student_id AND da.assignment_date = r.ride_date)
    AND NOT EXISTS (SELECT 1 FROM public.ride_skips s WHERE s.student_id = r.student_id AND s.skip_date = r.ride_date)
  ORDER BY r.created_at
  LIMIT 1
  FOR UPDATE OF r SKIP LOCKED;

  IF NOT FOUND THEN RETURN OLD; END IF;

  INSERT INTO public.daily_assignments
    (student_id, assignment_date, route_id, coaster_id, driver_id, driver_name, driver_contact, seat_confirmed)
  VALUES
    (v_request.student_id, OLD.assignment_date, OLD.route_id, OLD.coaster_id, OLD.driver_id, OLD.driver_name, OLD.driver_contact, false)
  ON CONFLICT (student_id, assignment_date) DO NOTHING;

  PERFORM set_config('ee.seat_swap', 'on', true);
  UPDATE public.extra_ride_requests SET status = 'given' WHERE id = v_request.id;
  PERFORM set_config('ee.seat_swap', 'off', true);
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS daily_assignments_give_freed_seat ON public.daily_assignments;
CREATE TRIGGER daily_assignments_give_freed_seat
  AFTER DELETE ON public.daily_assignments
  FOR EACH ROW EXECUTE FUNCTION public.daily_assignments_give_freed_seat();

-- ---------------------------------------------------------------------------
-- incidents: SOS presses and safety reports from students and drivers.
-- The reporter can read what they sent; only staff see everything. A report
-- about a driver is never shown to that driver.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.incidents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id UUID NOT NULL DEFAULT auth.uid(),
  reporter_role TEXT NOT NULL DEFAULT 'student' CHECK (reporter_role IN ('student', 'driver', 'staff')),
  kind TEXT NOT NULL CHECK (kind IN ('sos', 'accident', 'harassment', 'unsafe_driving', 'breakdown', 'other')),
  note TEXT CHECK (note IS NULL OR char_length(note) <= 1000),
  trip_date DATE NOT NULL DEFAULT (NOW() AT TIME ZONE 'Asia/Karachi')::DATE,
  driver_id UUID REFERENCES public.drivers(id) ON DELETE SET NULL,
  coaster_id UUID REFERENCES public.coasters(id) ON DELETE SET NULL,
  latitude NUMERIC(9, 6) CHECK (latitude IS NULL OR latitude BETWEEN -90 AND 90),
  longitude NUMERIC(9, 6) CHECK (longitude IS NULL OR longitude BETWEEN -180 AND 180),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'handling', 'closed')),
  handled_by UUID REFERENCES public.admin_users(id) ON DELETE SET NULL,
  handled_at TIMESTAMPTZ,
  resolution TEXT CHECK (resolution IS NULL OR char_length(resolution) <= 1000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS incidents_open_idx ON public.incidents (created_at DESC) WHERE status <> 'closed';
CREATE INDEX IF NOT EXISTS incidents_reporter_idx ON public.incidents (reporter_id, created_at DESC);

ALTER TABLE public.incidents ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins manage incidents" ON public.incidents;
CREATE POLICY "Admins manage incidents"
  ON public.incidents FOR ALL TO authenticated
  USING (public.is_privileged())
  WITH CHECK (public.is_privileged());

DROP POLICY IF EXISTS "People read own reports" ON public.incidents;
CREATE POLICY "People read own reports"
  ON public.incidents FOR SELECT TO authenticated
  USING (reporter_id = auth.uid());

DROP POLICY IF EXISTS "People send reports" ON public.incidents;
CREATE POLICY "People send reports"
  ON public.incidents FOR INSERT TO authenticated
  WITH CHECK (reporter_id = auth.uid());

-- Who, when and which trip come from the server; at most 10 reports a day.
CREATE OR REPLACE FUNCTION public.incidents_fill()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_today DATE := (NOW() AT TIME ZONE 'Asia/Karachi')::DATE;
BEGIN
  IF public.is_privileged() THEN
    NEW.reporter_role := 'staff';
    RETURN NEW;
  END IF;
  NEW.reporter_id := auth.uid();
  NEW.trip_date := v_today;
  NEW.created_at := NOW();
  NEW.status := 'open';
  NEW.handled_by := NULL;
  NEW.handled_at := NULL;
  NEW.resolution := NULL;
  IF (SELECT count(*) FROM public.incidents i WHERE i.reporter_id = NEW.reporter_id AND i.trip_date = v_today) >= 10 THEN
    RAISE EXCEPTION 'Too many reports today. Please call the office.' USING ERRCODE = 'check_violation';
  END IF;
  IF public.is_active_driver(NEW.reporter_id) THEN
    NEW.reporter_role := 'driver';
    NEW.driver_id := NEW.reporter_id;
    SELECT da.coaster_id INTO NEW.coaster_id
    FROM public.daily_assignments da
    WHERE da.driver_id = NEW.reporter_id AND da.assignment_date = v_today AND da.coaster_id IS NOT NULL
    LIMIT 1;
  ELSE
    NEW.reporter_role := 'student';
    SELECT da.driver_id, da.coaster_id INTO NEW.driver_id, NEW.coaster_id
    FROM public.daily_assignments da
    WHERE da.student_id = NEW.reporter_id AND da.assignment_date = v_today
    LIMIT 1;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS incidents_fill ON public.incidents;
CREATE TRIGGER incidents_fill
  BEFORE INSERT ON public.incidents
  FOR EACH ROW EXECUTE FUNCTION public.incidents_fill();

CREATE OR REPLACE FUNCTION public.incidents_stamp_handling()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    NEW.handled_by := auth.uid();
    NEW.handled_at := NOW();
  END IF;
  NEW.reporter_id := OLD.reporter_id;
  NEW.reporter_role := OLD.reporter_role;
  NEW.created_at := OLD.created_at;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS incidents_stamp_handling ON public.incidents;
CREATE TRIGGER incidents_stamp_handling
  BEFORE UPDATE ON public.incidents
  FOR EACH ROW EXECUTE FUNCTION public.incidents_stamp_handling();

-- ---------------------------------------------------------------------------
-- Driver checks the office has done, shown to riders as "verified" badges.
-- Dates only; the documents themselves stay with the office.
-- ---------------------------------------------------------------------------
ALTER TABLE public.drivers
  ADD COLUMN IF NOT EXISTS cnic_checked_on DATE,
  ADD COLUMN IF NOT EXISTS licence_checked_on DATE,
  ADD COLUMN IF NOT EXISTS licence_expires_on DATE,
  ADD COLUMN IF NOT EXISTS police_check_on DATE,
  ADD COLUMN IF NOT EXISTS driving_since SMALLINT;

DO $$ BEGIN
  ALTER TABLE public.drivers
    ADD CONSTRAINT drivers_driving_since_valid CHECK (driving_since IS NULL OR driving_since BETWEEN 1950 AND 2100);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- The rider's driver on a day: first name, van, checks and rating. Nothing
-- else from the drivers table (no email, no document dates) is shown.
CREATE OR REPLACE FUNCTION public.my_driver(p_date DATE)
RETURNS TABLE (
  first_name TEXT,
  coaster_number TEXT,
  driving_since SMALLINT,
  cnic_checked BOOLEAN,
  licence_valid BOOLEAN,
  police_checked BOOLEAN,
  rating NUMERIC,
  ratings INTEGER
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    split_part(d.full_name, ' ', 1),
    c.coaster_number,
    d.driving_since,
    d.cnic_checked_on IS NOT NULL,
    d.licence_checked_on IS NOT NULL AND (d.licence_expires_on IS NULL OR d.licence_expires_on >= p_date),
    d.police_check_on IS NOT NULL AND d.police_check_on >= p_date - 730,
    CASE WHEN r.n >= 3 THEN round(r.avg, 1) END,
    COALESCE(r.n, 0)::INTEGER
  FROM public.daily_assignments da
  JOIN public.drivers d ON d.id = da.driver_id
  LEFT JOIN public.coasters c ON c.id = da.coaster_id
  LEFT JOIN LATERAL (
    SELECT avg(rr.stars)::NUMERIC AS avg, count(*) AS n
    FROM public.ride_ratings rr
    WHERE rr.driver_id = d.id AND rr.trip_date > p_date - 90
  ) r ON TRUE
  WHERE da.student_id = auth.uid()
    AND da.assignment_date = p_date
  LIMIT 1
$$;
REVOKE ALL ON FUNCTION public.my_driver(DATE) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.my_driver(DATE) TO authenticated;

-- ---------------------------------------------------------------------------
-- ride_agreements: which version of the ride rules a student accepted.
-- The rules' text lives in the app (lib/ride-agreement.ts).
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ride_agreements (
  student_id UUID NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
  version SMALLINT NOT NULL CHECK (version BETWEEN 1 AND 1000),
  accepted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (student_id, version)
);

ALTER TABLE public.ride_agreements ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins read agreements" ON public.ride_agreements;
CREATE POLICY "Admins read agreements"
  ON public.ride_agreements FOR SELECT TO authenticated
  USING (public.is_privileged());

DROP POLICY IF EXISTS "Students read own agreements" ON public.ride_agreements;
CREATE POLICY "Students read own agreements"
  ON public.ride_agreements FOR SELECT TO authenticated
  USING (student_id = auth.uid());

DROP POLICY IF EXISTS "Students accept agreements" ON public.ride_agreements;
CREATE POLICY "Students accept agreements"
  ON public.ride_agreements FOR INSERT TO authenticated
  WITH CHECK (student_id = auth.uid());

CREATE OR REPLACE FUNCTION public.ride_agreements_stamp()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.accepted_at := NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS ride_agreements_stamp ON public.ride_agreements;
CREATE TRIGGER ride_agreements_stamp
  BEFORE INSERT ON public.ride_agreements
  FOR EACH ROW EXECUTE FUNCTION public.ride_agreements_stamp();

COMMIT;
