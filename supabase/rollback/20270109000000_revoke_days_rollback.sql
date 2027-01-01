-- Undo 20270109000000_revoke_days.sql: back to one day at a time. Changes no row.
BEGIN;
CREATE OR REPLACE FUNCTION public.set_plan_days(p_from DATE, p_to DATE, p_plan UUID)
RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_today DATE := public.pk_today(); v_name TEXT := (SELECT name FROM public.ride_plans WHERE id = p_plan AND active);
  v_pick UUID[] := '{}'; v_back UUID[] := '{}'; v_before JSONB; v_day DATE; v_when TEXT; x UUID;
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
  FOR v_day IN SELECT d::DATE FROM generate_series(p_from, p_to, INTERVAL '1 day') d ORDER BY 1 LOOP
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
  v_when := to_char(p_from, 'FMDay FMDD FMMonth') || CASE WHEN p_to > p_from THEN ' to ' || to_char(p_to, 'FMDay FMDD FMMonth') ELSE '' END;
  FOR x IN SELECT DISTINCT unnest(v_pick) LOOP
    PERFORM public.queue_message(x, 'times_changed', 'Choose your time home', v_when || ': the departure times are different' || COALESCE(' (' || v_name || ')', '') || '. Open the app and pick yours.', '/dashboard#departure', 'plan:' || x || ':' || gen_random_uuid(), true);
  END LOOP;
  FOR x IN SELECT DISTINCT unnest(v_back) EXCEPT SELECT unnest(v_pick) LOOP
    PERFORM public.queue_message(x, 'times_changed', 'Your usual time home is back', v_when || ': the usual departure times count again.', '/dashboard#departure', 'plan:' || x || ':' || gen_random_uuid(), true);
  END LOOP;
  RETURN (SELECT COUNT(DISTINCT y) FROM unnest(v_pick) y);
END;
$$;

CREATE OR REPLACE FUNCTION public.revoke_task(p_id UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_days DATE[]; v_day DATE;
BEGIN
  PERFORM public.must_run_operations();
  v_days := ARRAY(SELECT ride_date FROM public.plan_days WHERE plan_id = p_id AND ride_date >= public.pk_today() ORDER BY 1);
  FOREACH v_day IN ARRAY v_days LOOP PERFORM public.set_plan_days(v_day, v_day, NULL); END LOOP;
  UPDATE public.ride_plans SET next_day = COALESCE(v_days[1], next_day) WHERE id = p_id;
END;
$$;

DROP FUNCTION IF EXISTS public.change_plan_days(DATE[], UUID);
COMMIT;
