-- Undo 20261209020000_retire_bookings.sql: moves the table back to `public`
-- with its data, policies and grants. Does nothing if it was dropped for good.
DO $$
BEGIN
  IF to_regclass('archive.bookings') IS NOT NULL AND to_regclass('public.bookings') IS NULL THEN
    ALTER TABLE archive.bookings SET SCHEMA public;
  END IF;
END;
$$;
