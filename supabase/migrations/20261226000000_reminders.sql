-- Reminders: one queue for every personal message, which is also everyone's
-- inbox in the app.
--
-- 1. inbox_messages: each message for one person (student, driver or staff).
--    The app sends it as a free phone notification when it is due, and it
--    stays in that person's inbox either way. A message that reached no phone
--    is listed for the office, who can forward it from their own WhatsApp.
-- 2. Approvals, photos sent back and leave decisions add a message at once.
-- 3. A clock every 5 minutes (pg_cron) calls the app's /api/cron/tick, once
--    the two secrets below are saved in the Vault. Until then nothing calls
--    it, and the daily Vercel jobs still send reminders once a day.
--
--      select vault.create_secret('https://<live site>/api/cron/tick', 'reminder_clock_url');
--      select vault.create_secret('<the CRON_SECRET set in Vercel>', 'reminder_clock_secret');
--
-- Re-runnable. Undo: supabase/rollback/20261226000000_reminders_rollback.sql

-- ---------------------------------------------------------------------------
-- 1. The queue and inbox
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.inbox_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL,
  kind TEXT NOT NULL CHECK (kind ~ '^[a-z_]{2,40}$'),
  title TEXT NOT NULL CHECK (char_length(title) BETWEEN 1 AND 120),
  body TEXT NOT NULL CHECK (char_length(body) BETWEEN 1 AND 1000),
  url TEXT CHECK (url IS NULL OR (url LIKE '/%' AND char_length(url) <= 300)),
  -- The same reminder is never queued twice.
  dedupe_key TEXT UNIQUE CHECK (dedupe_key IS NULL OR char_length(dedupe_key) <= 200),
  -- Urgent ones ignore quiet hours and the daily limit.
  urgent BOOLEAN NOT NULL DEFAULT FALSE,
  send_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ,
  -- queued: waiting. sent: reached at least one phone. no_device: no phone
  -- has alerts on. held: over the daily limit, inbox only. expired: too late.
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'sent', 'no_device', 'held', 'failed', 'expired')),
  attempts SMALLINT NOT NULL DEFAULT 0,
  error TEXT CHECK (error IS NULL OR char_length(error) <= 300),
  sent_at TIMESTAMPTZ,
  read_at TIMESTAMPTZ,
  forwarded_at TIMESTAMPTZ,
  forwarded_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS inbox_messages_due_idx ON public.inbox_messages (send_at) WHERE status = 'queued';
CREATE INDEX IF NOT EXISTS inbox_messages_user_idx ON public.inbox_messages (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS inbox_messages_created_idx ON public.inbox_messages (created_at DESC);

ALTER TABLE public.inbox_messages ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Own or operations read" ON public.inbox_messages;
CREATE POLICY "Own or operations read" ON public.inbox_messages FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR (public.is_privileged() AND public.admin_may('operations')));
-- Written only by the server and the functions below.
REVOKE ALL ON public.inbox_messages FROM anon, authenticated;
GRANT SELECT ON public.inbox_messages TO authenticated;
GRANT ALL ON public.inbox_messages TO service_role;

-- Which daily reminders already ran, so a second clock tick stays quiet.
CREATE TABLE IF NOT EXISTS public.reminder_runs (
  kind TEXT NOT NULL CHECK (char_length(kind) <= 40),
  run_date DATE NOT NULL,
  ran_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (kind, run_date)
);
ALTER TABLE public.reminder_runs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Operations read" ON public.reminder_runs;
CREATE POLICY "Operations read" ON public.reminder_runs FOR SELECT TO authenticated
  USING (public.is_privileged() AND public.admin_may('operations'));
REVOKE ALL ON public.reminder_runs FROM anon, authenticated;
GRANT SELECT ON public.reminder_runs TO authenticated;
GRANT ALL ON public.reminder_runs TO service_role;

-- Adds one message unless one with the same key exists. For the triggers below.
CREATE OR REPLACE FUNCTION public.queue_message(p_user UUID, p_kind TEXT, p_title TEXT, p_body TEXT, p_url TEXT, p_key TEXT, p_urgent BOOLEAN DEFAULT FALSE)
RETURNS VOID LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  INSERT INTO public.inbox_messages (user_id, kind, title, body, url, dedupe_key, urgent)
  SELECT p_user, p_kind, left(p_title, 120), left(p_body, 1000), p_url, p_key, p_urgent
  WHERE p_user IS NOT NULL
  ON CONFLICT (dedupe_key) DO NOTHING
