-- Undo 20261207000000_daily_time_rules.sql: back to "change once per day" and
-- one time list for every weekday. Settings keys added there are left in place
-- (harmless; the old code ignores them).

CREATE OR REPLACE FUNCTION public.weekly_schedules_guard()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF public.is_privileged() THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.change_count := 0;
    NEW.last_changed_at := NULL;
    RETURN NEW;
  END IF;

  NEW.student_id := OLD.student_id;
  NEW.week_start := OLD.week_start;
  NEW.day_of_week := OLD.day_of_week;

  -- The counter can only go up, by at most one per update.
  NEW.change_count := LEAST(
    GREATEST(COALESCE(NEW.change_count, 0), COALESCE(OLD.change_count, 0)),
    COALESCE(OLD.change_count, 0) + 1
  );

  IF COALESCE(OLD.change_count, 0) >= 1
     AND (NEW.morning_departure IS DISTINCT FROM OLD.morning_departure
          OR NEW.evening_departure IS DISTINCT FROM OLD.evening_departure) THEN
    RAISE EXCEPTION 'You have already used your one allowed change for this day.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS weekly_schedules_guard ON public.weekly_schedules;
CREATE TRIGGER weekly_schedules_guard
  BEFORE INSERT OR UPDATE ON public.weekly_schedules
  FOR EACH ROW EXECUTE FUNCTION public.weekly_schedules_guard();

CREATE OR REPLACE FUNCTION validate_schedule_times()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_group UUID;
BEGIN
  IF EXISTS (SELECT 1 FROM admin_users WHERE id = auth.uid()) THEN
    RETURN NEW;
  END IF;

  SELECT departure_group_id INTO v_group FROM profiles WHERE id = NEW.student_id;

  IF (TG_OP = 'INSERT' OR NEW.morning_departure IS DISTINCT FROM OLD.morning_departure)
     AND NOT is_allowed_time(v_group, 'arrival', NEW.morning_departure) THEN
    RAISE EXCEPTION 'Arrival time % is not an available option.', NEW.morning_departure
      USING ERRCODE = 'check_violation';
  END IF;

  IF (TG_OP = 'INSERT' OR NEW.evening_departure IS DISTINCT FROM OLD.evening_departure)
     AND NOT is_allowed_time(v_group, 'departure', NEW.evening_departure) THEN
    RAISE EXCEPTION 'Departure time % is not an available option.', NEW.evening_departure
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS weekly_schedules_validate_times ON public.weekly_schedules;
CREATE TRIGGER weekly_schedules_validate_times
  BEFORE INSERT OR UPDATE OF morning_departure, evening_departure
  ON public.weekly_schedules
  FOR EACH ROW EXECUTE FUNCTION public.validate_schedule_times();

DROP FUNCTION IF EXISTS public.is_allowed_time_on(UUID, TEXT, TIME, INT);
DROP FUNCTION IF EXISTS public.schedule_time_closes_at(DATE, TEXT, TIME);
DROP FUNCTION IF EXISTS public.schedule_row_date(DATE, TEXT);
ALTER TABLE public.time_options DROP CONSTRAINT IF EXISTS time_options_weekdays_valid;
ALTER TABLE public.time_options DROP COLUMN IF EXISTS weekdays;
