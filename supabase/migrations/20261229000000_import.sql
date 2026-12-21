-- ---------------------------------------------------------------------------
-- Setup > Import: the office's lists (universities, home routes, shifts, vans,
-- drivers, riders) saved together, all or nothing, with an undo.
--
--   imports       one row per import: the accounts it made and what it changed
--   save_import   writes a checked plan in one go; any problem leaves nothing
--   undo_import   puts back what is still as the import left it
--
-- Only the server (service role) can use any of this. Changes no existing row.
-- Safe to re-run. Needs 20261228000000_split_booking_days.sql first.
-- Undo: supabase/rollback/20261229000000_import_rollback.sql
-- ---------------------------------------------------------------------------
BEGIN;

CREATE TABLE IF NOT EXISTS public.imports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  -- preparing: sign-ins are being made. failed: nothing was saved.
  status TEXT NOT NULL DEFAULT 'preparing' CHECK (status IN ('preparing', 'saved', 'undone', 'failed')),
  -- Written before any account is made, so a broken import can be cleaned up:
  -- [{"id", "kind": "rider" | "driver"}]
  accounts JSONB NOT NULL DEFAULT '[]',
  -- Sign-in emails it filled in: [{"id", "from", "to"}]
  emails JSONB NOT NULL DEFAULT '[]',
  summary JSONB NOT NULL DEFAULT '{}',
  -- [{"t": table, "k": key, "b": row before | null, "a": row after | null}], kept for 30 days
  changes JSONB,
  saved_at TIMESTAMPTZ,
  undone_at TIMESTAMPTZ,
  undone_by UUID
);
CREATE INDEX IF NOT EXISTS imports_saved_idx ON public.imports (saved_at DESC);
ALTER TABLE public.imports ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.imports FROM anon, authenticated;
GRANT ALL ON public.imports TO service_role;

-- Everything an import can change, as it is right now. p_people: riders who
-- already had an account.
CREATE OR REPLACE FUNCTION public.import_state(p_people UUID[])
RETURNS TABLE (t TEXT, k TEXT, j JSONB) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT 'sectors', x.id::TEXT, to_jsonb(x) FROM public.sectors x
  UNION ALL SELECT 'routes', x.id::TEXT, to_jsonb(x) FROM public.routes x
  UNION ALL SELECT 'departure_groups', x.id::TEXT, to_jsonb(x) FROM public.departure_groups x
  UNION ALL SELECT 'home_routes', x.id::TEXT, to_jsonb(x) FROM public.home_routes x
  UNION ALL SELECT 'pickup_points', x.id::TEXT, to_jsonb(x) FROM public.pickup_points x
  UNION ALL SELECT 'home_route_sectors', x.home_route_id || ':' || x.sector_id, to_jsonb(x) FROM public.home_route_sectors x
  UNION ALL SELECT 'shifts', x.id::TEXT, to_jsonb(x) FROM public.shifts x
  UNION ALL SELECT 'coasters', x.id::TEXT, to_jsonb(x) FROM public.coasters x
  UNION ALL SELECT 'drivers', x.id::TEXT, to_jsonb(x) FROM public.drivers x
  -- Runs are worked out from the lists above; only which ones are new matters.
  UNION ALL SELECT 'runs', x.id::TEXT, jsonb_build_object('id', x.id) FROM public.runs x
  UNION ALL SELECT 'profiles', x.id::TEXT, to_jsonb(x) FROM public.profiles x WHERE x.id = ANY (p_people)
  UNION ALL SELECT 'student_documents', x.id::TEXT, to_jsonb(x) FROM public.student_documents x WHERE x.student_id = ANY (p_people)
  UNION ALL SELECT 'seat_pauses', x.id::TEXT, to_jsonb(x) FROM public.seat_pauses x WHERE x.student_id = ANY (p_people)
  UNION ALL SELECT 'ride_bookings', x.id::TEXT, to_jsonb(x) FROM public.ride_bookings x WHERE x.student_id = ANY (p_people)
  UNION ALL SELECT 'weekly_schedules', x.id::TEXT, to_jsonb(x) FROM public.weekly_schedules x
    WHERE x.student_id = ANY (p_people) AND x.week_start >= public.pk_today() - 7
$$;

