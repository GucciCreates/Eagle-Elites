-- Undo 20261226000000_reminders.sql. Every message in the inboxes is deleted.
-- pg_cron and pg_net stay installed; only the reminder clock job is removed.

DO $$ BEGIN
  IF to_regnamespace('cron') IS NOT NULL THEN
    PERFORM cron.unschedule(jobid) FROM cron.job WHERE jobname = 'eagles-elite-reminders';
  END IF;
END $$;

DROP TRIGGER IF EXISTS inbox_on_profile ON public.profiles;
DROP TRIGGER IF EXISTS inbox_on_document ON public.student_documents;
DROP TRIGGER IF EXISTS inbox_on_leave ON public.driver_leave_requests;

DROP FUNCTION IF EXISTS public.reminder_clock(), public.inbox_on_profile(), public.inbox_on_document(), public.inbox_on_leave(),
  public.alert_phone_counts(), public.inbox_forwarded(UUID), public.mark_inbox_read(UUID[]),
  public.queue_message(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN);

DROP TABLE IF EXISTS public.reminder_runs;
DROP TABLE IF EXISTS public.inbox_messages;

NOTIFY pgrst, 'reload schema';
