-- Undo 20270104000000_signup_reminders.sql. Messages already queued stay.
BEGIN;
DROP FUNCTION IF EXISTS public.queue_unfinished_signups(TIMESTAMPTZ);
COMMIT;
