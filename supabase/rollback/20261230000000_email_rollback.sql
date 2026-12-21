-- Undoes 20261230000000_email.sql. The messages themselves stay.
BEGIN;
DROP INDEX IF EXISTS public.inbox_messages_email_due_idx;
DROP INDEX IF EXISTS public.inbox_messages_emailed_idx;
ALTER TABLE public.inbox_messages DROP COLUMN IF EXISTS email_status, DROP COLUMN IF EXISTS emailed_at, DROP COLUMN IF EXISTS email_error;
NOTIFY pgrst, 'reload schema';
COMMIT;
