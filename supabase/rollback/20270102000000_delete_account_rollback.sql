-- Undo 20270102000000_delete_account.sql. Deleted accounts don't come back.
-- The names on kept payments stay in fee_payments: dropping them would lose
-- who paid, so that column and the empty student_id are left as they are.
-- Files of accounts deleted in the last day may still be waiting in
-- deleted_accounts. Check before running this:
--   select count(*) from public.deleted_accounts where files_gone_at is null;
BEGIN;
DROP FUNCTION IF EXISTS public.delete_my_account();
DROP FUNCTION IF EXISTS public.erase_student(UUID);
DROP TABLE IF EXISTS public.deleted_accounts;
COMMIT;
