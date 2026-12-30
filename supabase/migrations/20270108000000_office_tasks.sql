-- ---------------------------------------------------------------------------
-- The owner's dashboard picture (31 December 2026).
--
-- 1. ride_plans.next_day: the date a task is meant for, before it is published
--    and after it is revoked. Publishing itself is still set_plan_days.
-- 2. van_setups: an arrangement of vans to use again ("2 vans"): for each van
--    its pickup universities, drop-off areas and comment.
-- 3. set_vans: a whole departure's vans in one go, and send them if asked.
--
-- Adds one column, one table and three functions. Changes no existing row.
-- Safe to re-run. Needs 20270106000000_vans.sql.
-- Undo: supabase/rollback/20270108000000_office_tasks_rollback.sql
-- ---------------------------------------------------------------------------
BEGIN;

ALTER TABLE public.ride_plans ADD COLUMN IF NOT EXISTS next_day DATE;

CREATE TABLE IF NOT EXISTS public.van_setups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 40),
  vans JSONB NOT NULL CHECK (jsonb_typeof(vans) = 'array' AND jsonb_array_length(vans) BETWEEN 1 AND 20),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS van_setups_name ON public.van_setups (lower(btrim(name)));
ALTER TABLE public.van_setups ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.van_setups FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.van_setups TO authenticated;
GRANT ALL ON public.van_setups TO service_role;
DROP POLICY IF EXISTS "Operations keep van setups" ON public.van_setups;
CREATE POLICY "Operations keep van setups" ON public.van_setups FOR ALL TO authenticated
  USING (public.is_privileged() AND public.admin_may('operations')) WITH CHECK (public.is_privileged() AND public.admin_may('operations'));

-- A new task copies the departures of another one (null = Regular); an old one gets a new name or date.
CREATE OR REPLACE FUNCTION public.save_task(p_id UUID, p_name TEXT, p_day DATE, p_from UUID)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_id UUID;
BEGIN
  PERFORM public.must_run_operations();
  IF p_day < public.pk_today() AND p_day IS DISTINCT FROM (SELECT next_day FROM public.ride_plans WHERE id = p_id) THEN
    RAISE EXCEPTION 'That date has passed.' USING ERRCODE = 'check_violation';
  END IF;
  v_id := public.save_plan(p_id, p_name, p_from);
  UPDATE public.ride_plans SET next_day = p_day WHERE id = v_id;
  RETURN v_id;
END;
$$;

-- Its coming dates are Regular again. Today counts only while nothing has left (set_plan_days).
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

-- p_vans: [{"van": id or null, "note": text, "students": [ids]}]. All of it or nothing.
CREATE OR REPLACE FUNCTION public.set_vans(p_date DATE, p_time UUID, p_vans JSONB, p_send BOOLEAN)
RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE x RECORD;
BEGIN
  PERFORM public.lock_ride_day(p_date);
  FOR x IN SELECT * FROM jsonb_to_recordset(p_vans) AS v(van UUID, note TEXT, students UUID[]) LOOP
    PERFORM public.choose_van(p_date, p_time, COALESCE(x.students, '{}'), x.van);
    IF x.van IS NOT NULL THEN PERFORM public.set_van_note(p_date, p_time, x.van, x.note); END IF;
  END LOOP;
  RETURN CASE WHEN p_send THEN public.send_vans(p_date, p_time) ELSE 0 END;
END;
$$;

DO $$ DECLARE f TEXT; BEGIN
  FOREACH f IN ARRAY ARRAY['save_task(uuid, text, date, uuid)', 'revoke_task(uuid)', 'set_vans(date, uuid, jsonb, boolean)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated', f);
  END LOOP;
END $$;

COMMIT;
