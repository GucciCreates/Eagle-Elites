-- Undo 20270106000000_vans.sql. Loses which student was in which van, late vans,
-- cancelled departures, own closing times, the drivers' names on the vans, van
-- notes, sectors, each university's own time, and the plans with what students
-- picked for those days.
BEGIN;

CREATE OR REPLACE FUNCTION public.ride_after_deadline(p_kind TEXT, p_date DATE, p_old UUID, p_new UUID)
RETURNS UUID LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE
    WHEN NOW() < public.ride_closes_at(p_kind, p_date) THEN p_new
    WHEN p_new IS NULL AND NOW() < (p_date + (SELECT ride_time FROM public.ride_times WHERE id = p_old)) AT TIME ZONE 'Asia/Karachi' THEN NULL
    ELSE p_old
  END
$$;

CREATE OR REPLACE FUNCTION public.save_ride(p_date DATE, p_every BOOLEAN, p_arrival UUID, p_stop UUID, p_departure UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_me UUID := auth.uid();
  v_today DATE := public.pk_today();
  v_weekday INT := EXTRACT(ISODOW FROM p_date);
  v_days JSONB := (SELECT value -> 'days' FROM public.app_settings WHERE key = 'rides');
  v_usual public.weekly_rides%ROWTYPE;
  v_old public.day_rides%ROWTYPE;
  v_has_usual BOOLEAN;
BEGIN
  -- Also makes two saves by the same student wait for each other.
  PERFORM 1 FROM public.profiles WHERE id = v_me AND role = 'student' AND status = 'active' FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'You can choose rides once the office approves you.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_date IS NULL OR p_date < v_today OR p_date > v_today + 120 THEN
    RAISE EXCEPTION 'Choose a day from today, up to four months ahead.' USING ERRCODE = 'check_violation';
  END IF;
  IF NOT COALESCE(v_days, '[1, 2, 3, 4, 5]') @> to_jsonb(v_weekday) OR EXISTS (SELECT 1 FROM public.holidays WHERE date = p_date) THEN
    RAISE EXCEPTION 'There are no rides on that day.' USING ERRCODE = 'check_violation';
  END IF;
  IF p_every THEN
    PERFORM public.set_weekly_ride(v_me, v_weekday, p_arrival, p_stop, p_departure, p_date);
    RETURN;
  END IF;

  SELECT * INTO v_usual FROM public.weekly_rides WHERE student_id = v_me AND weekday = v_weekday;
  v_has_usual := FOUND;
  SELECT * INTO v_old FROM public.day_rides WHERE student_id = v_me AND ride_date = p_date;
  IF NOT FOUND THEN
    v_old.arrival_id := v_usual.arrival_id; v_old.stop_id := v_usual.stop_id; v_old.departure_id := v_usual.departure_id;
  END IF;
  -- What stays as it was isn't checked again: the office may have hidden it since.
  PERFORM public.check_ride_choice(
    CASE WHEN (p_arrival, p_stop) IS DISTINCT FROM (v_old.arrival_id, v_old.stop_id) THEN p_arrival END, p_stop,
    CASE WHEN p_departure IS DISTINCT FROM v_old.departure_id THEN p_departure END);
  IF public.ride_after_deadline('arrival', p_date, v_old.arrival_id, p_arrival) IS DISTINCT FROM p_arrival
     OR (p_stop IS DISTINCT FROM v_old.stop_id AND p_arrival IS NOT NULL AND NOW() >= public.ride_closes_at('arrival', p_date)) THEN
    RAISE EXCEPTION 'The time to change this arrival has passed.' USING ERRCODE = 'check_violation';
  END IF;
  IF public.ride_after_deadline('departure', p_date, v_old.departure_id, p_departure) IS DISTINCT FROM p_departure THEN
    RAISE EXCEPTION 'The time to change this departure has passed.' USING ERRCODE = 'check_violation';
  END IF;

  IF v_has_usual AND (v_usual.arrival_id, v_usual.stop_id, v_usual.departure_id) IS NOT DISTINCT FROM (p_arrival, p_stop, p_departure) THEN
    DELETE FROM public.day_rides WHERE student_id = v_me AND ride_date = p_date;
  ELSE
    INSERT INTO public.day_rides (student_id, ride_date, arrival_id, stop_id, departure_id)
    VALUES (v_me, p_date, p_arrival, p_stop, p_departure)
    ON CONFLICT (student_id, ride_date) DO UPDATE
      SET arrival_id = EXCLUDED.arrival_id, stop_id = EXCLUDED.stop_id, departure_id = EXCLUDED.departure_id, updated_at = NOW();
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.set_weekly_ride(p_student UUID, p_weekday INT, p_arrival UUID, p_stop UUID, p_departure UUID, p_date DATE)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_today DATE := public.pk_today();
  v_near DATE := (SELECT d FROM unnest(ARRAY[v_today, v_today + 1]) d WHERE EXTRACT(ISODOW FROM d) = p_weekday);
  v_usual public.weekly_rides%ROWTYPE;
  v_day public.day_rides%ROWTYPE;
  v_arrival UUID; v_stop UUID; v_departure UUID;
BEGIN
  PERFORM public.check_ride_choice(p_arrival, p_stop, p_departure);
  SELECT * INTO v_usual FROM public.weekly_rides WHERE student_id = p_student AND weekday = p_weekday;
  IF FOUND AND p_date IS NULL AND (v_usual.arrival_id, v_usual.stop_id, v_usual.departure_id) IS NOT DISTINCT FROM (p_arrival, p_stop, p_departure) THEN
    RETURN;
  END IF;
  IF v_near IS NOT NULL THEN
    SELECT * INTO v_day FROM public.day_rides WHERE student_id = p_student AND ride_date = v_near;
    IF NOT FOUND THEN
      v_day.arrival_id := v_usual.arrival_id; v_day.stop_id := v_usual.stop_id; v_day.departure_id := v_usual.departure_id;
    END IF;
    v_arrival := public.ride_after_deadline('arrival', v_near, v_day.arrival_id, p_arrival);
    v_stop := CASE WHEN v_arrival IS NULL THEN NULL WHEN NOW() < public.ride_closes_at('arrival', v_near) THEN p_stop ELSE v_day.stop_id END;
    v_departure := public.ride_after_deadline('departure', v_near, v_day.departure_id, p_departure);
  END IF;

  DELETE FROM public.day_rides
  WHERE student_id = p_student AND ride_date >= v_today AND EXTRACT(ISODOW FROM ride_date) = p_weekday
    AND (ride_date IS NOT DISTINCT FROM p_date OR arrival_id IS NOT NULL OR departure_id IS NOT NULL);
  INSERT INTO public.weekly_rides (student_id, weekday, arrival_id, stop_id, departure_id)
  VALUES (p_student, p_weekday, p_arrival, p_stop, p_departure)
  ON CONFLICT (student_id, weekday) DO UPDATE
    SET arrival_id = EXCLUDED.arrival_id, stop_id = EXCLUDED.stop_id, departure_id = EXCLUDED.departure_id, updated_at = NOW();
  IF v_near IS NOT NULL AND (v_arrival, v_stop, v_departure) IS DISTINCT FROM (p_arrival, p_stop, p_departure) THEN
    INSERT INTO public.day_rides (student_id, ride_date, arrival_id, stop_id, departure_id)
    VALUES (p_student, v_near, v_arrival, v_stop, v_departure)
    ON CONFLICT (student_id, ride_date) DO NOTHING;
  END IF;
END;
$$;

DROP TRIGGER IF EXISTS inbox_on_ride_time ON public.ride_times;
CREATE TRIGGER inbox_on_ride_time AFTER UPDATE OF ride_time, active ON public.ride_times
  FOR EACH ROW WHEN (NEW.ride_time <> OLD.ride_time OR (OLD.active AND NOT NEW.active)) EXECUTE FUNCTION public.inbox_on_ride_time();

-- Stops that no arrival goes to stay hidden: show them again in the stop list if needed.
CREATE OR REPLACE FUNCTION public.profiles_onboarding_v2()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  privileged BOOLEAN := public.is_privileged();
  old_status TEXT;
  in_onboarding BOOLEAN;
  target_route UUID;
  left_seats INTEGER;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NOT privileged THEN
      NEW.rejection_code := NULL;
      NEW.waitlisted := FALSE;
      NEW.resubmission_count := 0;
      NEW.payment_reference := NULL;
      NEW.amount_due := NULL;
    END IF;
  ELSE
    old_status := COALESCE(OLD.status, 'incomplete');

    IF NOT privileged THEN
      -- Server-managed columns.
      NEW.rejection_code := OLD.rejection_code;
      NEW.waitlisted := OLD.waitlisted;
      NEW.resubmission_count := OLD.resubmission_count;
      NEW.payment_reference := OLD.payment_reference;
      NEW.amount_due := OLD.amount_due;

      -- Student-editable only while onboarding (same rule as the guard).
      in_onboarding := old_status IN ('incomplete', 'payment_pending', 'rejected')
        OR (old_status = 'pending' AND OLD.applied_at IS NULL);
      IF NOT in_onboarding THEN
        NEW.requested_route_id := OLD.requested_route_id;
        NEW.pickup_point_id := OLD.pickup_point_id;
        NEW.student_id_card_path := OLD.student_id_card_path;
        -- Female / Male: chosen once; after that the office changes it.
        IF OLD.gender IS NOT NULL THEN NEW.gender := OLD.gender; END IF;
      END IF;
      -- AC changes the monthly fee, so it is the student's choice until the first payment.
      IF EXISTS (SELECT 1 FROM public.fee_payments f WHERE f.student_id = OLD.id) THEN
        NEW.wants_ac := OLD.wants_ac;
      END IF;
    END IF;

    -- Fix-and-resubmit: clear the previous rejection.
    IF old_status = 'rejected' AND NEW.status = 'payment_pending' THEN
      NEW.resubmission_count := OLD.resubmission_count + 1;
      NEW.rejected_reason := NULL;
      NEW.rejection_code := NULL;
    END IF;
  END IF;

  -- Pickup point must belong to the chosen route.
  IF NEW.pickup_point_id IS NOT NULL AND NEW.requested_route_id IS NOT NULL
     AND NOT EXISTS (
       SELECT 1 FROM public.pickup_points
       WHERE id = NEW.pickup_point_id AND (route_id = NEW.requested_route_id OR EXISTS (
         SELECT 1 FROM public.routes ro JOIN public.home_route_sectors hs ON hs.sector_id = ro.sector_id
         WHERE ro.id = NEW.requested_route_id AND hs.home_route_id = pickup_points.home_route_id))
     ) THEN
    RAISE EXCEPTION 'The selected pickup point is not on the selected route.'
      USING ERRCODE = 'check_violation';
  END IF;

  IF NEW.payment_reference IS NULL THEN
    NEW.payment_reference := public.new_payment_reference();
  END IF;

  -- Amount due = the first payment: one month's fee (+ AC).
  target_route := COALESCE(NEW.requested_route_id, NEW.route_id);
  IF NOT privileged OR NEW.amount_due IS NULL
     OR (TG_OP = 'UPDATE' AND (
          NEW.requested_route_id IS DISTINCT FROM OLD.requested_route_id
          OR NEW.wants_ac IS DISTINCT FROM OLD.wants_ac)) THEN
    IF target_route IS NOT NULL THEN
      NEW.amount_due := public.onboarding_amount_due(target_route, NEW.wants_ac);
    ELSIF NOT privileged THEN
      NEW.amount_due := NULL;
    END IF;
  END IF;

  -- When the photos are in, join the waitlist if the route is full. A student
  -- who only sends a photo again keeps the seat they had.
  IF TG_OP = 'UPDATE' AND NEW.requested_route_id IS NOT NULL AND (
       (NEW.status = 'pending' AND COALESCE(OLD.status, '') <> 'pending' AND OLD.applied_at IS NULL)
       OR (NOT privileged AND OLD.applied_at IS NOT NULL AND NEW.status IN ('payment_pending', 'pending')
           AND NEW.requested_route_id IS DISTINCT FROM OLD.requested_route_id)
     ) THEN
    SELECT a.seats_left INTO left_seats
    FROM public.route_availability() a WHERE a.route_id = NEW.requested_route_id;
    NEW.waitlisted := left_seats IS NOT NULL AND left_seats <= 0;
  END IF;

  RETURN NEW;
END;
$$;
DROP FUNCTION IF EXISTS public.set_arrival_cutoff(TIME);
DROP FUNCTION IF EXISTS public.remove_arrival(UUID);
DROP FUNCTION IF EXISTS public.save_arrival(UUID, TIME, JSONB);
DROP FUNCTION IF EXISTS public.stops_follow_arrivals();
DROP FUNCTION IF EXISTS public.show_university(TEXT, BOOLEAN);
DROP FUNCTION IF EXISTS public.add_university(TEXT, INT);
DROP FUNCTION IF EXISTS public.set_plan_days(DATE, DATE, UUID);
DROP FUNCTION IF EXISTS public.remove_plan(UUID);
DROP FUNCTION IF EXISTS public.save_plan(UUID, TEXT, UUID);
DROP FUNCTION IF EXISTS public.save_departure(UUID, UUID, TIME, TIME, JSONB);
DROP FUNCTION IF EXISTS public.same_vans(DATE, UUID);
DROP FUNCTION IF EXISTS public.set_van_note(DATE, UUID, UUID, TEXT);
DROP FUNCTION IF EXISTS public.office_unpicked(DATE);
DROP FUNCTION IF EXISTS public.my_vans();
DROP FUNCTION IF EXISTS public.office_riders(DATE, TEXT);
DROP FUNCTION IF EXISTS public.choose_van(DATE, UUID, UUID[], UUID);
DROP FUNCTION IF EXISTS public.send_vans(DATE, UUID);
DROP FUNCTION IF EXISTS public.set_van_road(DATE, UUID, UUID, TEXT);
DROP FUNCTION IF EXISTS public.set_van_late(DATE, UUID, UUID, INT);
DROP FUNCTION IF EXISTS public.cancel_departure(DATE, UUID, UUID);
DROP FUNCTION IF EXISTS public.save_van(UUID, TEXT, TEXT, INT, TEXT, TEXT, BOOLEAN);
DROP FUNCTION IF EXISTS public.lock_ride_day(DATE);
DROP FUNCTION IF EXISTS public.rides_on(DATE);
DROP FUNCTION IF EXISTS public.picked_departure(DATE, BOOLEAN, UUID, UUID);
DROP FUNCTION IF EXISTS public.departure_on(DATE, UUID);
DROP FUNCTION IF EXISTS public.last_leaves(UUID);
DROP FUNCTION IF EXISTS public.leaves_for(UUID, UUID);
DROP FUNCTION IF EXISTS public.serves(UUID, UUID);
DROP FUNCTION IF EXISTS public.in_plan(UUID, DATE);
DROP FUNCTION IF EXISTS public.ride_time_closes_at(UUID, DATE);
DROP TABLE IF EXISTS public.ride_seats, public.ride_vans, public.cancelled_rides, public.van_drivers;
-- Departures of other plans, and the days students picked them for.
DELETE FROM public.day_rides WHERE departure_id IN (SELECT id FROM public.ride_times WHERE plan_id IS NOT NULL);
DELETE FROM public.ride_times WHERE plan_id IS NOT NULL;
DROP TABLE IF EXISTS public.plan_days, public.departure_universities, public.uni_sectors;
ALTER TABLE public.ride_times DROP COLUMN IF EXISTS plan_id, DROP COLUMN IF EXISTS copied_from;
DROP TABLE IF EXISTS public.ride_plans;
DROP INDEX IF EXISTS public.ride_times_one_arrival;
ALTER TABLE public.pickup_points DROP COLUMN IF EXISTS area;
-- Two departures at the same time stay as they are: students may use both.
DO $$ BEGIN
  ALTER TABLE public.ride_times ADD CONSTRAINT ride_times_kind_ride_time_key UNIQUE (kind, ride_time);
EXCEPTION WHEN unique_violation THEN RAISE NOTICE 'Some departures share a time, so times are not kept unique.';
END $$;
ALTER TABLE public.ride_times DROP CONSTRAINT IF EXISTS ride_times_closes_before;
ALTER TABLE public.ride_times DROP COLUMN IF EXISTS closes_at;

COMMIT;
