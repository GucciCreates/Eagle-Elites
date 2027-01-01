-- ---------------------------------------------------------------------------
-- Revoke a task of more than one day (1 January 2027).
--
-- Before: each day was put back on its own, so a student got an alert for each
-- day, and a day that can't change any more (today, once a departure has left)
-- stopped the coming days too.
-- Now: all its days at once, one alert each, and such a today stays as it is.
--
-- change_plan_days is the part set_plan_days and revoke_task share. Changes no
-- existing row. Safe to re-run. Needs 20270108000000_office_tasks.sql.
-- Undo: supabase/rollback/20270109000000_revoke_days_rollback.sql
-- ---------------------------------------------------------------------------
BEGIN;

-- Puts these days on a plan (null = Regular), with one alert for each student it
-- changes. Returns how many have to pick again. The caller checks the days.
CREATE OR REPLACE FUNCTION public.change_plan_days(p_days DATE[], p_plan UUID)
RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_name TEXT := (SELECT name FROM public.ride_plans WHERE id = p_plan);
  v_days DATE[] := ARRAY(SELECT DISTINCT d FROM unnest(p_days) d ORDER BY 1); v_first DATE := v_days[1]; v_last DATE := v_days[cardinality(v_days)];
  v_pick UUID[] := '{}'; v_back UUID[] := '{}'; v_before JSONB; v_day DATE; v_when TEXT; x UUID;
BEGIN
  PERFORM public.must_run_operations();
  FOREACH v_day IN ARRAY v_days LOOP
    CONTINUE WHEN (SELECT plan_id FROM public.plan_days WHERE ride_date = v_day) IS NOT DISTINCT FROM p_plan;
    PERFORM public.lock_ride_day(v_day);
    v_before := COALESCE((SELECT jsonb_object_agg(student_id, departure_id) FROM public.rides_on(v_day) WHERE departure_id IS NOT NULL OR unpicked), '{}');
    DELETE FROM public.plan_days WHERE ride_date = v_day;
    IF p_plan IS NOT NULL THEN INSERT INTO public.plan_days VALUES (v_day, p_plan); END IF;
    DELETE FROM public.ride_seats s USING public.ride_times t WHERE t.id = s.ride_time_id AND t.kind = 'departure' AND s.ride_date = v_day;
    DELETE FROM public.ride_vans s USING public.ride_times t WHERE t.id = s.ride_time_id AND t.kind = 'departure' AND s.ride_date = v_day;
    DELETE FROM public.cancelled_rides WHERE ride_date = v_day;
    v_pick := v_pick || ARRAY(SELECT student_id FROM public.rides_on(v_day) WHERE unpicked AND v_before ? student_id::TEXT);
    v_back := v_back || ARRAY(SELECT student_id FROM public.rides_on(v_day) WHERE departure_id IS NOT NULL AND v_before ? student_id::TEXT AND v_before ->> student_id::TEXT IS DISTINCT FROM departure_id::TEXT);
  END LOOP;
  v_when := CASE
    WHEN v_first = v_last THEN to_char(v_first, 'FMDay FMDD FMMonth')
    WHEN v_last - v_first + 1 = cardinality(v_days) THEN to_char(v_first, 'FMDay FMDD FMMonth') || ' to ' || to_char(v_last, 'FMDay FMDD FMMonth')
    ELSE (SELECT string_agg(to_char(d, 'FMDay FMDD FMMonth'), ', ' ORDER BY d) FROM unnest(v_days) d) END;
  FOR x IN SELECT DISTINCT unnest(v_pick) LOOP
    PERFORM public.queue_message(x, 'times_changed', 'Choose your time home', v_when || ': the departure times are different' || COALESCE(' (' || v_name || ')', '') || '. Open the app and pick yours.', '/dashboard#departure', 'plan:' || x || ':' || gen_random_uuid(), true);
  END LOOP;
  FOR x IN SELECT DISTINCT unnest(v_back) EXCEPT SELECT unnest(v_pick) LOOP
    PERFORM public.queue_message(x, 'times_changed', 'Your usual time home is back', v_when || ': the usual departure times count again.', '/dashboard#departure', 'plan:' || x || ':' || gen_random_uuid(), true);
  END LOOP;
  RETURN (SELECT COUNT(DISTINCT y) FROM unnest(v_pick) y);
END;
$$;

CREATE OR REPLACE FUNCTION public.set_plan_days(p_from DATE, p_to DATE, p_plan UUID)
RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_today DATE := public.pk_today(); v_name TEXT := (SELECT name FROM public.ride_plans WHERE id = p_plan AND active);
BEGIN
  PERFORM public.must_run_operations();
  IF p_from IS NULL OR p_to IS NULL OR p_from < v_today OR p_to < p_from OR p_to > v_today + 120 THEN
    RAISE EXCEPTION 'Choose days from today, up to four months ahead.' USING ERRCODE = 'check_violation';
  ELSIF p_plan IS NOT NULL AND (v_name IS NULL OR NOT EXISTS (SELECT 1 FROM public.ride_times WHERE plan_id = p_plan AND active)) THEN
    RAISE EXCEPTION 'Add a departure to this plan first.' USING ERRCODE = 'check_violation';
  ELSIF p_from = v_today AND EXISTS (SELECT 1 FROM public.rides_on(v_today) r JOIN public.ride_times t ON t.id = r.departure_id WHERE NOW() >= (v_today + t.ride_time) AT TIME ZONE 'Asia/Karachi') THEN
    RAISE EXCEPTION 'A departure has already left today. Start from tomorrow.' USING ERRCODE = 'check_violation';
  ELSIF p_from = v_today AND NOT EXISTS (SELECT 1 FROM public.ride_times WHERE kind = 'departure' AND active AND plan_id IS NOT DISTINCT FROM p_plan AND NOW() < public.ride_time_closes_at(id, v_today)) THEN
    RAISE EXCEPTION 'These departures have all closed for today. Start from tomorrow.' USING ERRCODE = 'check_violation';
  END IF;
  RETURN public.change_plan_days(ARRAY(SELECT d::DATE FROM generate_series(p_from, p_to, INTERVAL '1 day') d), p_plan);
END;
$$;

-- Its days are Regular again. Today stays when a departure has left, or when
-- the Regular ones have all closed.
CREATE OR REPLACE FUNCTION public.revoke_task(p_id UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_today DATE := public.pk_today(); v_days DATE[];
BEGIN
  PERFORM public.must_run_operations();
  v_days := ARRAY(SELECT ride_date FROM public.plan_days WHERE plan_id = p_id AND ride_date >= v_today ORDER BY 1);
  IF v_days[1] = v_today AND (
    EXISTS (SELECT 1 FROM public.rides_on(v_today) r JOIN public.ride_times t ON t.id = r.departure_id WHERE NOW() >= (v_today + t.ride_time) AT TIME ZONE 'Asia/Karachi')
    OR NOT EXISTS (SELECT 1 FROM public.ride_times WHERE kind = 'departure' AND active AND plan_id IS NULL AND NOW() < public.ride_time_closes_at(id, v_today))
  ) THEN
    v_days := v_days[2:];
    IF cardinality(v_days) = 0 THEN
      RAISE EXCEPTION 'Today can’t change any more: a departure has left, or the regular ones have closed. Tomorrow is Regular again by itself.' USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  PERFORM public.change_plan_days(v_days, NULL);
  UPDATE public.ride_plans SET next_day = COALESCE(v_days[1], next_day) WHERE id = p_id;
END;
$$;

REVOKE ALL ON FUNCTION public.change_plan_days(DATE[], UUID) FROM PUBLIC, anon, authenticated;

COMMIT;
