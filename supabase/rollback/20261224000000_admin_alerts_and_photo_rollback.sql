-- Undoes 20261224000000_admin_alerts_and_photo.sql.
-- Existing uploaded passport photos remain in storage; only policies, columns
-- and functions return to their 20261223000000 state.
BEGIN;

CREATE OR REPLACE FUNCTION public.application_ready(p_student UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = p_student AND p.gender IS NOT NULL
      AND btrim(COALESCE(p.guardian_name, '')) <> ''
      AND btrim(COALESCE(p.guardian_relation, '')) <> ''
      AND btrim(COALESCE(p.guardian_phone, '')) <> ''
  ) AND EXISTS (SELECT 1 FROM public.student_cnics WHERE student_id = p_student)
    AND (SELECT COUNT(*) = 4 FROM public.student_documents
         WHERE student_id = p_student AND kind <> 'uni_card' AND status <> 'rejected')
$$;

CREATE OR REPLACE FUNCTION public.student_documents_settle()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.status = 'rejected' AND NEW.kind <> 'uni_card' THEN
    UPDATE public.profiles SET status = 'payment_pending' WHERE id = NEW.student_id AND status = 'pending';
  ELSIF public.application_ready(NEW.student_id) THEN
    UPDATE public.profiles SET status = 'pending', applied_at = COALESCE(applied_at, NOW())
    WHERE id = NEW.student_id AND status = 'payment_pending';
  END IF;
  RETURN NULL;
END;
$$;

DROP FUNCTION IF EXISTS public.find_their_van(UUID, TEXT);
CREATE FUNCTION public.find_their_van(p_trip UUID, p_query TEXT)
RETURNS TABLE (student_id UUID, full_name TEXT, gender TEXT, campus TEXT, stop_name TEXT, state TEXT, coaster_number TEXT, van_time TIME)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p.id, p.full_name::TEXT, p.gender::TEXT, ro.name::TEXT, COALESCE(r.stop_name, pp.name)::TEXT,
    CASE WHEN r.id IS NULL OR (r.status IN ('skipped', 'told') AND r.trip_id IS DISTINCT FROM p_trip) THEN 'none'
      WHEN r.trip_id IS NULL THEN 'wait'
      WHEN r.trip_id <> p_trip THEN 'other'
      WHEN r.status IN ('skipped', 'told') THEN 'off'
      ELSE 'here' END,
    c.coaster_number::TEXT, r.stop_time
  FROM public.run_trips t
  JOIN public.profiles p ON p.status = 'active' AND p.role = 'student' AND strpos(lower(p.full_name), lower(btrim(p_query))) > 0
  LEFT JOIN public.run_riders r ON r.student_id = p.id AND r.run_date = t.run_date AND r.leg = t.leg
  LEFT JOIN public.run_trips o ON o.id = r.trip_id
  LEFT JOIN public.coasters c ON c.id = o.coaster_id
  LEFT JOIN public.routes ro ON ro.id = p.route_id
  LEFT JOIN public.pickup_points pp ON pp.id = p.pickup_point_id
  WHERE t.id = p_trip AND t.run_date = public.pk_today() AND public.drives_trip(p_trip)
    AND char_length(btrim(COALESCE(p_query, ''))) >= 3
  ORDER BY (r.trip_id = p_trip) DESC NULLS LAST, p.full_name LIMIT 8
$$;

REVOKE ALL ON FUNCTION public.find_their_van(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.find_their_van(UUID, TEXT) TO authenticated, service_role;

ALTER TABLE public.run_riders
  DROP COLUMN IF EXISTS missed_no_seat_at,
  DROP COLUMN IF EXISTS missed_no_seat_why,
  DROP COLUMN IF EXISTS missed_resolved_at;

ALTER TABLE public.profiles
  DROP COLUMN IF EXISTS photo_path;

DO $$ BEGIN
  IF to_regclass('storage.objects') IS NULL THEN RETURN; END IF;
  DROP POLICY IF EXISTS "Students upload own passport photo" ON storage.objects;
  DROP POLICY IF EXISTS "Read student passport photos" ON storage.objects;
END $$;

NOTIFY pgrst, 'reload schema';
COMMIT;
