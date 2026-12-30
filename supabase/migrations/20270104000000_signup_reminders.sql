-- ---------------------------------------------------------------------------
-- One reminder for someone who started signing up and stopped.
--
-- queue_unfinished_signups() adds an "unfinished" message to inbox_messages,
-- once per account, a day after it was made. It says what is still missing.
-- Accounts older than a week are left alone, so nobody from long ago gets one.
-- Called by /api/cron/tick, which sends it by email (and to the phone app when
-- alerts are on). Only between 9 AM and 9 PM.
--
-- Adds one function. Changes no existing row. Safe to re-run.
-- Undo: supabase/rollback/20270104000000_signup_reminders_rollback.sql
-- ---------------------------------------------------------------------------
BEGIN;

CREATE OR REPLACE FUNCTION public.queue_unfinished_signups(p_now TIMESTAMPTZ DEFAULT NOW())
RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_count INTEGER;
BEGIN
  IF EXTRACT(HOUR FROM p_now AT TIME ZONE 'Asia/Karachi') NOT BETWEEN 9 AND 20 THEN RETURN 0; END IF;
  INSERT INTO public.inbox_messages (user_id, kind, title, body, url, dedupe_key)
  SELECT p.id, 'unfinished',
    CASE p.status WHEN 'incomplete' THEN 'Finish your sign-up' ELSE 'Only your CNIC photos are left' END,
    CASE p.status WHEN 'incomplete' THEN 'You made your account. Next, add your details and your CNIC photos. It takes about five minutes.'
      ELSE 'The office can check your application once your CNIC photos are in.' END,
    '/dashboard', 'unfinished:' || p.id
  FROM public.profiles p
  WHERE p.role = 'student' AND p.status IN ('incomplete', 'payment_pending')
    -- created_at has no time zone and is in UTC.
    AND p.created_at BETWEEN (p_now AT TIME ZONE 'UTC') - INTERVAL '7 days' AND (p_now AT TIME ZONE 'UTC') - INTERVAL '1 day'
  ON CONFLICT (dedupe_key) DO NOTHING;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;
REVOKE ALL ON FUNCTION public.queue_unfinished_signups(TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.queue_unfinished_signups(TIMESTAMPTZ) TO service_role;

COMMIT;
