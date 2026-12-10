-- Undo 20261211000000_appeal_evidence.sql: every appeal waits for the office
-- again. Strikes already forgiven automatically stay forgiven.
BEGIN;

DROP FUNCTION IF EXISTS public.appeal_strike(UUID, TEXT);
CREATE FUNCTION public.appeal_strike(p_strike UUID, p_reason TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_reason TEXT := btrim(COALESCE(p_reason, ''));
BEGIN
  IF char_length(v_reason) < 3 OR char_length(v_reason) > 300 THEN
    RAISE EXCEPTION 'Please say what happened.' USING ERRCODE = 'check_violation';
  END IF;
  UPDATE public.student_strikes
  SET status = 'appealed', appeal_reason = v_reason, appealed_at = NOW()
  WHERE id = p_strike AND student_id = auth.uid() AND status = 'active' AND appealed_at IS NULL AND points > 0;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'This strike can''t be appealed.' USING ERRCODE = 'check_violation';
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.appeal_strike(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.appeal_strike(UUID, TEXT) TO authenticated;

COMMIT;
