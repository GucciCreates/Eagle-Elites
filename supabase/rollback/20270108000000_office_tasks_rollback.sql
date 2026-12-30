-- Undo 20270108000000_office_tasks.sql. Loses the saved van setups and the dates
-- of tasks that are not published. Published dates and chosen vans stay.
BEGIN;
DROP FUNCTION IF EXISTS public.set_vans(DATE, UUID, JSONB, BOOLEAN);
DROP FUNCTION IF EXISTS public.revoke_task(UUID);
DROP FUNCTION IF EXISTS public.save_task(UUID, TEXT, DATE, UUID);
DROP TABLE IF EXISTS public.van_setups;
ALTER TABLE public.ride_plans DROP COLUMN IF EXISTS next_day;
COMMIT;