$$;

-- The signed-in person read their messages (all of them, or the ones given).
CREATE OR REPLACE FUNCTION public.mark_inbox_read(p_ids UUID[] DEFAULT NULL)
RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_count INTEGER;
BEGIN
  IF auth.uid() IS NULL THEN RETURN 0; END IF;
  UPDATE public.inbox_messages SET read_at = NOW()
  WHERE user_id = auth.uid() AND read_at IS NULL AND send_at <= NOW() AND (p_ids IS NULL OR id = ANY (p_ids));
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

-- The office sent this one on from their own WhatsApp.
CREATE OR REPLACE FUNCTION public.inbox_forwarded(p_id UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_privileged() OR NOT public.admin_may('operations') THEN
    RAISE EXCEPTION 'Only operations staff can do this.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  UPDATE public.inbox_messages SET forwarded_at = NOW(), forwarded_by = auth.uid() WHERE id = p_id;
END;
$$;

-- How many people have phone alerts on, for the office's Reminders page.
CREATE OR REPLACE FUNCTION public.alert_phone_counts()
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_privileged() OR NOT public.admin_may('operations') THEN
    RAISE EXCEPTION 'Only operations staff can see this.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN jsonb_build_object(
    'students', (SELECT COUNT(*) FROM public.profiles WHERE role = 'student' AND status = 'active'),
    'students_on', (SELECT COUNT(DISTINCT s.user_id) FROM public.push_subscriptions s JOIN public.profiles p ON p.id = s.user_id WHERE p.role = 'student' AND p.status = 'active'),
    'drivers', (SELECT COUNT(*) FROM public.drivers WHERE active),
    'drivers_on', (SELECT COUNT(DISTINCT s.user_id) FROM public.push_subscriptions s JOIN public.drivers d ON d.id = s.user_id WHERE d.active),
    'staff', (SELECT COUNT(*) FROM public.admin_users),
    'staff_on', (SELECT COUNT(DISTINCT s.user_id) FROM public.push_subscriptions s JOIN public.admin_users a ON a.id = s.user_id)
  );
END;
$$;

-- ---------------------------------------------------------------------------
-- 2. Messages added at once
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.inbox_on_profile()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF COALESCE(NEW.role, 'student') <> 'student' OR NEW.status IS NOT DISTINCT FROM OLD.status THEN RETURN NULL; END IF;
  IF NEW.status = 'active' AND OLD.status IN ('pending', 'payment_pending') THEN
    PERFORM public.queue_message(NEW.id, 'approved', 'You’re approved', 'Welcome to Eagles Elite. Open the app to book your rides.', '/dashboard', 'approved:' || NEW.id || ':' || to_char(NOW(), 'YYYYMMDDHH24MISS'), TRUE);
  ELSIF NEW.status = 'rejected' THEN
    PERFORM public.queue_message(NEW.id, 'application_back', 'Your application needs a change',
      COALESCE(NULLIF(btrim(NEW.rejected_reason), ''), 'Open the app to see what to fix.'), '/dashboard', 'application_back:' || NEW.id || ':' || to_char(NOW(), 'YYYYMMDDHH24MISS'), TRUE);
  END IF;
  RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS inbox_on_profile ON public.profiles;
CREATE TRIGGER inbox_on_profile AFTER UPDATE OF status ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.inbox_on_profile();

CREATE OR REPLACE FUNCTION public.inbox_on_document()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_what TEXT;
BEGIN
  IF NEW.status <> 'rejected' OR OLD.status = 'rejected' THEN RETURN NULL; END IF;
  v_what := CASE NEW.kind
    WHEN 'photo' THEN 'Your passport photo'
    WHEN 'cnic_front' THEN 'Your CNIC photo (front)'
    WHEN 'cnic_back' THEN 'Your CNIC photo (back)'
    WHEN 'guardian_front' THEN 'Your guardian’s CNIC photo (front)'
    WHEN 'guardian_back' THEN 'Your guardian’s CNIC photo (back)'
    ELSE 'Your uni card photo' END;
  PERFORM public.queue_message(NEW.student_id, 'photo_back', 'Please send a photo again',
    v_what || ' was sent back: ' || COALESCE(NULLIF(btrim(NEW.reason), ''), 'please take it again.'), '/dashboard',
    'photo_back:' || NEW.id || ':' || md5(NEW.path), TRUE);
  RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS inbox_on_document ON public.student_documents;
