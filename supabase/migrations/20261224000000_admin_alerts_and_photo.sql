-- ---------------------------------------------------------------------------
-- Admin alerts, walk-on message fix, and passport-size student photos
-- (agreed 2026-12-21).
--
--   1. Passport-size photo:
--      - Extends student_documents.kind to allow 'photo'
--      - Adds private storage bucket 'student-photos' readable by the student,
--        any office staff (is_privileged), and active drivers (is_active_driver)
--        — keeping CNICs strictly isolated in 'student-documents'
--      - Syncs profiles.photo_path via student_documents_settle()
--      - Requires 'photo' alongside the 4 CNIC sides for new sign-ups
--        (application_ready = 5 non-rejected docs), while current active riders
--        can upload or replace their photo without losing access
--      - Exposes photo_path in driver_day() and find_their_van()
--   2. "Missed van, no seat" recorded on run_riders so Needs you alerts the
--      office to call the student.
--   3. Fixes the leftover walk-on message in run_riders_guard().
--
-- Safe to re-run. Changes no existing rider status.
-- Undo: supabase/rollback/20261224000000_admin_alerts_and_photo_rollback.sql
-- ---------------------------------------------------------------------------
BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Passport-size photo column, document kind, and private bucket
-- ---------------------------------------------------------------------------
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS photo_path TEXT;

ALTER TABLE public.student_documents
  DROP CONSTRAINT IF EXISTS student_documents_kind_check;
ALTER TABLE public.student_documents
  ADD CONSTRAINT student_documents_kind_check
  CHECK (kind IN ('cnic_front', 'cnic_back', 'guardian_front', 'guardian_back', 'uni_card', 'photo'));

DO $$ BEGIN
  IF to_regclass('storage.buckets') IS NULL THEN RETURN; END IF;
  INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  VALUES ('student-photos', 'student-photos', false, 5242880,
          ARRAY['image/jpeg', 'image/png', 'image/webp'])
  ON CONFLICT (id) DO UPDATE SET public = false;

  DROP POLICY IF EXISTS "Students upload own passport photo" ON storage.objects;
  CREATE POLICY "Students upload own passport photo" ON storage.objects FOR INSERT TO authenticated
    WITH CHECK (bucket_id = 'student-photos' AND (storage.foldername(name))[1] = auth.uid()::TEXT);

  DROP POLICY IF EXISTS "Read student passport photos" ON storage.objects;
  CREATE POLICY "Read student passport photos" ON storage.objects FOR SELECT TO authenticated
    USING (
      bucket_id = 'student-photos'
      AND (
        (storage.foldername(name))[1] = auth.uid()::TEXT
        OR public.is_privileged()
        OR public.is_active_driver(auth.uid())
      )
    );
END $$;

-- Details filled in, passport photo and all four CNIC photos in (none sent back).
CREATE OR REPLACE FUNCTION public.application_ready(p_student UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = p_student AND p.gender IS NOT NULL
      AND btrim(COALESCE(p.guardian_name, '')) <> ''
      AND btrim(COALESCE(p.guardian_relation, '')) <> ''
      AND btrim(COALESCE(p.guardian_phone, '')) <> ''
  ) AND EXISTS (SELECT 1 FROM public.student_cnics WHERE student_id = p_student)
    AND (SELECT COUNT(*) = 5 FROM public.student_documents
         WHERE student_id = p_student AND kind <> 'uni_card' AND status <> 'rejected')
$$;

-- Syncs profiles.photo_path and moves onboarding applications between
-- payment_pending and pending. Never demotes an already active rider.
CREATE OR REPLACE FUNCTION public.student_documents_settle()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.kind = 'photo' THEN
    UPDATE public.profiles
    SET photo_path = CASE WHEN NEW.status = 'rejected' THEN NULL ELSE NEW.path END
    WHERE id = NEW.student_id;
  END IF;

  IF NEW.status = 'rejected' AND NEW.kind <> 'uni_card' THEN
    UPDATE public.profiles SET status = 'payment_pending' WHERE id = NEW.student_id AND status = 'pending';
  ELSIF public.application_ready(NEW.student_id) THEN
    UPDATE public.profiles SET status = 'pending', applied_at = COALESCE(applied_at, NOW())
    WHERE id = NEW.student_id AND status = 'payment_pending';
  END IF;
  RETURN NULL;
