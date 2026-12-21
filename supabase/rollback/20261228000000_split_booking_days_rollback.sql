-- Rollback for supabase/migrations/20261228000000_split_booking_days.sql:
-- back to the 20261227000000_qa_db_hardening.sql version of trim_bookings().
-- Booking links moved to the later half stay where they are (they are correct).
BEGIN;

DROP FUNCTION IF EXISTS public.trim_bookings(UUID, DATE, DATE, UUID);
CREATE OR REPLACE FUNCTION public.trim_bookings(p_student UUID, p_from DATE, p_to DATE, p_keep UUID DEFAULT NULL)
RETURNS VOID LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  -- Split any booking that strictly encloses p_from..p_to into before and after halves.
  INSERT INTO public.ride_bookings (student_id, kind, starts_on, ends_on, days, created_at)
  SELECT student_id, kind, p_to + 1, ends_on, days, created_at
  FROM public.ride_bookings
  WHERE student_id = p_student AND id IS DISTINCT FROM p_keep AND starts_on < p_from AND ends_on > p_to;
  UPDATE public.ride_bookings SET ends_on = p_from - 1
  WHERE student_id = p_student AND id IS DISTINCT FROM p_keep AND starts_on < p_from AND ends_on > p_to;
  DELETE FROM public.ride_bookings WHERE student_id = p_student AND id IS DISTINCT FROM p_keep AND starts_on >= p_from AND ends_on <= p_to;
  UPDATE public.ride_bookings SET ends_on = p_from - 1
  WHERE student_id = p_student AND id IS DISTINCT FROM p_keep AND starts_on < p_from AND ends_on BETWEEN p_from AND p_to;
  UPDATE public.ride_bookings SET starts_on = p_to + 1
  WHERE student_id = p_student AND id IS DISTINCT FROM p_keep AND starts_on BETWEEN p_from AND p_to AND ends_on > p_to;
$$;

REVOKE ALL ON FUNCTION public.trim_bookings(UUID, DATE, DATE, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.trim_bookings(UUID, DATE, DATE, UUID) TO service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;
