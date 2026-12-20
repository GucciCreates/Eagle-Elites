-- Undoes 20261223000000_sector_board.sql: runs are made by hand again, a van
-- takes one run, and drivers can add walk-ons as before. Past rides stay.
-- Runs made from shifts are switched off, not deleted. Home routes, sectors
-- and shifts are deleted, with the stops' place on them.
BEGIN;
DROP TRIGGER IF EXISTS timetable_changed ON public.routes;
DROP TRIGGER IF EXISTS timetable_changed_new ON public.routes;
DROP TRIGGER IF EXISTS timetable_changed ON public.pickup_points;
UPDATE public.runs SET active = false, name = left(name, 60) WHERE from_shift;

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

CREATE OR REPLACE FUNCTION public.place_rider(p_student UUID, p_date DATE, p_leg TEXT, p_trip UUID DEFAULT NULL)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_was TEXT := COALESCE(current_setting('ee.run_admin', true), 'off');
  v_old public.run_riders%ROWTYPE;
  v_run UUID;
  v_point UUID;
  v_route UUID;
  v_off BOOLEAN;
  v_trip UUID := p_trip;
BEGIN
  SELECT * INTO v_old FROM public.run_riders WHERE student_id = p_student AND run_date = p_date AND leg = p_leg FOR UPDATE;
  IF v_old.id IS NOT NULL AND (v_old.status NOT IN ('booked', 'skipped') OR v_old.van_arrived_at IS NOT NULL) THEN RETURN; END IF;

  SELECT CASE p_leg WHEN 'morning' THEN w.morning_run_id ELSE w.evening_run_id END, COALESCE(w.pickup_point_id, p.pickup_point_id), p.route_id
  INTO v_run, v_point, v_route
  FROM public.profiles p
  JOIN public.weekly_schedules w ON w.student_id = p.id
    AND w.week_start = p_date - (EXTRACT(ISODOW FROM p_date)::INT - 1)
    AND lower(w.day_of_week) = lower(to_char(p_date, 'FMDay'))
  WHERE p.id = p_student AND p.status = 'active';

  PERFORM public.run_switch('run_admin', true);
  IF v_run IS NULL THEN
    DELETE FROM public.run_riders WHERE id = v_old.id;
    PERFORM public.run_switch('run_admin', v_was = 'on');
    RETURN;
  END IF;

  v_off := public.is_day_off(p_student, p_date);
  IF v_trip IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.run_trips WHERE id = v_trip AND run_id = v_run AND run_date = p_date) THEN
    RAISE EXCEPTION 'That van is not on this student''s run.' USING ERRCODE = 'check_violation';
  END IF;
  -- Keep the van they already have.
  IF v_trip IS NULL AND v_old.run_id = v_run AND v_old.trip_id IS NOT NULL
     AND (v_old.status = 'booked' OR v_off OR public.trip_seats_left(v_old.trip_id) > 0) THEN
    v_trip := v_old.trip_id;
  END IF;
  IF v_trip IS NULL THEN
    -- One at a time, so two students can't take the last seat together.
    PERFORM 1 FROM public.run_trips WHERE run_id = v_run AND run_date = p_date ORDER BY created_at, id FOR UPDATE;
    SELECT t.id INTO v_trip FROM public.run_trips t
    WHERE t.run_id = v_run AND t.run_date = p_date AND t.started_at IS NULL
      AND (v_off OR public.trip_seats_left(t.id) > 0)
    ORDER BY t.created_at, t.id LIMIT 1;
  END IF;

  INSERT INTO public.run_riders AS r (student_id, run_date, leg, run_id, trip_id, route_id, pickup_point_id, stop_name, stop_time, status)
  VALUES (p_student, p_date, p_leg, v_run, v_trip, v_route, v_point,
    (SELECT name FROM public.pickup_points WHERE id = v_point),
    public.run_time_for(v_run, v_point, v_route),
    CASE WHEN v_off THEN 'skipped' ELSE 'booked' END)
  ON CONFLICT (student_id, run_date, leg) DO UPDATE SET
    run_id = EXCLUDED.run_id, trip_id = EXCLUDED.trip_id, route_id = EXCLUDED.route_id, pickup_point_id = EXCLUDED.pickup_point_id,
    stop_name = EXCLUDED.stop_name, stop_time = EXCLUDED.stop_time, status = EXCLUDED.status,
    -- A different run has to be confirmed again.
    seat_confirmed = r.seat_confirmed AND r.run_id = EXCLUDED.run_id;
  PERFORM public.run_switch('run_admin', v_was = 'on');
