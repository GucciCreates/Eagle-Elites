-- ---------------------------------------------------------------------------
-- Student messages by email. The app's inbox messages get a second channel:
--   email_status  NULL not looked at yet, sending, sent, failed (bad address),
--                 skipped (no email needed or none on file)
-- Only the server writes these (inbox_messages is read-only for everyone else).
-- Messages from before this update are marked skipped, so switching email on
-- never sends old ones.
-- Undo: supabase/rollback/20261230000000_email_rollback.sql
-- ---------------------------------------------------------------------------
BEGIN;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'inbox_messages' AND column_name = 'email_status') THEN
    ALTER TABLE public.inbox_messages
      ADD COLUMN email_status TEXT CHECK (email_status IN ('sending', 'sent', 'failed', 'skipped')),
      ADD COLUMN emailed_at TIMESTAMPTZ,
      ADD COLUMN email_error TEXT CHECK (email_error IS NULL OR char_length(email_error) <= 300);
    UPDATE public.inbox_messages SET email_status = 'skipped';
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS inbox_messages_email_due_idx ON public.inbox_messages (created_at) WHERE email_status IS NULL;
CREATE INDEX IF NOT EXISTS inbox_messages_emailed_idx ON public.inbox_messages (emailed_at) WHERE email_status = 'sent';

NOTIFY pgrst, 'reload schema';
COMMIT;
