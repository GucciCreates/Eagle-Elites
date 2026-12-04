-- ---------------------------------------------------------------------------
-- Daily pickup and return times (owner's rules, 2026-12-04).
--
-- The office sets the times. Each day a student rides, they pick one pickup
-- (arrival) time and one return (departure) time from the office's list, and
-- can change them as often as they like until:
--   * pickup: the day before, at `pickup_cutoff` (Settings; 9:00 PM until the
--     office changes it);
--   * return: that day at `return_cutoff` (10:00 AM), or at
--     `late_return_cutoff` (1:20 PM) for return times from `late_return_from`
--     (2:00 PM) onward.
-- No pick for a day = no ride that day. There is no seat limit per time.
-- The office can offer a time on some weekdays only (time_options.weekdays).
--
-- Replaces the old "change once per day" limit. change_count now just counts
-- changes for the office. Staff can change anything at any time.
--
-- Re-runnable. Undo: supabase/rollback/20261207000000_daily_time_rules_rollback.sql
-- ---------------------------------------------------------------------------

-- Settings (kept if already set).
UPDATE public.app_settings
SET value = jsonb_build_object(
      'pickup_cutoff', '21:00',
      'return_cutoff', '10:00',
      'late_return_cutoff', '13:20',
      'late_return_from', '14:00'
    ) || value
WHERE key = 'operations';

-- Weekdays a time runs on: ISO numbers, 1 = Monday … 7 = Sunday. Empty = every day.
ALTER TABLE public.time_options ADD COLUMN IF NOT EXISTS weekdays SMALLINT[];
ALTER TABLE public.time_options DROP CONSTRAINT IF EXISTS time_options_weekdays_valid;
ALTER TABLE public.time_options
  ADD CONSTRAINT time_options_weekdays_valid
  CHECK (weekdays IS NULL OR (weekdays <@ ARRAY[1, 2, 3, 4, 5, 6, 7]::SMALLINT[] AND cardinality(weekdays) BETWEEN 1 AND 7));

-- Date of a weekly_schedules row.
CREATE OR REPLACE FUNCTION public.schedule_row_date(p_week_start DATE, p_day TEXT)
RETURNS DATE
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT p_week_start + (array_position(
    ARRAY['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'], initcap(p_day)
  ) - 1);
$$;

-- When a time stops being changeable for that date (Pakistan local time).
CREATE OR REPLACE FUNCTION public.schedule_time_closes_at(p_date DATE, p_kind TEXT, p_time TIME)
RETURNS TIMESTAMP
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_setting TEXT;
BEGIN
  IF p_kind = 'arrival' THEN
    RETURN (p_date - 1) + COALESCE(NULLIF(public.operations_setting('pickup_cutoff'), '')::TIME, TIME '21:00');
  END IF;
  IF p_time IS NOT NULL
     AND p_time >= COALESCE(NULLIF(public.operations_setting('late_return_from'), '')::TIME, TIME '14:00') THEN
    v_setting := 'late_return_cutoff';
    RETURN p_date + COALESCE(NULLIF(public.operations_setting(v_setting), '')::TIME, TIME '13:20');
  END IF;
  RETURN p_date + COALESCE(NULLIF(public.operations_setting('return_cutoff'), '')::TIME, TIME '10:00');
END;
$$;

-- Is this time offered to this student's group on that weekday?
CREATE OR REPLACE FUNCTION public.is_allowed_time_on(p_group UUID, p_kind TEXT, t TIME, p_isodow INT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT t IS NULL
    -- No list set up yet for this kind: any time is accepted (as before).
    OR NOT EXISTS (
      SELECT 1 FROM public.time_options
      WHERE kind = p_kind AND active AND (group_id IS NULL OR group_id = p_group)
    )
    OR EXISTS (
      SELECT 1 FROM public.time_options
      WHERE kind = p_kind AND active AND time_value = t
        AND (group_id IS NULL OR group_id = p_group)
        AND (weekdays IS NULL OR p_isodow = ANY (weekdays))
    );
$$;

-- Student-chosen times must be on the office's list for that weekday.
CREATE OR REPLACE FUNCTION public.validate_schedule_times()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_group UUID;
  v_dow INT;
BEGIN
  IF public.is_privileged() THEN
    RETURN NEW;
  END IF;
  SELECT departure_group_id INTO v_group FROM public.profiles WHERE id = NEW.student_id;
  v_dow := EXTRACT(ISODOW FROM public.schedule_row_date(NEW.week_start, NEW.day_of_week))::INT;

  IF (TG_OP = 'INSERT' OR NEW.morning_departure IS DISTINCT FROM OLD.morning_departure)
     AND NOT public.is_allowed_time_on(v_group, 'arrival', NEW.morning_departure, v_dow) THEN
    RAISE EXCEPTION 'Arrival time % is not an available option.', NEW.morning_departure
      USING ERRCODE = 'check_violation';
  END IF;
  IF (TG_OP = 'INSERT' OR NEW.evening_departure IS DISTINCT FROM OLD.evening_departure)
     AND NOT public.is_allowed_time_on(v_group, 'departure', NEW.evening_departure, v_dow) THEN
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

-- Students: change as often as they like until the cutoffs.
CREATE OR REPLACE FUNCTION public.weekly_schedules_guard()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now TIMESTAMP := NOW() AT TIME ZONE 'Asia/Karachi';
  v_date DATE;
  v_pickup_changed BOOLEAN;
  v_return_changed BOOLEAN;
BEGIN
  IF public.is_privileged() THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    NEW.id := OLD.id;
    NEW.student_id := OLD.student_id;
    NEW.week_start := OLD.week_start;
    NEW.day_of_week := OLD.day_of_week;
  END IF;

  v_date := public.schedule_row_date(NEW.week_start, NEW.day_of_week);
  IF v_date IS NULL THEN
    RAISE EXCEPTION 'Unknown day %.', NEW.day_of_week USING ERRCODE = 'check_violation';
  END IF;

  v_pickup_changed := TG_OP = 'INSERT'
    OR NEW.morning_departure IS DISTINCT FROM OLD.morning_departure
    OR NEW.pickup_point_id IS DISTINCT FROM OLD.pickup_point_id;
  v_return_changed := (TG_OP = 'INSERT' AND NEW.evening_departure IS NOT NULL)
    OR (TG_OP = 'UPDATE' AND NEW.evening_departure IS DISTINCT FROM OLD.evening_departure);

  IF v_pickup_changed AND v_now >= public.schedule_time_closes_at(v_date, 'arrival', NEW.morning_departure) THEN
    RAISE EXCEPTION 'Pickup for this day closed at % the day before.',
      to_char(public.schedule_time_closes_at(v_date, 'arrival', NULL), 'FMHH12:MI AM')
      USING ERRCODE = 'check_violation';
  END IF;

  IF v_return_changed AND (
       v_now >= public.schedule_time_closes_at(v_date, 'departure', NEW.evening_departure)
       OR (TG_OP = 'UPDATE' AND OLD.evening_departure IS NOT NULL
           AND v_now >= public.schedule_time_closes_at(v_date, 'departure', OLD.evening_departure))
     ) THEN
    RAISE EXCEPTION 'Return times for this day are closed.' USING ERRCODE = 'check_violation';
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.change_count := 0;
    NEW.last_changed_at := NULL;
  ELSIF v_pickup_changed OR v_return_changed THEN
    NEW.change_count := COALESCE(OLD.change_count, 0) + 1;
    NEW.last_changed_at := NOW();
  ELSE
    NEW.change_count := OLD.change_count;
    NEW.last_changed_at := OLD.last_changed_at;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS weekly_schedules_guard ON public.weekly_schedules;
CREATE TRIGGER weekly_schedules_guard
  BEFORE INSERT OR UPDATE ON public.weekly_schedules
  FOR EACH ROW EXECUTE FUNCTION public.weekly_schedules_guard();
