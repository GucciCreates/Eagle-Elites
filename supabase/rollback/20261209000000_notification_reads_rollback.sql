-- Undo 20261209000000_notification_reads.sql. Removes the table and its
-- policies; the student app falls back to remembering "seen" in the browser.
DROP TABLE IF EXISTS public.notification_reads;
