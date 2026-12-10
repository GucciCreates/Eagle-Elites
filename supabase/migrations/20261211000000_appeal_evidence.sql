-- Appeals the records already settle: when a rider appeals an automatic
-- strike and the app's own data shows it shouldn't stand, it is forgiven
-- straight away with a note saying why. Everything else waits for the
-- office, as before. Strikes the office added by hand are never touched.
--
-- Forgiven automatically when:
--   * that day was a no-service day (holidays);
--   * the rider's seat was paused that day (no-show, missed return, late cancel);
--   * the rider had marked that day as not riding (no-show, missed return);
--   * the van was more than 5 minutes late (no-show, kept waiting).
--
-- appeal_strike now returns {status, note} instead of nothing; the app
-- reads it to show the result. Older app versions ignore it.
-- Re-runnable. Rollback: supabase/rollback/20261211000000_appeal_evidence_rollback.sql
BEGIN;

DROP FUNCTION IF EXISTS public.appeal_strike(UUID, TEXT);
CREATE FUNCTION public.appeal_strike(p_strike UUID, p_reason TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_reason TEXT := btrim(COALESCE(p_reason, ''));
  v_strike public.student_strikes%ROWTYPE;
  v_why TEXT;
  v_note TEXT;
BEGIN
  IF char_length(v_reason) < 3 OR char_length(v_reason) > 300 THEN
    RAISE EXCEPTION 'Please say what happened.' USING ERRCODE = 'check_violation';
  END IF;
  UPDATE public.student_strikes
  SET status = 'appealed', appeal_reason = v_reason, appealed_at = NOW()
  WHERE id = p_strike AND student_id = auth.uid() AND status = 'active' AND appealed_at IS NULL AND points > 0
  RETURNING * INTO v_strike;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'This strike can''t be appealed.' USING ERRCODE = 'check_violation';
  END IF;

  IF v_strike.auto AND v_strike.kind <> 'other' THEN
    IF EXISTS (SELECT 1 FROM public.holidays h WHERE h.date = v_strike.strike_date) THEN
      v_why := 'that was a no-service day.';
    ELSIF v_strike.kind IN ('no_show', 'missed_return', 'late_cancel') AND EXISTS (
      SELECT 1 FROM public.seat_pauses p
      WHERE p.student_id = v_strike.student_id AND v_strike.strike_date BETWEEN p.start_date AND p.end_date
    ) THEN
      v_why := 'your seat was paused that day.';
    ELSIF v_strike.kind IN ('no_show', 'missed_return') AND EXISTS (
      SELECT 1 FROM public.ride_skips s WHERE s.student_id = v_strike.student_id AND s.skip_date = v_strike.strike_date
    ) THEN
      v_why := 'you had marked that day as not riding.';
    ELSIF v_strike.kind IN ('no_show', 'kept_waiting') AND EXISTS (
      SELECT 1 FROM public.daily_assignments da
      WHERE da.student_id = v_strike.student_id AND da.assignment_date = v_strike.strike_date
        AND public.van_was_late(da.student_id, da.assignment_date, da.driver_arrived_at)
    ) THEN
      v_why := 'the van was more than 5 minutes late.';
    END IF;
  END IF;

  IF v_why IS NULL THEN
    RETURN jsonb_build_object('status', 'appealed');
  END IF;
  v_note := 'Checked automatically: ' || v_why;
  UPDATE public.student_strikes
  SET status = 'forgiven', decided_at = NOW(), decision_note = v_note
  WHERE id = v_strike.id;
  RETURN jsonb_build_object('status', 'forgiven', 'note', v_note);
END;
$$;
REVOKE ALL ON FUNCTION public.appeal_strike(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.appeal_strike(UUID, TEXT) TO authenticated;

COMMIT;
