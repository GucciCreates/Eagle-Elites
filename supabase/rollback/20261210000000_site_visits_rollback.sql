-- Undo 20261210000000_site_visits.sql. Insights stops showing "Before sign-up";
-- the website keeps working (visit calls fail quietly).
DROP FUNCTION IF EXISTS public.record_site_visit(TEXT, UUID);
DROP TABLE IF EXISTS public.site_visits;
