-- Rollback for 20261205000000_safety_and_seats.sql.
-- Removes van locations, extra-ride requests, incident reports and accepted
-- ride agreements (their rows are lost), the driver check dates and the stop
-- coordinates. Trips already given through the waitlist are kept.
BEGIN;

DROP TRIGGER IF EXISTS daily_assignments_give_freed_seat ON public.daily_assignments;
DROP FUNCTION IF EXISTS public.daily_assignments_give_freed_seat();
DROP FUNCTION IF EXISTS public.my_driver(DATE);

DROP TABLE IF EXISTS public.van_locations;
DROP TABLE IF EXISTS public.extra_ride_requests;
DROP TABLE IF EXISTS public.incidents;
DROP TABLE IF EXISTS public.ride_agreements;

DROP FUNCTION IF EXISTS public.van_locations_stamp();
DROP FUNCTION IF EXISTS public.extra_ride_requests_guard();
DROP FUNCTION IF EXISTS public.incidents_fill();
DROP FUNCTION IF EXISTS public.incidents_stamp_handling();
DROP FUNCTION IF EXISTS public.ride_agreements_stamp();

ALTER TABLE public.drivers
  DROP CONSTRAINT IF EXISTS drivers_driving_since_valid,
  DROP COLUMN IF EXISTS cnic_checked_on,
  DROP COLUMN IF EXISTS licence_checked_on,
  DROP COLUMN IF EXISTS licence_expires_on,
  DROP COLUMN IF EXISTS police_check_on,
  DROP COLUMN IF EXISTS driving_since;

ALTER TABLE public.pickup_points
  DROP CONSTRAINT IF EXISTS pickup_points_coordinates_valid,
  DROP COLUMN IF EXISTS latitude,
  DROP COLUMN IF EXISTS longitude;

COMMIT;