CREATE OR REPLACE FUNCTION public.save_import(p_import UUID, p_plan JSONB)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public SET statement_timeout = '120s' AS $$
DECLARE
  imp public.imports%ROWTYPE;
  v_people UUID[];
  v_before JSONB;
  v_changes JSONB;
  v_claims TEXT := COALESCE(current_setting('request.jwt.claims', true), '');
  v_sub TEXT := COALESCE(current_setting('request.jwt.claim.sub', true), '');
  v_role TEXT := COALESCE(current_setting('request.jwt.claim.role', true), '');
  x RECORD;
  v_days JSONB;
  v_booked JSONB;
  v_riders INT := 0;
  v_rides INT := 0;
  v_first DATE;
  v_last DATE;
  v_result JSONB;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('ee_import'));
  SELECT * INTO imp FROM public.imports WHERE id = p_import FOR UPDATE;
  IF imp.id IS NULL OR imp.status <> 'preparing' THEN
    RAISE EXCEPTION 'This import has already finished. Please check your lists again.' USING ERRCODE = 'check_violation';
  END IF;
  -- Old personal details don't stay around.
  UPDATE public.imports SET changes = NULL, emails = '[]' WHERE changes IS NOT NULL AND saved_at < NOW() - INTERVAL '30 days';

  SELECT COALESCE(array_agg(DISTINCT id), '{}') INTO v_people FROM (
    SELECT (j ->> 'id')::UUID AS id FROM jsonb_array_elements(p_plan -> 'riders') j WHERE NOT (j ->> 'is_new')::BOOLEAN
    UNION SELECT (j ->> 'student_id')::UUID FROM jsonb_array_elements(p_plan -> 'rides') j
  ) q WHERE id NOT IN (SELECT (j ->> 'id')::UUID FROM jsonb_array_elements(imp.accounts) j);
  SELECT jsonb_agg(jsonb_build_object('t', s.t, 'k', s.k, 'j', s.j)) INTO v_before FROM public.import_state(v_people) s;

  PERFORM public.run_switch('timetable_hold', true);

  INSERT INTO public.sectors (id, name, sort_order)
  SELECT (j ->> 'id')::UUID, btrim(j ->> 'name'), (SELECT COALESCE(MAX(sort_order), 0) FROM public.sectors) + n
  FROM jsonb_array_elements(p_plan -> 'sectors') WITH ORDINALITY q(j, n);

  INSERT INTO public.routes (id, name, price, sector_id)
  SELECT (j ->> 'id')::UUID, btrim(j ->> 'name'), (j ->> 'price')::INT, (j ->> 'sector_id')::UUID
  FROM jsonb_array_elements(p_plan -> 'universities') j WHERE (j ->> 'is_new')::BOOLEAN;
  INSERT INTO public.departure_groups (university, department, active)
  SELECT btrim(j ->> 'name'), 'All programs', true FROM jsonb_array_elements(p_plan -> 'universities') j
  WHERE (j ->> 'is_new')::BOOLEAN AND NOT EXISTS (SELECT 1 FROM public.departure_groups g WHERE lower(btrim(g.university)) = lower(btrim(j ->> 'name')));
  UPDATE public.routes r SET price = (j ->> 'price')::INT, sector_id = (j ->> 'sector_id')::UUID
  FROM jsonb_array_elements(p_plan -> 'universities') j WHERE r.id = (j ->> 'id')::UUID AND NOT (j ->> 'is_new')::BOOLEAN;

  INSERT INTO public.home_routes (id, name, area_id, sort_order)
  SELECT (j ->> 'id')::UUID, btrim(j ->> 'name'), (j ->> 'area_id')::UUID, (SELECT COALESCE(MAX(sort_order), 0) FROM public.home_routes) + n
  FROM jsonb_array_elements(p_plan -> 'home_routes') WITH ORDINALITY q(j, n) WHERE (j ->> 'is_new')::BOOLEAN;
  UPDATE public.home_routes r SET area_id = (j ->> 'area_id')::UUID
  FROM jsonb_array_elements(p_plan -> 'home_routes') j WHERE r.id = (j ->> 'id')::UUID AND NOT (j ->> 'is_new')::BOOLEAN;

  -- A home route's stops serve every campus, so they belong to no single one.
  INSERT INTO public.pickup_points (id, name, route_id, home_route_id, route_position, minutes_from_first)
  SELECT (j ->> 'id')::UUID, btrim(j ->> 'name'), NULL, (j ->> 'home_route_id')::UUID, (j ->> 'position')::SMALLINT, (j ->> 'minutes')::SMALLINT
  FROM jsonb_array_elements(p_plan -> 'stops') j WHERE (j ->> 'is_new')::BOOLEAN;
  UPDATE public.pickup_points p SET route_position = (j ->> 'position')::SMALLINT, minutes_from_first = (j ->> 'minutes')::SMALLINT, active = true
  FROM jsonb_array_elements(p_plan -> 'stops') j WHERE p.id = (j ->> 'id')::UUID AND NOT (j ->> 'is_new')::BOOLEAN;

  INSERT INTO public.home_route_sectors (home_route_id, sector_id, minutes)
  SELECT (j ->> 'home_route_id')::UUID, (j ->> 'sector_id')::UUID, (j ->> 'minutes')::SMALLINT FROM jsonb_array_elements(p_plan -> 'links') j
  ON CONFLICT (home_route_id, sector_id) DO UPDATE SET minutes = EXCLUDED.minutes;

  INSERT INTO public.shifts (id, sector_id, leg, name, at_time, weekdays, active)
  SELECT (j ->> 'id')::UUID, (j ->> 'sector_id')::UUID, j ->> 'leg', btrim(j ->> 'name'), (j ->> 'time')::TIME,
    CASE WHEN jsonb_typeof(j -> 'weekdays') = 'array' THEN ARRAY(SELECT d::SMALLINT FROM jsonb_array_elements_text(j -> 'weekdays') d ORDER BY 1) END, (j ->> 'active')::BOOLEAN
  FROM jsonb_array_elements(p_plan -> 'shifts') j WHERE (j ->> 'is_new')::BOOLEAN;
  UPDATE public.shifts s SET at_time = (j ->> 'time')::TIME, active = (j ->> 'active')::BOOLEAN,
    weekdays = CASE WHEN jsonb_typeof(j -> 'weekdays') = 'array' THEN ARRAY(SELECT d::SMALLINT FROM jsonb_array_elements_text(j -> 'weekdays') d ORDER BY 1) END
  FROM jsonb_array_elements(p_plan -> 'shifts') j WHERE s.id = (j ->> 'id')::UUID AND NOT (j ->> 'is_new')::BOOLEAN;

  INSERT INTO public.coasters (id, coaster_number, vehicle_type, seat_capacity, home_route_id, sector_id)
  SELECT (j ->> 'id')::UUID, btrim(j ->> 'number'), j ->> 'type', (j ->> 'seats')::INT, (j ->> 'home_route_id')::UUID, (j ->> 'sector_id')::UUID
  FROM jsonb_array_elements(p_plan -> 'vans') j WHERE (j ->> 'is_new')::BOOLEAN;
  UPDATE public.coasters c SET vehicle_type = j ->> 'type', seat_capacity = (j ->> 'seats')::INT, home_route_id = (j ->> 'home_route_id')::UUID, sector_id = (j ->> 'sector_id')::UUID
  FROM jsonb_array_elements(p_plan -> 'vans') j WHERE c.id = (j ->> 'id')::UUID AND NOT (j ->> 'is_new')::BOOLEAN;

  INSERT INTO public.drivers (id, email, full_name, phone, cnic, usual_vehicle_id, licence_expires_on, created_by)
  SELECT (j ->> 'id')::UUID, j ->> 'email', btrim(j ->> 'name'), j ->> 'phone', j ->> 'cnic', (j ->> 'van_id')::UUID, (j ->> 'licence')::DATE, imp.created_by
  FROM jsonb_array_elements(p_plan -> 'drivers') j WHERE (j ->> 'is_new')::BOOLEAN;
  UPDATE public.drivers d SET email = j ->> 'email', full_name = btrim(j ->> 'name'), phone = COALESCE(NULLIF(j ->> 'phone', ''), d.phone), cnic = j ->> 'cnic',
    usual_vehicle_id = (j ->> 'van_id')::UUID, licence_expires_on = (j ->> 'licence')::DATE
  FROM jsonb_array_elements(p_plan -> 'drivers') j WHERE d.id = (j ->> 'id')::UUID AND NOT (j ->> 'is_new')::BOOLEAN;

  PERFORM public.run_switch('timetable_hold', false);
  PERFORM public.refresh_timetable();

  -- Riders. A new account already has an empty profile, made with the sign-in.
  INSERT INTO public.profiles (id, email, role, status, fee_status)
  SELECT (j ->> 'id')::UUID, j ->> 'email', 'student', 'incomplete', 'unpaid' FROM jsonb_array_elements(p_plan -> 'riders') j WHERE (j ->> 'is_new')::BOOLEAN
  ON CONFLICT (id) DO NOTHING;
  FOR x IN SELECT r.*, COALESCE(r.group_id, (SELECT (array_agg(g.id))[1] FROM public.departure_groups g WHERE g.university = r.institution AND g.active HAVING COUNT(*) = 1)) AS the_group
    FROM jsonb_to_recordset(p_plan -> 'riders') AS r(id UUID, name TEXT, phone TEXT, email TEXT, gender TEXT, route_id UUID, stop_id UUID, institution TEXT, group_id UUID, kind TEXT,
      ac BOOLEAN, fee_start DATE, fee_due DATE, guardian TEXT, relation TEXT, guardian_phone TEXT)
  LOOP
    BEGIN
      UPDATE public.profiles p SET full_name = btrim(x.name), phone = x.phone, email = x.email, gender = x.gender, route_id = x.route_id, requested_route_id = x.route_id,
        pickup_point_id = x.stop_id, institution = x.institution, departure_group_id = CASE WHEN p.institution = x.institution THEN COALESCE(p.departure_group_id, x.the_group) ELSE x.the_group END,
        user_type = x.kind, wants_ac = x.ac, fee_start_date = x.fee_start, fee_due_date = x.fee_due,
        guardian_name = x.guardian, guardian_relation = x.relation, guardian_phone = x.guardian_phone,
        status = 'active', waitlisted = false, approved_at = COALESCE(p.approved_at, NOW())
      WHERE p.id = x.id AND p.role = 'student';
      IF NOT FOUND THEN RAISE EXCEPTION 'the account no longer exists.' USING ERRCODE = 'check_violation'; END IF;
    EXCEPTION WHEN check_violation OR unique_violation THEN
      RAISE EXCEPTION '%: %', x.name, SQLERRM USING ERRCODE = 'check_violation';
    END;
    v_riders := v_riders + 1;
  END LOOP;

  -- Their rides, booked the same way a rider books: same rules, same cutoff.
  FOR x IN SELECT r.*, p.pickup_point_id AS point FROM jsonb_to_recordset(p_plan -> 'rides') AS r(student_id UUID, name TEXT, kind TEXT, "from" DATE, days JSONB) JOIN public.profiles p ON p.id = r.student_id
  LOOP
    BEGIN
      SELECT jsonb_object_agg(d.key, jsonb_build_object('pickup_point_id', x.point, 'morning_run_id', a.id, 'evening_run_id', b.id)) INTO v_days
      FROM jsonb_each(x.days) d
      JOIN public.runs a ON a.home_route_id = (d.value ->> 'route')::UUID AND a.shift_id = (d.value ->> 'arrival')::UUID AND a.active
      JOIN public.runs b ON b.home_route_id = (d.value ->> 'route')::UUID AND b.shift_id = (d.value ->> 'departure')::UUID AND b.active;
      IF (SELECT COUNT(*) FROM jsonb_object_keys(COALESCE(v_days, '{}'))) <> (SELECT COUNT(*) FROM jsonb_object_keys(x.days)) THEN
        RAISE EXCEPTION 'their home route has no van on one of their shifts.' USING ERRCODE = 'check_violation';
      END IF;
      PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', x.student_id, 'role', 'authenticated')::TEXT, true),
        set_config('request.jwt.claim.sub', x.student_id::TEXT, true), set_config('request.jwt.claim.role', 'authenticated', true);
      v_booked := public.book_rides(x.kind, x."from", v_days, false, false);
      PERFORM set_config('request.jwt.claims', v_claims, true), set_config('request.jwt.claim.sub', v_sub, true), set_config('request.jwt.claim.role', v_role, true);
    EXCEPTION WHEN check_violation OR insufficient_privilege THEN
      RAISE EXCEPTION '%: %', x.name, SQLERRM USING ERRCODE = 'check_violation';
    END;
    v_rides := v_rides + (v_booked ->> 'days')::INT;
    v_first := LEAST(v_first, (v_booked ->> 'first')::DATE);
    v_last := GREATEST(v_last, (v_booked ->> 'last')::DATE);
  END LOOP;

  SELECT COALESCE(jsonb_agg(jsonb_build_object('t', COALESCE(b.t, a.t), 'k', COALESCE(b.k, a.k), 'b', b.j, 'a', a.j)), '[]') INTO v_changes
  FROM (SELECT j ->> 't' AS t, j ->> 'k' AS k, j -> 'j' AS j FROM jsonb_array_elements(v_before) j) b
  FULL JOIN public.import_state(v_people) a ON a.t = b.t AND a.k = b.k
  WHERE a.j IS DISTINCT FROM b.j;

  v_result := COALESCE(p_plan -> 'summary', '{}') || jsonb_build_object('riders_saved', v_riders, 'rides', v_rides, 'first', v_first, 'last', v_last);
  UPDATE public.imports SET status = 'saved', saved_at = clock_timestamp(), changes = v_changes, summary = v_result WHERE id = p_import;
  INSERT INTO public.admin_activity_log (admin_id, action, details) VALUES (imp.created_by, 'Imported lists', v_result);
  RETURN v_result;
