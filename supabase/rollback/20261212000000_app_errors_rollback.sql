-- Undo 20261212000000_app_errors.sql: removes the app error log.
BEGIN;
DROP FUNCTION IF EXISTS public.record_app_error(TEXT, TEXT, TEXT, TEXT);
DROP TABLE IF EXISTS public.app_errors;
COMMIT;