END;
$$;

CREATE OR REPLACE FUNCTION public.publish_runs(p_date DATE, p_trips JSONB, p_places JSONB DEFAULT '[]', p_drop JSONB DEFAULT '[]')
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE x RECORD;
BEGIN
  IF NOT public.is_privileged() OR NOT public.admin_may('operations') THEN
    RAISE EXCEPTION 'Only operations staff can publish runs.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_date < public.pk_today() THEN RAISE EXCEPTION 'That day is over.' USING ERRCODE = 'check_violation'; END IF;
  IF EXISTS (SELECT 1 FROM public.holidays WHERE date = p_date) THEN RAISE EXCEPTION 'That is a no-service day.' USING ERRCODE = 'check_violation'; END IF;

  FOR x IN SELECT t.id, t.name, t.started_at, c.coaster_number FROM jsonb_array_elements_text(p_drop) AS j(id)
    JOIN public.run_trips t ON t.id = j.id::UUID AND t.run_date = p_date LEFT JOIN public.coasters c ON c.id = t.coaster_id FOR UPDATE OF t
  LOOP
    IF x.started_at IS NOT NULL OR EXISTS (SELECT 1 FROM public.run_riders WHERE trip_id = x.id AND status = 'boarded') THEN
      RAISE EXCEPTION '% has already started %, so it can''t be taken off.', COALESCE(x.coaster_number, 'That van'), x.name USING ERRCODE = 'check_violation';
    END IF;
    DELETE FROM public.run_trips WHERE id = x.id;
  END LOOP;

  FOR x IN SELECT r.id AS run_id, r.name, r.leg, r.active, r.weekdays, c.id AS coaster_id, d.id AS driver_id, d.full_name, d.phone,
      (SELECT MIN(s.stop_time) FROM public.run_stops s WHERE s.run_id = r.id AND s.kind = CASE r.leg WHEN 'morning' THEN 'stop' ELSE 'campus' END) AS starts_at
    FROM jsonb_to_recordset(p_trips) AS j(run_id UUID, coaster_id UUID, driver_id UUID)
    LEFT JOIN public.runs r ON r.id = j.run_id LEFT JOIN public.coasters c ON c.id = j.coaster_id
    LEFT JOIN public.drivers d ON d.id = j.driver_id AND d.active
  LOOP
    IF x.run_id IS NULL OR x.coaster_id IS NULL OR x.driver_id IS NULL THEN
      RAISE EXCEPTION 'Every van needs a run and an active driver.' USING ERRCODE = 'check_violation';
    END IF;
    IF NOT x.active OR (x.weekdays IS NOT NULL AND NOT EXTRACT(ISODOW FROM p_date)::SMALLINT = ANY (x.weekdays)) THEN
      RAISE EXCEPTION '% does not run that day.', x.name USING ERRCODE = 'check_violation';
    END IF;
    INSERT INTO public.run_trips AS t (run_id, run_date, leg, name, starts_at, coaster_id, driver_id, driver_name, driver_contact)
    VALUES (x.run_id, p_date, x.leg, x.name, x.starts_at, x.coaster_id, x.driver_id, x.full_name, x.phone)
    ON CONFLICT (run_id, run_date, coaster_id) DO UPDATE SET
      driver_id = EXCLUDED.driver_id, driver_name = EXCLUDED.driver_name, driver_contact = EXCLUDED.driver_contact, name = EXCLUDED.name, starts_at = EXCLUDED.starts_at
    WHERE t.started_at IS NULL;
  END LOOP;

  FOR x IN SELECT j.student_id, r.leg, t.id AS trip_id
    FROM jsonb_to_recordset(p_places) AS j(student_id UUID, run_id UUID, coaster_id UUID)
    JOIN public.runs r ON r.id = j.run_id
    JOIN public.run_trips t ON t.run_id = j.run_id AND t.run_date = p_date AND t.coaster_id = j.coaster_id
  LOOP
    PERFORM public.place_rider(x.student_id, p_date, x.leg, x.trip_id);
  END LOOP;

  -- Everyone else who picked a run, plus anyone whose choice has changed.
  FOR x IN
    SELECT DISTINCT q.student_id, q.leg, q.full_name FROM (
      SELECT w.student_id, l.leg, p.full_name
      FROM public.weekly_schedules w
      JOIN public.profiles p ON p.id = w.student_id AND p.status = 'active'
      CROSS JOIN LATERAL (VALUES ('morning', w.morning_run_id), ('evening', w.evening_run_id)) AS l(leg, run_id)
      WHERE l.run_id IS NOT NULL AND w.week_start = p_date - (EXTRACT(ISODOW FROM p_date)::INT - 1)
        AND lower(w.day_of_week) = lower(to_char(p_date, 'FMDay'))
      UNION ALL
      SELECT rr.student_id, rr.leg, p.full_name FROM public.run_riders rr JOIN public.profiles p ON p.id = rr.student_id WHERE rr.run_date = p_date
    ) q ORDER BY q.full_name, q.student_id
  LOOP
    PERFORM public.place_rider(x.student_id, p_date, x.leg);
  END LOOP;

  SELECT t.id, c.coaster_number, t.name INTO x FROM public.run_trips t JOIN public.coasters c ON c.id = t.coaster_id
  WHERE t.run_date = p_date AND public.trip_seats_left(t.id) < 0 LIMIT 1;
  IF FOUND THEN
    RAISE EXCEPTION '% has more riders than seats on %. Choose a bigger van or add one.', x.coaster_number, x.name USING ERRCODE = 'check_violation';
  END IF;

  RETURN (SELECT jsonb_build_object(
    'trips', (SELECT COUNT(*) FROM public.run_trips WHERE run_date = p_date),
    'riders', COUNT(*) FILTER (WHERE trip_id IS NOT NULL AND status <> 'skipped'),
    'waiting', COUNT(*) FILTER (WHERE trip_id IS NULL AND status = 'booked'),
    'skipped', COUNT(*) FILTER (WHERE status = 'skipped'))
    FROM public.run_riders WHERE run_date = p_date);