END;
$$;

-- Puts back one changed row, column by column: only what is still as the
-- import left it. Returns false when something had been changed since.
CREATE OR REPLACE FUNCTION public.import_put_back(p_table TEXT, p_before JSONB, p_after JSONB)
RETURNS BOOLEAN LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_where TEXT := CASE p_table WHEN 'home_route_sectors' THEN 'x.home_route_id = ($1 ->> ''home_route_id'')::UUID AND x.sector_id = ($1 ->> ''sector_id'')::UUID' ELSE 'x.id = ($1 ->> ''id'')::UUID' END;
  v_now JSONB;
  v_columns TEXT[];
  v_changed INT;
BEGIN
  EXECUTE format('SELECT to_jsonb(x) FROM public.%I x WHERE %s FOR UPDATE', p_table, v_where) INTO v_now USING p_after;
  IF v_now IS NULL THEN RETURN false; END IF;
  SELECT COUNT(*), COALESCE(array_agg(key) FILTER (WHERE v_now -> key IS NOT DISTINCT FROM p_after -> key), '{}') INTO v_changed, v_columns
  FROM jsonb_object_keys(p_after) key WHERE p_before -> key IS DISTINCT FROM p_after -> key;
  IF cardinality(v_columns) > 0 THEN
    EXECUTE format('UPDATE public.%1$I x SET %2$s FROM jsonb_populate_record(NULL::public.%1$I, $2) o WHERE %3$s', p_table,
      (SELECT string_agg(format('%1$I = o.%1$I', c), ', ') FROM unnest(v_columns) c), v_where) USING p_after, p_before;
  END IF;
  RETURN cardinality(v_columns) = v_changed;