END;
$$;

-- ---------------------------------------------------------------------------
-- 2. Missed van with no free seat: record for Needs you
-- ---------------------------------------------------------------------------
ALTER TABLE public.run_riders
  ADD COLUMN IF NOT EXISTS missed_no_seat_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS missed_no_seat_why TEXT CHECK (missed_no_seat_why IS NULL OR missed_no_seat_why IN ('last', 'full')),
  ADD COLUMN IF NOT EXISTS missed_resolved_at TIMESTAMPTZ;

CREATE OR REPLACE FUNCTION public.missed_my_van()
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_today DATE := public.pk_today();
  v_now TIME := (NOW() AT TIME ZONE 'Asia/Karachi')::TIME;
  r public.run_riders%ROWTYPE;
  v_run public.runs%ROWTYPE;
  n RECORD;
  t RECORD;
BEGIN
  SELECT * INTO r FROM public.run_riders WHERE student_id = auth.uid() AND run_date = v_today AND leg = 'evening' FOR UPDATE;
  IF r.id IS NULL OR r.status = 'skipped' OR r.dropped_at IS NOT NULL THEN
    RAISE EXCEPTION 'You have no ride home to change today.' USING ERRCODE = 'check_violation';
  END IF;
  IF COALESCE(r.stop_time, TIME '00:00') > v_now THEN
    RAISE EXCEPTION 'Your van has not left yet. It leaves at %.', to_char(r.stop_time, 'FMHH12:MI AM') USING ERRCODE = 'check_violation';
  END IF;
  IF r.missed_trip_id IS NOT NULL THEN RETURN jsonb_build_object('moved', false, 'why', 'again'); END IF;
  SELECT * INTO v_run FROM public.runs WHERE id = r.run_id;
  SELECT x.id, public.run_time_for(x.id, r.pickup_point_id, r.route_id) AS at_time INTO n
  FROM public.runs x
  WHERE v_run.home_route_id IS NOT NULL AND x.home_route_id = v_run.home_route_id AND x.sector_id = v_run.sector_id AND x.leg = 'evening' AND x.active AND x.id <> v_run.id
    AND (x.weekdays IS NULL OR EXTRACT(ISODOW FROM v_today)::SMALLINT = ANY (x.weekdays))
    AND public.run_time_for(x.id, r.pickup_point_id, r.route_id) > v_now
  ORDER BY 2 LIMIT 1;
  IF n.id IS NULL THEN
    PERFORM public.run_switch('run_admin', true);
    UPDATE public.run_riders SET missed_no_seat_at = NOW(), missed_no_seat_why = 'last', missed_resolved_at = NULL WHERE id = r.id;
    PERFORM public.run_switch('run_admin', false);
    RETURN jsonb_build_object('moved', false, 'why', 'last');
  END IF;

  PERFORM 1 FROM public.run_trips WHERE run_date = v_today AND leg = 'evening' AND public.trip_rank(id, n.id, r.pickup_point_id) IS NOT NULL ORDER BY created_at, id FOR UPDATE;
  SELECT x.id, c.coaster_number, x.driver_name, x.driver_contact INTO t
  FROM public.run_trips x LEFT JOIN public.coasters c ON c.id = x.coaster_id
  WHERE x.run_date = v_today AND x.leg = 'evening' AND x.started_at IS NULL AND public.trip_rank(x.id, n.id, r.pickup_point_id) IS NOT NULL AND public.trip_seats_left(x.id) > 0
  ORDER BY public.trip_rank(x.id, n.id, r.pickup_point_id), x.created_at, x.id LIMIT 1;
  IF t.id IS NULL THEN
    PERFORM public.run_switch('run_admin', true);
    UPDATE public.run_riders SET missed_no_seat_at = NOW(), missed_no_seat_why = 'full', missed_resolved_at = NULL WHERE id = r.id;
    PERFORM public.run_switch('run_admin', false);
    RETURN jsonb_build_object('moved', false, 'why', 'full', 'time', to_char(n.at_time, 'HH24:MI'));
  END IF;

  PERFORM public.run_switch('run_admin', true);
  UPDATE public.run_riders SET status = 'booked', run_id = n.id, trip_id = t.id, stop_time = n.at_time, missed_trip_id = r.trip_id, van_chosen = true,
    seat_confirmed = true, van_arrived_at = NULL, missed_no_seat_at = NULL, missed_no_seat_why = NULL, missed_resolved_at = NULL WHERE id = r.id;
  UPDATE public.run_riders SET marked_at = NULL, marked_by = NULL WHERE id = r.id;
  UPDATE public.weekly_schedules SET evening_run_id = n.id, evening_departure = n.at_time
  WHERE student_id = r.student_id AND week_start = v_today - (EXTRACT(ISODOW FROM v_today)::INT - 1) AND lower(day_of_week) = lower(to_char(v_today, 'FMDay'));
  PERFORM public.run_switch('run_admin', false);
  RETURN jsonb_build_object('moved', true, 'time', to_char(n.at_time, 'HH24:MI'), 'van', t.coaster_number, 'driver', t.driver_name, 'contact', t.driver_contact);