END;
$$;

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

CREATE OR REPLACE FUNCTION public.add_walk_on(p_trip UUID, p_student UUID, p_point UUID DEFAULT NULL, p_at TIMESTAMPTZ DEFAULT NULL)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  t public.run_trips%ROWTYPE;
  v_old public.run_riders%ROWTYPE;
  v_student public.profiles%ROWTYPE;
  v_point UUID;
  v_at TIMESTAMPTZ;
  v_id UUID;
BEGIN
  SELECT * INTO t FROM public.run_trips WHERE id = p_trip FOR UPDATE;
  IF t.id IS NULL OR NOT public.drives_trip(p_trip) OR t.run_date <> public.pk_today() THEN
    RAISE EXCEPTION 'You can only add riders to your own trip today.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  SELECT * INTO v_student FROM public.profiles WHERE id = p_student AND status = 'active';
  IF v_student.id IS NULL THEN
    RAISE EXCEPTION 'Only active students can board.' USING ERRCODE = 'check_violation';
  END IF;
  SELECT * INTO v_old FROM public.run_riders WHERE student_id = p_student AND run_date = t.run_date AND leg = t.leg FOR UPDATE;
  IF v_old.status = 'boarded' THEN
    RAISE EXCEPTION '%', CASE WHEN v_old.trip_id = p_trip THEN 'Already on this van.' ELSE 'Already marked on another van today.' END USING ERRCODE = 'check_violation';
  END IF;
  -- A booked rider on this trip already has a seat counted.
  IF NOT COALESCE(v_old.trip_id = p_trip AND v_old.status = 'booked', false) AND public.trip_seats_left(p_trip) <= 0 THEN
    RAISE EXCEPTION 'Every seat on this van is taken.' USING ERRCODE = 'check_violation';
  END IF;
  v_point := COALESCE(p_point, v_old.pickup_point_id, v_student.pickup_point_id);
  v_at := public.trip_stamp_time(p_at, t.run_date);

  PERFORM public.run_switch('run_admin', true);
  INSERT INTO public.run_riders AS r
    (student_id, run_date, leg, run_id, trip_id, route_id, pickup_point_id, stop_name, stop_time, status, walk_on, before_walk_on, boarded_at, marked_at, marked_by)
  VALUES (p_student, t.run_date, t.leg, t.run_id, p_trip, v_student.route_id, v_point,
    (SELECT name FROM public.pickup_points WHERE id = v_point), public.run_time_for(t.run_id, v_point, v_student.route_id),
    'boarded', true, NULL, v_at, v_at, auth.uid())
  ON CONFLICT (student_id, run_date, leg) DO UPDATE SET
    before_walk_on = jsonb_build_object('run_id', r.run_id, 'trip_id', r.trip_id, 'pickup_point_id', r.pickup_point_id, 'stop_name', r.stop_name,
      'stop_time', r.stop_time, 'status', r.status, 'told_reason', r.told_reason, 'van_arrived_at', r.van_arrived_at, 'marked_at', r.marked_at),
    run_id = EXCLUDED.run_id, trip_id = EXCLUDED.trip_id, pickup_point_id = EXCLUDED.pickup_point_id, stop_name = EXCLUDED.stop_name,
    stop_time = EXCLUDED.stop_time, status = 'boarded', walk_on = true, van_arrived_at = NULL, marked_at = EXCLUDED.marked_at, boarded_at = EXCLUDED.boarded_at
  RETURNING r.id INTO v_id;
  PERFORM public.run_switch('run_admin', false);
  RETURN v_id;
