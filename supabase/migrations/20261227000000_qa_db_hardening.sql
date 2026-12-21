-- QA hardening migration:
-- 1. Block already-boarded or told riders from calling missed_my_van() to claim
--    a second evening seat (return trips no longer record dropped_at).
-- 2. Split strictly enclosing ride_bookings rows in trim_bookings() so shorter
--    bookings inside a longer booking do not leave overlapping ranges.
-- Undo: supabase/rollback/20261227000000_qa_db_hardening_rollback.sql
BEGIN;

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
  IF r.id IS NULL OR r.status IN ('skipped', 'boarded', 'told') OR r.dropped_at IS NOT NULL THEN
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

-- Older bookings make room for p_from..p_to.
CREATE OR REPLACE FUNCTION public.trim_bookings(p_student UUID, p_from DATE, p_to DATE, p_keep UUID DEFAULT NULL)
RETURNS VOID LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  -- Split any booking that strictly encloses p_from..p_to into before and after halves.
  INSERT INTO public.ride_bookings (student_id, kind, starts_on, ends_on, days, created_at)
  SELECT student_id, kind, p_to + 1, ends_on, days, created_at
  FROM public.ride_bookings
  WHERE student_id = p_student AND id IS DISTINCT FROM p_keep AND starts_on < p_from AND ends_on > p_to;
  UPDATE public.ride_bookings SET ends_on = p_from - 1
  WHERE student_id = p_student AND id IS DISTINCT FROM p_keep AND starts_on < p_from AND ends_on > p_to;
  DELETE FROM public.ride_bookings WHERE student_id = p_student AND id IS DISTINCT FROM p_keep AND starts_on >= p_from AND ends_on <= p_to;
  UPDATE public.ride_bookings SET ends_on = p_from - 1
  WHERE student_id = p_student AND id IS DISTINCT FROM p_keep AND starts_on < p_from AND ends_on BETWEEN p_from AND p_to;
  UPDATE public.ride_bookings SET starts_on = p_to + 1
  WHERE student_id = p_student AND id IS DISTINCT FROM p_keep AND starts_on BETWEEN p_from AND p_to AND ends_on > p_to;
$$;

REVOKE ALL ON FUNCTION public.missed_my_van() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.missed_my_van() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.trim_bookings(UUID, DATE, DATE, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.trim_bookings(UUID, DATE, DATE, UUID) TO service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;
