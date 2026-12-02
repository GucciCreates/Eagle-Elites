-- Rollback for 20261203000000_student_app_v2.sql.
-- Removes seat pauses, ride ratings and fee receipts (their rows are lost).
-- Files already in the fee-receipts bucket are kept; delete them in the dashboard if wanted.
BEGIN;

DO $$
BEGIN
  IF to_regclass('storage.objects') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Students upload own fee receipts" ON storage.objects;
    DROP POLICY IF EXISTS "Read fee receipts" ON storage.objects;
  END IF;
END $$;

DROP TABLE IF EXISTS public.fee_receipts;
DROP TABLE IF EXISTS public.ride_ratings;
DROP TABLE IF EXISTS public.seat_pauses;
DROP FUNCTION IF EXISTS public.seat_pauses_guard();
DROP FUNCTION IF EXISTS public.seat_pauses_free_seats();
DROP FUNCTION IF EXISTS public.ride_ratings_fill_trip();

COMMIT;
