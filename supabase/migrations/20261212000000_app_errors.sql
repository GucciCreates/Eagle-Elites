-- ---------------------------------------------------------------------------
-- App error log for Admin › Insights › "App errors".
--
-- When a page crashes for a rider, driver, admin or website visitor, or a
-- server request fails, the app records it here so the office hears about it
-- before anyone calls. Same errors on the same day are counted on one row, so
-- the table stays small; rows older than 30 days are cleared as new ones come.
--
-- Messages are cleaned before they get here (lib/errors/report.ts): numbers,
-- emails and ids are masked, and page addresses are kept without their query.
--
-- Anyone can add through record_app_error(), which caps the length of every
-- field and the number of new rows a day; only staff can read or clear them.
--
-- Adds one table and one function; changes nothing that exists. Re-runnable.
-- Undo: supabase/rollback/20261212000000_app_errors_rollback.sql
-- ---------------------------------------------------------------------------

BEGIN;

CREATE TABLE IF NOT EXISTS public.app_errors (
  error_day DATE NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('rider', 'driver', 'admin', 'site', 'server')),
  message TEXT NOT NULL CHECK (char_length(message) BETWEEN 1 AND 300),
  hits INTEGER NOT NULL DEFAULT 1,
  first_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_path TEXT CHECK (char_length(last_path) <= 200),
  last_stack TEXT CHECK (char_length(last_stack) <= 1500),
  last_user UUID,
  PRIMARY KEY (error_day, source, message)
);

ALTER TABLE public.app_errors ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Staff read app errors" ON public.app_errors;
CREATE POLICY "Staff read app errors"
  ON public.app_errors FOR SELECT
  TO authenticated
  USING (public.is_privileged());

DROP POLICY IF EXISTS "Staff clear app errors" ON public.app_errors;
CREATE POLICY "Staff clear app errors"
  ON public.app_errors FOR DELETE
  TO authenticated
  USING (public.is_privileged());

-- No insert/update policies: everyone writes only through this function.
CREATE OR REPLACE FUNCTION public.record_app_error(p_source TEXT, p_message TEXT, p_path TEXT DEFAULT NULL, p_stack TEXT DEFAULT NULL)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_day DATE := (NOW() AT TIME ZONE 'Asia/Karachi')::DATE;
  v_message TEXT := left(btrim(COALESCE(p_message, '')), 300);
BEGIN
  IF p_source NOT IN ('rider', 'driver', 'admin', 'site', 'server') OR v_message = '' THEN
    RETURN;
  END IF;
  UPDATE public.app_errors
  SET hits = hits + 1, last_at = NOW(), last_path = left(p_path, 200), last_stack = left(p_stack, 1500), last_user = auth.uid()
  WHERE error_day = v_day AND source = p_source AND message = v_message;
  IF FOUND THEN
    RETURN;
  END IF;
  -- A flood of different messages (a bug in a loop, or someone poking at the
  -- function) stops at 200 new rows a day.
  IF (SELECT count(*) FROM public.app_errors WHERE error_day = v_day) >= 200 THEN
    RETURN;
  END IF;
  DELETE FROM public.app_errors WHERE error_day < v_day - 30;
  INSERT INTO public.app_errors (error_day, source, message, last_path, last_stack, last_user)
  VALUES (v_day, p_source, v_message, left(p_path, 200), left(p_stack, 1500), auth.uid())
  ON CONFLICT (error_day, source, message) DO UPDATE SET hits = public.app_errors.hits + 1, last_at = NOW();
END;
$$;

REVOKE ALL ON FUNCTION public.record_app_error(TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_app_error(TEXT, TEXT, TEXT, TEXT) TO anon, authenticated, service_role;

COMMIT;