END;
$$;

DROP FUNCTION IF EXISTS public.missed_my_van(), public.save_headcount(UUID, INTEGER, TIMESTAMPTZ), public.find_their_van(UUID, TEXT), public.trip_places(UUID),
  public.trip_rank(UUID, UUID, UUID), public.add_place(TEXT, INTEGER, UUID), public.switch_run(UUID, BOOLEAN), public.save_shift(UUID, JSONB), public.save_home_route(UUID, JSONB);
DROP TABLE IF EXISTS public.shift_plans, public.trip_loads;
ALTER TABLE public.run_riders DROP COLUMN IF EXISTS van_chosen, DROP COLUMN IF EXISTS missed_trip_id;
ALTER TABLE public.run_trips DROP COLUMN IF EXISTS headcount, DROP COLUMN IF EXISTS headcount_at;
ALTER TABLE public.coasters DROP COLUMN IF EXISTS home_route_id, DROP COLUMN IF EXISTS sector_id;
DROP INDEX IF EXISTS public.runs_shift_route_once;
ALTER TABLE public.runs DROP CONSTRAINT IF EXISTS runs_name_check, DROP COLUMN IF EXISTS home_route_id, DROP COLUMN IF EXISTS sector_id, DROP COLUMN IF EXISTS shift_id,
  DROP COLUMN IF EXISTS from_shift, DROP COLUMN IF EXISTS kept_off;
ALTER TABLE public.runs ADD CONSTRAINT runs_name_check CHECK (char_length(btrim(name)) BETWEEN 1 AND 60);
DROP TABLE IF EXISTS public.shift_times, public.shifts, public.home_route_sectors;
ALTER TABLE public.pickup_points DROP COLUMN IF EXISTS home_route_id, DROP COLUMN IF EXISTS route_position, DROP COLUMN IF EXISTS minutes_from_first;
DROP TABLE IF EXISTS public.home_routes;
ALTER TABLE public.routes DROP COLUMN IF EXISTS sector_id;
DROP TABLE IF EXISTS public.sectors;
DROP FUNCTION IF EXISTS public.timetable_changed(), public.refresh_timetable(), public.timetable_wanted(), public.must_run_operations();

NOTIFY pgrst, 'reload schema';
COMMIT;