END;
$$;

-- ---------------------------------------------------------------------------
-- 3. Driver views: include photo_path in driver_day and find_their_van
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.driver_day(p_date DATE)
RETURNS JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', t.id, 'run_id', t.run_id, 'name', t.name, 'leg', t.leg, 'starts_at', t.starts_at,
    'started_at', t.started_at, 'finished_at', t.finished_at,
    'coaster_id', t.coaster_id, 'coaster_number', c.coaster_number, 'seats', c.seat_capacity,
    'headcount', t.headcount,
    'stops', (
      SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'id', q.id, 'kind', q.kind, 'position', q.n, 'time', q.stop_time,
        'pickup_point_id', q.pickup_point_id, 'route_id', q.route_id, 'name', q.name,
        'latitude', q.latitude, 'longitude', q.longitude
      ) ORDER BY q.n), '[]')
      FROM public.trip_places(t.id) q
    ),
    'riders', (
      SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'id', r.id, 'student_id', r.student_id, 'name', p.full_name, 'gender', p.gender,
        'photo_path', p.photo_path,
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

DROP FUNCTION IF EXISTS public.find_their_van(UUID, TEXT);
CREATE FUNCTION public.find_their_van(p_trip UUID, p_query TEXT)
RETURNS TABLE (student_id UUID, full_name TEXT, gender TEXT, photo_path TEXT, campus TEXT, stop_name TEXT, state TEXT, coaster_number TEXT, van_time TIME)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p.id, p.full_name::TEXT, p.gender::TEXT, p.photo_path::TEXT, ro.name::TEXT, COALESCE(r.stop_name, pp.name)::TEXT,
    CASE WHEN r.id IS NULL OR (r.status IN ('skipped', 'told') AND r.trip_id IS DISTINCT FROM p_trip) THEN 'none'
      WHEN r.trip_id IS NULL THEN 'wait'
      WHEN r.trip_id <> p_trip THEN 'other'
      WHEN r.status IN ('skipped', 'told') THEN 'off'
      ELSE 'here' END,
    c.coaster_number::TEXT, r.stop_time
  FROM public.run_trips t
  JOIN public.profiles p ON p.status = 'active' AND p.role = 'student' AND strpos(lower(p.full_name), lower(btrim(p_query))) > 0
  LEFT JOIN public.run_riders r ON r.student_id = p.id AND r.run_date = t.run_date AND r.leg = t.leg
  LEFT JOIN public.run_trips o ON o.id = r.trip_id
  LEFT JOIN public.coasters c ON c.id = o.coaster_id
  LEFT JOIN public.routes ro ON ro.id = p.route_id
  LEFT JOIN public.pickup_points pp ON pp.id = p.pickup_point_id
  WHERE t.id = p_trip AND t.run_date = public.pk_today() AND public.drives_trip(p_trip)
    AND char_length(btrim(COALESCE(p_query, ''))) >= 3
  ORDER BY (r.trip_id = p_trip) DESC NULLS LAST, p.full_name LIMIT 8
$$;

REVOKE ALL ON FUNCTION public.find_their_van(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.find_their_van(UUID, TEXT) TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 4. Fix leftover walk-on message in run_riders_guard()
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.run_riders_guard()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_new public.run_riders%ROWTYPE := NEW;
BEGIN
  IF current_setting('ee.run_admin', true) IS DISTINCT FROM 'on' AND NOT public.is_privileged() THEN
    IF public.drives_trip(OLD.trip_id) THEN
      IF OLD.run_date NOT IN (public.pk_today(), public.pk_today() - 1) THEN
        RAISE EXCEPTION 'This trip is closed.' USING ERRCODE = 'insufficient_privilege';
      END IF;
      IF v_new.status IS DISTINCT FROM OLD.status AND (v_new.status = 'skipped' OR OLD.status = 'skipped') THEN
        RAISE EXCEPTION 'This student said they are not riding. Use Find their van if they came.' USING ERRCODE = 'check_violation';
      END IF;
      NEW := OLD;
      NEW.status := v_new.status;
      NEW.told_reason := v_new.told_reason;
      NEW.van_arrived_at := v_new.van_arrived_at;
      NEW.boarded_at := v_new.boarded_at;
      NEW.dropped_at := v_new.dropped_at;
      NEW.marked_at := v_new.marked_at;
    ELSE
      NEW := OLD;
      IF OLD.status = 'booked' THEN NEW.seat_confirmed := v_new.seat_confirmed; END IF;
    END IF;
  END IF;

  IF NEW.van_arrived_at IS DISTINCT FROM OLD.van_arrived_at AND NEW.van_arrived_at IS NOT NULL THEN
    NEW.van_arrived_at := CASE WHEN OLD.van_arrived_at IS NOT NULL AND NOT public.is_privileged() THEN OLD.van_arrived_at
                               ELSE public.trip_stamp_time(NEW.van_arrived_at, NEW.run_date) END;
  END IF;
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    NEW.marked_at := public.trip_stamp_time(CASE WHEN NEW.marked_at IS DISTINCT FROM OLD.marked_at THEN NEW.marked_at END, NEW.run_date);
    NEW.marked_by := auth.uid();
    NEW.boarded_at := CASE WHEN NEW.status = 'boarded' THEN public.trip_stamp_time(COALESCE(NEW.boarded_at, NEW.marked_at), NEW.run_date) END;
    IF NEW.status <> 'boarded' THEN NEW.dropped_at := NULL; END IF;
    IF NEW.status <> 'told' THEN NEW.told_reason := NULL; END IF;
  ELSE
    NEW.boarded_at := OLD.boarded_at;
  END IF;
  IF NEW.dropped_at IS DISTINCT FROM OLD.dropped_at AND NEW.dropped_at IS NOT NULL THEN
    NEW.dropped_at := public.trip_stamp_time(NEW.dropped_at, NEW.run_date);
  END IF;

  IF NEW.seat_confirmed IS DISTINCT FROM OLD.seat_confirmed THEN
    NEW.confirmed_at := CASE WHEN NEW.seat_confirmed THEN NOW() END;
  END IF;
  RETURN NEW;
END;
$$;

NOTIFY pgrst, 'reload schema';
COMMIT;
