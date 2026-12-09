-- ---------------------------------------------------------------------------
-- Departure slots close at 10:00 AM, in the database too (audit S9).
--
-- The student app stops slot choices for a day at 10:00 AM Pakistan time
-- (components/student/departure-slots.tsx, rider-dashboard `closed`), but the
-- database accepted a choice at any time, so a direct API call could still
-- pick or change a slot late. This adds the same rule to the existing guard:
-- a student can choose or change a slot only for today before 10:00 AM, or
-- for a later date. Staff (is_privileged) can still change anything.
--
-- On UPDATE the row keeps its student and date, so an upsert can't move a
-- choice to another day.
--
-- Builds on departure_selections_guard from 20261020215412_security_rls.sql;
-- the slot checks there are unchanged. Re-runnable.
-- Undo: supabase/rollback/20261209010000_departure_slot_cutoff_rollback.sql
-- ---------------------------------------------------------------------------

BEGIN;

CREATE OR REPLACE FUNCTION public.departure_selections_guard()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now TIMESTAMP := NOW() AT TIME ZONE 'Asia/Karachi';
BEGIN
  IF public.is_privileged() THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    NEW.student_id := OLD.student_id;
    NEW.selection_date := OLD.selection_date;
  END IF;

  -- Same cutoff the student app shows: 10:00 AM on the day of the slot.
  IF v_now >= NEW.selection_date + TIME '10:00' THEN
    RAISE EXCEPTION 'Choosing a departure slot for this day closed at 10:00 AM.'
      USING ERRCODE = 'check_violation';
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

DROP TRIGGER IF EXISTS departure_selections_guard ON public.departure_selections;
CREATE TRIGGER departure_selections_guard
  BEFORE INSERT OR UPDATE ON public.departure_selections
  FOR EACH ROW EXECUTE FUNCTION public.departure_selections_guard();

COMMIT;
