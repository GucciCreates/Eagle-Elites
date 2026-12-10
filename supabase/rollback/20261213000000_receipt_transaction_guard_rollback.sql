-- Undo 20261213000000_receipt_transaction_guard.sql.
BEGIN;
DROP TRIGGER IF EXISTS fee_receipt_transaction_once ON public.fee_receipts;
DROP FUNCTION IF EXISTS public.fee_receipt_transaction_once();
DROP INDEX IF EXISTS public.fee_receipts_transaction_idx;
COMMIT;
