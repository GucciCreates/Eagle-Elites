-- Undoes 20261229000000_import.sql. What was imported stays; it can no longer
-- be undone from the app after this.
BEGIN;
DROP FUNCTION IF EXISTS public.undo_import(UUID, UUID);
DROP FUNCTION IF EXISTS public.import_put_back(TEXT, JSONB, JSONB);
DROP FUNCTION IF EXISTS public.save_import(UUID, JSONB);
DROP FUNCTION IF EXISTS public.import_state(UUID[]);
DROP TABLE IF EXISTS public.imports;
NOTIFY pgrst, 'reload schema';
COMMIT;