CREATE TRIGGER inbox_on_document AFTER UPDATE OF status ON public.student_documents
  FOR EACH ROW EXECUTE FUNCTION public.inbox_on_document();

CREATE OR REPLACE FUNCTION public.inbox_on_leave()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_days TEXT;
BEGIN
  IF NEW.status = OLD.status OR NEW.status NOT IN ('approved', 'declined') THEN RETURN NULL; END IF;
  v_days := CASE WHEN NEW.start_date = NEW.end_date THEN to_char(NEW.start_date, 'FMDy FMDD Mon')
                 ELSE to_char(NEW.start_date, 'FMDy FMDD Mon') || ' to ' || to_char(NEW.end_date, 'FMDy FMDD Mon') END;
  PERFORM public.queue_message(NEW.driver_id, 'leave',
    CASE WHEN NEW.status = 'approved' THEN 'Leave approved' ELSE 'Leave not approved' END,
    CASE WHEN NEW.status = 'approved' THEN 'Your leave is approved: ' || v_days || '.' ELSE 'Your leave for ' || v_days || ' was not approved. Call the office if you need to talk.' END,
    '/driver/dashboard', 'leave:' || NEW.id || ':' || NEW.status, TRUE);
  RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS inbox_on_leave ON public.driver_leave_requests;
CREATE TRIGGER inbox_on_leave AFTER UPDATE OF status ON public.driver_leave_requests
  FOR EACH ROW EXECUTE FUNCTION public.inbox_on_leave();

-- ---------------------------------------------------------------------------
-- 3. The clock
-- ---------------------------------------------------------------------------
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = 'pg_net') THEN
    IF to_regnamespace('extensions') IS NULL THEN CREATE SCHEMA extensions; END IF;
    CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = 'pg_cron') THEN
    CREATE EXTENSION IF NOT EXISTS pg_cron;
  END IF;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'Reminder clock not set up here: %', SQLERRM;
END $$;

-- Calls the app's tick with the two Vault secrets. Says why when it can't.
CREATE OR REPLACE FUNCTION public.reminder_clock()
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_url TEXT; v_secret TEXT;
BEGIN
  IF to_regclass('vault.decrypted_secrets') IS NULL OR to_regnamespace('net') IS NULL THEN RETURN 'not set up'; END IF;
  EXECUTE 'SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = $1 LIMIT 1' INTO v_url USING 'reminder_clock_url';
  EXECUTE 'SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = $1 LIMIT 1' INTO v_secret USING 'reminder_clock_secret';
  IF v_url IS NULL OR v_secret IS NULL THEN RETURN 'secrets missing'; END IF;
  EXECUTE 'SELECT net.http_get(url := $1, headers := $2, timeout_milliseconds := 55000)'
    USING v_url, jsonb_build_object('Authorization', 'Bearer ' || v_secret);
  RETURN 'called';
END;
$$;

DO $$ BEGIN
  IF to_regnamespace('cron') IS NOT NULL THEN
    PERFORM cron.unschedule(jobid) FROM cron.job WHERE jobname = 'eagles-elite-reminders';
    PERFORM cron.schedule('eagles-elite-reminders', '*/5 * * * *', 'SELECT public.reminder_clock()');
  END IF;
END $$;

DO $$ DECLARE f TEXT; BEGIN
  FOREACH f IN ARRAY ARRAY['queue_message(uuid,text,text,text,text,text,boolean)', 'reminder_clock()', 'inbox_on_profile()', 'inbox_on_document()', 'inbox_on_leave()'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO service_role', f);
  END LOOP;
  FOREACH f IN ARRAY ARRAY['mark_inbox_read(uuid[])', 'inbox_forwarded(uuid)', 'alert_phone_counts()'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated, service_role', f);
  END LOOP;
END $$;

NOTIFY pgrst, 'reload schema';