END;
$$;

CREATE OR REPLACE FUNCTION public.undo_import(p_import UUID, p_by UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public SET statement_timeout = '120s' AS $$
DECLARE
  imp public.imports%ROWTYPE;
  v_riders UUID[];
  v_drivers UUID[];
  -- Riders whose rides it booked or changed.
  v_moved UUID[];
  v_new JSONB;
  v_runs UUID[]; v_vans UUID[]; v_points UUID[]; v_places UUID[]; v_homes UUID[]; v_shifts UUID[]; v_sectors UUID[]; v_groups UUID[];
  v_who TEXT;
  v_left INT := 0;
  v_settle JSONB := '[]';
  x RECORD;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('ee_import'));
  SELECT * INTO imp FROM public.imports WHERE id = p_import FOR UPDATE;
  IF imp.id IS NULL OR imp.status <> 'saved' THEN RAISE EXCEPTION 'This import has already been undone.' USING ERRCODE = 'check_violation'; END IF;
  IF imp.changes IS NULL OR imp.saved_at < NOW() - INTERVAL '30 days' THEN RAISE EXCEPTION 'An import can be undone for 30 days. This one is older.' USING ERRCODE = 'check_violation'; END IF;
  IF EXISTS (SELECT 1 FROM public.imports WHERE status = 'saved' AND saved_at > imp.saved_at) THEN RAISE EXCEPTION 'There is a newer import. Undo that one first.' USING ERRCODE = 'check_violation'; END IF;

  SELECT COALESCE(array_agg((j ->> 'id')::UUID) FILTER (WHERE j ->> 'kind' = 'rider'), '{}'), COALESCE(array_agg((j ->> 'id')::UUID) FILTER (WHERE j ->> 'kind' = 'driver'), '{}')
  INTO v_riders, v_drivers FROM jsonb_array_elements(imp.accounts) j;
  SELECT jsonb_object_agg(q.t, q.ids) INTO v_new FROM (SELECT j ->> 't' AS t, jsonb_agg(j ->> 'k') AS ids FROM jsonb_array_elements(imp.changes) j WHERE j -> 'b' = 'null' GROUP BY 1) q;
  v_new := COALESCE(v_new, '{}');
  v_runs := ARRAY(SELECT jsonb_array_elements_text(v_new -> 'runs')::UUID);
  v_vans := ARRAY(SELECT jsonb_array_elements_text(v_new -> 'coasters')::UUID);
  v_points := ARRAY(SELECT jsonb_array_elements_text(v_new -> 'pickup_points')::UUID);
  v_places := ARRAY(SELECT jsonb_array_elements_text(v_new -> 'routes')::UUID);
  v_homes := ARRAY(SELECT jsonb_array_elements_text(v_new -> 'home_routes')::UUID);
  v_shifts := ARRAY(SELECT jsonb_array_elements_text(v_new -> 'shifts')::UUID);
  v_sectors := ARRAY(SELECT jsonb_array_elements_text(v_new -> 'sectors')::UUID);
  v_groups := ARRAY(SELECT jsonb_array_elements_text(v_new -> 'departure_groups')::UUID);
  SELECT v_riders || COALESCE(array_agg(DISTINCT (COALESCE(NULLIF(j -> 'a', 'null'), j -> 'b') ->> 'student_id')::UUID), '{}') INTO v_moved
  FROM jsonb_array_elements(imp.changes) j WHERE j ->> 't' = 'weekly_schedules';

  -- Once it is in real use, undoing would lose records.
  IF EXISTS (SELECT 1 FROM public.run_trips t WHERE t.started_at >= imp.saved_at AND (t.run_id = ANY (v_runs) OR t.coaster_id = ANY (v_vans) OR t.driver_id = ANY (v_drivers)
       OR EXISTS (SELECT 1 FROM public.run_riders r WHERE r.trip_id = t.id AND r.student_id = ANY (v_moved))))
     OR EXISTS (SELECT 1 FROM public.run_riders WHERE status NOT IN ('booked', 'skipped') AND (run_id = ANY (v_runs) OR student_id = ANY (v_riders)))
     OR EXISTS (SELECT 1 FROM public.daily_assignments WHERE attendance_status IS NOT NULL AND (student_id = ANY (v_riders) OR driver_id = ANY (v_drivers) OR coaster_id = ANY (v_vans))) THEN
    RAISE EXCEPTION 'A van has already driven with these lists, so they can''t be undone. Change what is wrong under Setup instead.' USING ERRCODE = 'check_violation';
  END IF;
  IF EXISTS (SELECT 1 FROM public.fee_payments WHERE student_id = ANY (v_riders)) OR EXISTS (SELECT 1 FROM public.fee_receipts WHERE student_id = ANY (v_riders))
     OR EXISTS (SELECT 1 FROM public.fee_payments f JOIN jsonb_array_elements(imp.changes) j ON j ->> 't' = 'profiles' AND j ->> 'k' = f.student_id::TEXT WHERE f.recorded_at >= imp.saved_at) THEN
    RAISE EXCEPTION 'Fees have been paid by riders on these lists, so they can''t be undone. Change what is wrong under Setup instead.' USING ERRCODE = 'check_violation';
  END IF;
  IF EXISTS (SELECT 1 FROM public.vehicle_checks WHERE driver_id = ANY (v_drivers) OR coaster_id = ANY (v_vans))
     OR EXISTS (SELECT 1 FROM public.vehicle_expenses WHERE driver_id = ANY (v_drivers) OR coaster_id = ANY (v_vans)) THEN
    RAISE EXCEPTION 'Van checks or expenses are recorded for these drivers or vans, so they can''t be undone.' USING ERRCODE = 'check_violation';
  END IF;
  IF EXISTS (SELECT 1 FROM public.student_documents WHERE student_id = ANY (v_riders)) THEN
    RAISE EXCEPTION 'A rider on these lists has sent their photos, so they can''t be undone.' USING ERRCODE = 'check_violation';
  END IF;

  PERFORM public.run_switch('timetable_hold', true);
  PERFORM public.run_switch('run_admin', true);

  -- Vans planned with these lists but not driven yet.
  SELECT COALESCE(jsonb_agg(DISTINCT jsonb_build_object('s', r.student_id, 'd', r.run_date)), '[]') INTO v_settle FROM public.run_riders r LEFT JOIN public.run_trips t ON t.id = r.trip_id
  WHERE r.run_date >= public.pk_today() AND r.student_id <> ALL (v_riders)
    AND (r.run_id = ANY (v_runs) OR t.run_id = ANY (v_runs) OR t.coaster_id = ANY (v_vans) OR t.driver_id = ANY (v_drivers) OR r.student_id = ANY (v_moved));
  DELETE FROM public.run_riders WHERE student_id = ANY (v_riders) OR run_id = ANY (v_runs) OR pickup_point_id = ANY (v_points);
  DELETE FROM public.run_trips WHERE started_at IS NULL AND (run_id = ANY (v_runs) OR coaster_id = ANY (v_vans) OR driver_id = ANY (v_drivers));
  DELETE FROM public.shift_plans p WHERE EXISTS (SELECT 1 FROM unnest(v_vans || v_drivers || v_runs) AS c(id) WHERE strpos(p.vans::TEXT, c.id::TEXT) > 0);

  -- Riders who were already here: their bookings, then their days.
  INSERT INTO public.ride_bookings SELECT (jsonb_populate_record(NULL::public.ride_bookings, j -> 'b')).* FROM jsonb_array_elements(imp.changes) j WHERE j ->> 't' = 'ride_bookings' AND j -> 'a' = 'null'
  ON CONFLICT (id) DO NOTHING;
  FOR x IN SELECT NULLIF(j -> 'b', 'null') AS b, NULLIF(j -> 'a', 'null') AS a, w AS now_row, w.id AS now_id
    FROM jsonb_array_elements(imp.changes) j LEFT JOIN public.weekly_schedules w ON w.id = (j ->> 'k')::UUID WHERE j ->> 't' = 'weekly_schedules'
  LOOP
    IF x.a IS NOT NULL AND (x.now_id IS NULL OR NOT public.same_ride_day(x.now_row, jsonb_build_object('pickup_point_id', x.a -> 'pickup_point_id', 'morning_run_id', x.a -> 'morning_run_id',
         'evening_run_id', x.a -> 'evening_run_id', 'morning', x.a -> 'morning_departure', 'evening', x.a -> 'evening_departure'))) THEN
      -- The rider or the office changed that day since: it stays.
      v_left := v_left + 1;
      CONTINUE;
    END IF;
    IF x.b IS NULL THEN DELETE FROM public.weekly_schedules WHERE id = x.now_id;
    ELSIF x.a IS NULL THEN INSERT INTO public.weekly_schedules SELECT (jsonb_populate_record(NULL::public.weekly_schedules, x.b)).* ON CONFLICT DO NOTHING;
    ELSE
      UPDATE public.weekly_schedules w SET pickup_point_id = o.pickup_point_id, morning_departure = o.morning_departure, evening_departure = o.evening_departure, morning_run_id = o.morning_run_id,
        evening_run_id = o.evening_run_id, booking_id = o.booking_id, by_hand = o.by_hand, change_count = o.change_count, last_changed_at = o.last_changed_at
      FROM jsonb_populate_record(NULL::public.weekly_schedules, x.b) o WHERE w.id = x.now_id;
    END IF;
    v_settle := v_settle || jsonb_build_object('s', COALESCE(x.b, x.a) ->> 'student_id', 'd', public.schedule_row_date((COALESCE(x.b, x.a) ->> 'week_start')::DATE, COALESCE(x.b, x.a) ->> 'day_of_week'));
  END LOOP;
  DELETE FROM public.ride_bookings b USING jsonb_array_elements(imp.changes) j WHERE j ->> 't' = 'ride_bookings' AND j -> 'b' = 'null' AND b.id = (j ->> 'k')::UUID;

  -- Everything that was changed goes back, people first.
  FOR x IN SELECT j ->> 't' AS t, j -> 'b' AS b, j -> 'a' AS a FROM jsonb_array_elements(imp.changes) j
    WHERE j -> 'b' <> 'null' AND j -> 'a' <> 'null' AND j ->> 't' NOT IN ('weekly_schedules', 'runs')
    ORDER BY array_position(ARRAY['profiles', 'student_documents', 'seat_pauses', 'ride_bookings', 'drivers', 'coasters', 'shifts', 'home_route_sectors', 'pickup_points', 'home_routes', 'routes', 'departure_groups', 'sectors'], j ->> 't')
  LOOP
    IF NOT public.import_put_back(x.t, x.b, x.a) THEN v_left := v_left + 1; END IF;
  END LOOP;
  DELETE FROM public.seat_pauses s USING jsonb_array_elements(imp.changes) j WHERE j ->> 't' = 'seat_pauses' AND j -> 'b' = 'null' AND s.id = (j ->> 'k')::UUID;
  INSERT INTO public.seat_pauses SELECT (jsonb_populate_record(NULL::public.seat_pauses, j -> 'b')).* FROM jsonb_array_elements(imp.changes) j WHERE j ->> 't' = 'seat_pauses' AND j -> 'a' = 'null'
  ON CONFLICT (id) DO NOTHING;

  -- The people it added.
  DELETE FROM public.daily_assignments WHERE student_id = ANY (v_riders);
  DELETE FROM public.weekly_schedules WHERE student_id = ANY (v_riders);
  DELETE FROM public.profiles WHERE id = ANY (v_riders);
  DELETE FROM public.drivers WHERE id = ANY (v_drivers);

  -- Someone else started using what it added.
  SELECT p.full_name INTO v_who FROM public.profiles p
  WHERE p.route_id = ANY (v_places) OR p.requested_route_id = ANY (v_places) OR p.pickup_point_id = ANY (v_points) OR p.departure_group_id = ANY (v_groups)
    OR EXISTS (SELECT 1 FROM public.weekly_schedules w WHERE w.student_id = p.id AND (w.pickup_point_id = ANY (v_points) OR w.morning_run_id = ANY (v_runs) OR w.evening_run_id = ANY (v_runs)))
  ORDER BY p.full_name LIMIT 1;
  IF FOUND THEN
    RAISE EXCEPTION '% uses a university, stop or shift from these lists. Move them first, then undo.', COALESCE(NULLIF(btrim(v_who), ''), 'A new rider') USING ERRCODE = 'check_violation';
  END IF;

  -- What it added, children first.
  DELETE FROM public.run_stops WHERE run_id = ANY (v_runs) OR pickup_point_id = ANY (v_points) OR route_id = ANY (v_places);
  DELETE FROM public.runs WHERE id = ANY (v_runs);
  DELETE FROM public.shifts WHERE id = ANY (v_shifts);
  DELETE FROM public.home_route_sectors h WHERE h.home_route_id || ':' || h.sector_id IN (SELECT jsonb_array_elements_text(v_new -> 'home_route_sectors'));
  DELETE FROM public.coasters WHERE id = ANY (v_vans);
  DELETE FROM public.pickup_points WHERE id = ANY (v_points);
  UPDATE public.home_routes h SET near = ARRAY(SELECT n FROM unnest(h.near) n WHERE n <> ALL (v_homes)) WHERE h.near && v_homes;
  DELETE FROM public.home_routes WHERE id = ANY (v_homes);
  DELETE FROM public.departure_groups WHERE id = ANY (v_groups);
  DELETE FROM public.routes WHERE id = ANY (v_places);
  DELETE FROM public.sectors WHERE id = ANY (v_sectors);

  PERFORM public.run_switch('run_admin', false);
  PERFORM public.run_switch('timetable_hold', false);
  PERFORM public.refresh_timetable();
  -- Days that already had vans: back to where they were.
  FOR x IN SELECT DISTINCT (j ->> 's')::UUID AS s, (j ->> 'd')::DATE AS d FROM jsonb_array_elements(v_settle) j ORDER BY 2, 1 LOOP
    PERFORM public.settle_ride_day(x.s, x.d);
  END LOOP;

  UPDATE public.imports SET status = 'undone', undone_at = NOW(), undone_by = p_by, changes = NULL WHERE id = p_import;
  INSERT INTO public.admin_activity_log (admin_id, action, details) VALUES (p_by, 'Undid an import', jsonb_build_object('riders', cardinality(v_riders), 'drivers', cardinality(v_drivers), 'left', v_left));
  RETURN jsonb_build_object('left', v_left, 'accounts', imp.accounts, 'emails', imp.emails);
END;
$$;

DO $$ DECLARE f TEXT; BEGIN
  FOREACH f IN ARRAY ARRAY['import_state(uuid[])', 'save_import(uuid, jsonb)', 'import_put_back(text, jsonb, jsonb)', 'undo_import(uuid, uuid)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO service_role', f);
  END LOOP;
END $$;

NOTIFY pgrst, 'reload schema';
COMMIT;
