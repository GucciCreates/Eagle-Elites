-- ---------------------------------------------------------------------------
-- Website visits for Admin › Today › Insights ("Before sign-up").
--
-- Counts how many browser visits reach each step before an account exists:
-- the home page, then the sign-up page. No cookies, IP addresses or device
-- details: the page sends a random id that lives only for that browser tab
-- (sessionStorage), so one visit is counted once per step per day.
--
-- Visitors can only add rows through record_site_visit(), which accepts the
-- known steps and nothing else; only staff can read the table.
--
-- Adds one table and one function; changes nothing that exists. Re-runnable.
-- Undo: supabase/rollback/20261210000000_site_visits_rollback.sql
-- ---------------------------------------------------------------------------

BEGIN;

CREATE TABLE IF NOT EXISTS public.site_visits (
  visit_day DATE NOT NULL,
  step TEXT NOT NULL CHECK (step IN ('home', 'signup')),
  visit_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (visit_day, step, visit_id)
);

CREATE INDEX IF NOT EXISTS site_visits_day_idx ON public.site_visits (visit_day);

ALTER TABLE public.site_visits ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Staff read site visits" ON public.site_visits;
CREATE POLICY "Staff read site visits"
  ON public.site_visits FOR SELECT
  TO authenticated
  USING (public.is_privileged());

-- No insert/update/delete policies: visitors write only through this function.
CREATE OR REPLACE FUNCTION public.record_site_visit(p_step TEXT, p_visit_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_step NOT IN ('home', 'signup') OR p_visit_id IS NULL THEN
    RETURN;
  END IF;
  INSERT INTO public.site_visits (visit_day, step, visit_id)
  VALUES ((NOW() AT TIME ZONE 'Asia/Karachi')::DATE, p_step, p_visit_id)
  ON CONFLICT DO NOTHING;
END;
$$;

REVOKE ALL ON FUNCTION public.record_site_visit(TEXT, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_site_visit(TEXT, UUID) TO anon, authenticated;

COMMIT;
