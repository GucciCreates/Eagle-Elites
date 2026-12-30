-- ---------------------------------------------------------------------------
-- Subsectors (the owner's answers of 2026-12-22).
--
-- A subsector is the part of a home area where students live: Wah Cantt has
-- Gadwal, Qaiser Karyana and so on. A student picks the area, then the
-- subsector, then the exact stop only where a subsector has more than one.
--
-- One van still does a whole home route in road order, so a subsector is a
-- name on its stops. A stop without one is its own subsector.
--
-- Adds one column and replaces two functions. Changes no existing row, and
-- works with the app version before it. Safe to re-run.
-- Undo: supabase/rollback/20261231000000_subsectors_rollback.sql
-- ---------------------------------------------------------------------------
BEGIN;

ALTER TABLE public.pickup_points ADD COLUMN IF NOT EXISTS subsector TEXT;
ALTER TABLE public.pickup_points DROP CONSTRAINT IF EXISTS pickup_points_subsector_check;
ALTER TABLE public.pickup_points ADD CONSTRAINT pickup_points_subsector_check CHECK (subsector IS NULL OR char_length(btrim(subsector)) BETWEEN 1 AND 40);

-- As in 20261223000000_sector_board.sql, and each stop may say its "subsector".
CREATE OR REPLACE FUNCTION public.save_home_route(p_id UUID, p_route JSONB)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_id UUID := p_id;
  v_near UUID[] := ARRAY(SELECT x::UUID FROM jsonb_array_elements_text(COALESCE(p_route -> 'near', '[]')) x WHERE x::UUID IS DISTINCT FROM p_id);
  x RECORD;
BEGIN
  PERFORM public.must_run_operations();
  PERFORM public.run_switch('timetable_hold', true);
  IF v_id IS NULL THEN
    INSERT INTO public.home_routes (name, area_id, active, near)
    VALUES (btrim(p_route ->> 'name'), (p_route ->> 'area_id')::UUID, COALESCE((p_route ->> 'active')::BOOLEAN, true), v_near) RETURNING id INTO v_id;
  ELSE
    UPDATE public.home_routes SET name = btrim(p_route ->> 'name'), area_id = (p_route ->> 'area_id')::UUID,
      active = COALESCE((p_route ->> 'active')::BOOLEAN, true), near = v_near WHERE id = v_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'That home route no longer exists.' USING ERRCODE = 'check_violation'; END IF;
  END IF;
  -- Neighbours both ways.
  UPDATE public.home_routes SET near = CASE WHEN id = ANY (v_near) THEN array_append(array_remove(near, v_id), v_id) ELSE array_remove(near, v_id) END
  WHERE id <> v_id AND ((id = ANY (v_near)) <> (v_id = ANY (near)));

  DELETE FROM public.home_route_sectors WHERE home_route_id = v_id
    AND sector_id NOT IN (SELECT (j ->> 'id')::UUID FROM jsonb_array_elements(COALESCE(p_route -> 'sectors', '[]')) j);
  INSERT INTO public.home_route_sectors (home_route_id, sector_id, minutes)
  SELECT v_id, (j ->> 'id')::UUID, (j ->> 'minutes')::SMALLINT FROM jsonb_array_elements(COALESCE(p_route -> 'sectors', '[]')) j
  ON CONFLICT (home_route_id, sector_id) DO UPDATE SET minutes = EXCLUDED.minutes;

  -- A stop taken off the route: hidden while riders still use it, otherwise gone.
  FOR x IN SELECT p.id FROM public.pickup_points p WHERE p.home_route_id = v_id
    AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(COALESCE(p_route -> 'stops', '[]')) j WHERE (j ->> 'id')::UUID = p.id)
  LOOP
    IF EXISTS (SELECT 1 FROM public.profiles WHERE pickup_point_id = x.id) OR EXISTS (SELECT 1 FROM public.weekly_schedules WHERE pickup_point_id = x.id)
       OR EXISTS (SELECT 1 FROM public.run_riders WHERE pickup_point_id = x.id) THEN
      UPDATE public.pickup_points SET active = false WHERE id = x.id;
    ELSE
      DELETE FROM public.run_stops WHERE pickup_point_id = x.id;
      DELETE FROM public.pickup_points WHERE id = x.id;
    END IF;
  END LOOP;
  FOR x IN SELECT (j ->> 'id')::UUID AS id, btrim(j ->> 'name') AS name, (j ->> 'minutes')::SMALLINT AS minutes, n::SMALLINT AS position,
      j ? 'subsector' AS says, NULLIF(btrim(j ->> 'subsector'), '') AS subsector
    FROM jsonb_array_elements(COALESCE(p_route -> 'stops', '[]')) WITH ORDINALITY AS s(j, n)
  LOOP
    IF x.id IS NULL THEN
      INSERT INTO public.pickup_points (name, route_id, home_route_id, route_position, minutes_from_first, subsector) VALUES (x.name, NULL, v_id, x.position, x.minutes, x.subsector);
    ELSE
      UPDATE public.pickup_points SET name = x.name, route_position = x.position, minutes_from_first = x.minutes, active = true,
        subsector = CASE WHEN x.says THEN x.subsector ELSE subsector END WHERE id = x.id AND home_route_id = v_id;
    END IF;
  END LOOP;
  PERFORM public.run_switch('timetable_hold', false);
  PERFORM public.refresh_timetable();
  RETURN v_id;
END;
$$;

-- As in 20261229000000_import.sql, and each stop may say its "subsector".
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
  INSERT INTO public.pickup_points (id, name, route_id, home_route_id, route_position, minutes_from_first, subsector)
  SELECT (j ->> 'id')::UUID, btrim(j ->> 'name'), NULL, (j ->> 'home_route_id')::UUID, (j ->> 'position')::SMALLINT, (j ->> 'minutes')::SMALLINT, NULLIF(btrim(j ->> 'subsector'), '')
  FROM jsonb_array_elements(p_plan -> 'stops') j WHERE (j ->> 'is_new')::BOOLEAN;
  UPDATE public.pickup_points p SET route_position = (j ->> 'position')::SMALLINT, minutes_from_first = (j ->> 'minutes')::SMALLINT, active = true,
    subsector = CASE WHEN j ? 'subsector' THEN NULLIF(btrim(j ->> 'subsector'), '') ELSE p.subsector END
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

NOTIFY pgrst, 'reload schema';
COMMIT;
