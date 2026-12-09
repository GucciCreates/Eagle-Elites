-- ---------------------------------------------------------------------------
-- Announcements: remember what each user has already seen (audit U4).
--
-- One row per signed-in user holding the time of the newest announcement
-- they have opened. The student app counts announcements newer than this as
-- unread and marks them "New"; opening the list moves it forward. Until now
-- this lived only in the browser's localStorage, so it reset on a new phone or
-- after clearing site data.
--
-- Adds one table; changes nothing that exists. Users can read and write only
-- their own row. Re-runnable.
-- Undo: supabase/rollback/20261209000000_notification_reads_rollback.sql
-- ---------------------------------------------------------------------------

BEGIN;

CREATE TABLE IF NOT EXISTS public.notification_reads (
  user_id UUID PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  seen_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.notification_reads ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users read own notification reads" ON public.notification_reads;
CREATE POLICY "Users read own notification reads"
  ON public.notification_reads FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users add own notification reads" ON public.notification_reads;
CREATE POLICY "Users add own notification reads"
  ON public.notification_reads FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users update own notification reads" ON public.notification_reads;
CREATE POLICY "Users update own notification reads"
  ON public.notification_reads FOR UPDATE TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

REVOKE ALL ON public.notification_reads FROM anon;
GRANT SELECT, INSERT, UPDATE ON public.notification_reads TO authenticated;

COMMIT;
