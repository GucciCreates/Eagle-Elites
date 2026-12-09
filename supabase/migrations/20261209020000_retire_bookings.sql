-- ---------------------------------------------------------------------------
-- Retire the unused `bookings` table (audit §6).
--
-- `public.bookings` was created in the Supabase dashboard and nothing in the
-- app, its API routes or scheduled jobs reads or writes it, but signed-in
-- students could still insert rows into it through the API.
--
-- Instead of dropping it (which would destroy any rows for good), this moves
-- it into a private `archive` schema. Supabase's API only serves `public`, and
-- no app role gets access to `archive`, so the table is gone from the app while
-- its data stays recoverable. Its policies and constraints move with it.
--
-- To delete it for good later, once nothing outside the app needs it:
--   DROP TABLE archive.bookings;
--
-- Re-runnable: does nothing if `public.bookings` is already gone.
-- Undo: supabase/rollback/20261209020000_retire_bookings_rollback.sql
-- ---------------------------------------------------------------------------

BEGIN;

CREATE SCHEMA IF NOT EXISTS archive;
REVOKE ALL ON SCHEMA archive FROM PUBLIC, anon, authenticated;

DO $$
BEGIN
  IF to_regclass('public.bookings') IS NOT NULL THEN
    ALTER TABLE public.bookings SET SCHEMA archive;
  END IF;
END;
$$;

COMMIT;
