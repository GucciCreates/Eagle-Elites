-- Undo 20270103000000_phone_alerts.sql. Phones have to say yes to alerts again
-- if it is applied later. Messages already queued stay in inbox_messages.
BEGIN;
DROP TRIGGER IF EXISTS inbox_on_receipt ON public.fee_receipts;
DROP TRIGGER IF EXISTS inbox_on_ride_time ON public.ride_times;
DROP TRIGGER IF EXISTS inbox_on_stop_time ON public.ride_time_stops;
DROP TRIGGER IF EXISTS inbox_on_stop_gone ON public.ride_time_stops;
DROP FUNCTION IF EXISTS public.inbox_on_receipt();
DROP FUNCTION IF EXISTS public.inbox_on_ride_time();
DROP FUNCTION IF EXISTS public.queue_fee_days();
DROP FUNCTION IF EXISTS public.save_app_phone(TEXT);
DROP TABLE IF EXISTS public.app_phones;
COMMIT;
