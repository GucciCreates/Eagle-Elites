-- ---------------------------------------------------------------------------
-- Alerts in the phone app.
--
-- 1. app_phones: the phones that said yes to alerts, by Google's (Firebase)
--    address for each. A phone belongs to whoever logged in on it last, and
--    goes with the account when that is deleted.
-- 2. New messages in inbox_messages, which /api/cron/tick sends:
--      receipt_accepted, receipt_back  the office answered a payment
--      fee_day                         once, on the student's own fee day, 9 AM
--      times_changed                   the office changed or stopped a time
--                                      they use; edits within an hour are one
--    Approvals and photos sent back are already queued (20261226000000).
--
-- Adds one table and five functions, and triggers on fee_receipts, ride_times
-- and ride_time_stops. Changes no existing row. Safe to re-run.
-- Needs 20270101000000_student_rides.sql.
-- Undo: supabase/rollback/20270103000000_phone_alerts_rollback.sql
-- ---------------------------------------------------------------------------
BEGIN;

CREATE TABLE IF NOT EXISTS public.app_phones (
  token TEXT PRIMARY KEY CHECK (char_length(token) BETWEEN 20 AND 4096),
  user_id UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS app_phones_user_idx ON public.app_phones (user_id);
-- Only the server reads it. The app adds its own phone through save_app_phone().
ALTER TABLE public.app_phones ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.app_phones FROM anon, authenticated;
GRANT ALL ON public.app_phones TO service_role;

CREATE OR REPLACE FUNCTION public.save_app_phone(p_token TEXT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Please log in first.' USING ERRCODE = 'insufficient_privilege'; END IF;
  INSERT INTO public.app_phones (token, user_id) VALUES (p_token, auth.uid())
  ON CONFLICT (token) DO UPDATE SET user_id = EXCLUDED.user_id, seen_at = NOW();
  -- More phones than anyone has: the oldest ones go.
  DELETE FROM public.app_phones WHERE user_id = auth.uid()
    AND token NOT IN (SELECT token FROM public.app_phones WHERE user_id = auth.uid() ORDER BY seen_at DESC, (token = p_token) DESC LIMIT 5);
END;
$$;

-- The office accepted a payment, or sent it back.
CREATE OR REPLACE FUNCTION public.inbox_on_receipt()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_what TEXT := 'PKR ' || to_char(NEW.amount_pkr, 'FM999,999,990') || ' for ' || to_char(NEW.fee_month, 'FMMonth');
BEGIN
  IF NEW.status = 'accepted' THEN
    PERFORM public.queue_message(NEW.student_id, 'receipt_accepted', 'Payment accepted', 'The office has your ' || v_what || '.', '/dashboard#fees', 'receipt_accepted:' || NEW.id);
  ELSIF NEW.status = 'rejected' THEN
    PERFORM public.queue_message(NEW.student_id, 'receipt_back', 'Payment not accepted',
      v_what || ': ' || COALESCE(NULLIF(btrim(NEW.review_note), ''), 'please send it again.'), '/dashboard#fees', 'receipt_back:' || NEW.id);
  END IF;
  RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS inbox_on_receipt ON public.fee_receipts;
CREATE TRIGGER inbox_on_receipt AFTER UPDATE OF status ON public.fee_receipts
  FOR EACH ROW WHEN (NEW.status IS DISTINCT FROM OLD.status) EXECUTE FUNCTION public.inbox_on_receipt();

-- Called by /api/cron/tick. Looks back two days, in case it could not run.
CREATE OR REPLACE FUNCTION public.queue_fee_days()
RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_today DATE := public.pk_today();
  v_grace INTEGER := COALESCE(substring(public.operations_setting('fee_grace_days') FROM '^\d{1,2}$')::INTEGER, 3);
  v_count INTEGER;
BEGIN
  INSERT INTO public.inbox_messages (user_id, kind, title, body, url, dedupe_key, send_at)
  SELECT p.id, 'fee_day', 'Your monthly fee is due',
    CASE WHEN p.fee_due_date + v_grace > v_today THEN 'Please pay by ' || to_char(p.fee_due_date + v_grace, 'FMDD FMMonth') || '.' ELSE 'Please pay today.' END || ' Open the app to see the amount.',
    '/dashboard#fees', 'fee_day:' || p.id || ':' || p.fee_due_date,
    (p.fee_due_date + TIME '09:00') AT TIME ZONE 'Asia/Karachi'
  FROM public.profiles p
  WHERE p.role = 'student' AND p.status = 'active' AND p.fee_due_date BETWEEN v_today - 2 AND v_today
    AND NOT EXISTS (SELECT 1 FROM public.fee_receipts r WHERE r.student_id = p.id AND r.fee_month = date_trunc('month', p.fee_due_date)::DATE AND r.status <> 'rejected')
  ON CONFLICT (dedupe_key) DO NOTHING;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

-- The office moved or stopped a time, or a stop of an arrival.
CREATE OR REPLACE FUNCTION public.inbox_on_ride_time()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_time UUID; v_stop UUID;
BEGIN
  IF TG_TABLE_NAME = 'ride_times' THEN v_time := OLD.id; ELSE v_time := OLD.ride_time_id; v_stop := OLD.stop_id; END IF;
  INSERT INTO public.inbox_messages (user_id, kind, title, body, url, dedupe_key, send_at)
  SELECT DISTINCT s.student_id, 'times_changed', 'Your ride times changed', 'The office changed a time you use. Open the app to check your week.', '/dashboard',
    -- The office often changes several at once: ten minutes to finish, then one alert.
    'times_changed:' || s.student_id || ':' || to_char(NOW() AT TIME ZONE 'UTC', 'YYYYMMDDHH24'), NOW() + INTERVAL '10 minutes'
  FROM (
    SELECT student_id, arrival_id, stop_id, departure_id FROM public.weekly_rides
    UNION ALL SELECT student_id, arrival_id, stop_id, departure_id FROM public.day_rides WHERE ride_date >= public.pk_today()
  ) s
  JOIN public.profiles p ON p.id = s.student_id AND p.status = 'active'
  WHERE (s.arrival_id = v_time AND (v_stop IS NULL OR s.stop_id = v_stop)) OR (v_stop IS NULL AND s.departure_id = v_time)
  ON CONFLICT (dedupe_key) DO NOTHING;
  RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS inbox_on_ride_time ON public.ride_times;
CREATE TRIGGER inbox_on_ride_time AFTER UPDATE OF ride_time, active ON public.ride_times
  FOR EACH ROW WHEN (NEW.ride_time <> OLD.ride_time OR (OLD.active AND NOT NEW.active)) EXECUTE FUNCTION public.inbox_on_ride_time();
DROP TRIGGER IF EXISTS inbox_on_stop_time ON public.ride_time_stops;
CREATE TRIGGER inbox_on_stop_time AFTER UPDATE OF stop_time ON public.ride_time_stops
  FOR EACH ROW WHEN (NEW.stop_time <> OLD.stop_time) EXECUTE FUNCTION public.inbox_on_ride_time();
DROP TRIGGER IF EXISTS inbox_on_stop_gone ON public.ride_time_stops;
CREATE TRIGGER inbox_on_stop_gone AFTER DELETE ON public.ride_time_stops
  FOR EACH ROW EXECUTE FUNCTION public.inbox_on_ride_time();

REVOKE ALL ON FUNCTION public.save_app_phone(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_app_phone(TEXT) TO authenticated;
REVOKE ALL ON FUNCTION public.queue_fee_days() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.queue_fee_days() TO service_role;
REVOKE ALL ON FUNCTION public.inbox_on_receipt() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.inbox_on_ride_time() FROM PUBLIC, anon, authenticated;

COMMIT;
