-- Undo 20261209010000_departure_slot_cutoff.sql: restores the guard from
-- 20261020215412_security_rls.sql (slot checks only, no 10:00 AM cutoff).
CREATE OR REPLACE FUNCTION public.departure_selections_guard()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF public.is_privileged() THEN
    RETURN NEW;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.departure_slots s
    JOIN public.profiles p ON p.id = NEW.student_id
    WHERE s.id = NEW.slot_id
      AND s.group_id = p.departure_group_id
      AND s.status = 'available'
      AND s.slot_date = NEW.selection_date
  ) THEN
    RAISE EXCEPTION 'This departure slot is not available for you.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END;
$$;
