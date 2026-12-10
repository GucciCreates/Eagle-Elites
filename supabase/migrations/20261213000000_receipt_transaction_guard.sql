-- ---------------------------------------------------------------------------
-- A bank transaction ID can back only one fee receipt.
--
-- The admin Receipts screen flags a reused ID, but only among the receipts it
-- has loaded, and only once someone looks. This stops it when the rider sends
-- it: "TX 12-34" and "tx1234" count as the same ID, and an ID on a rejected
-- receipt can be used again. Existing receipts are not checked or changed.
--
-- Adds one index, one function and one trigger. Re-runnable.
-- Undo: supabase/rollback/20261213000000_receipt_transaction_guard_rollback.sql
-- ---------------------------------------------------------------------------

BEGIN;

CREATE INDEX IF NOT EXISTS fee_receipts_transaction_idx
  ON public.fee_receipts ((upper(regexp_replace(transaction_id, '[^A-Za-z0-9]', '', 'g'))))
  WHERE status <> 'rejected';

CREATE OR REPLACE FUNCTION public.fee_receipt_transaction_once()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.status <> 'rejected' AND EXISTS (
    SELECT 1 FROM public.fee_receipts r
    WHERE r.status <> 'rejected'
      AND r.id <> NEW.id
      AND upper(regexp_replace(r.transaction_id, '[^A-Za-z0-9]', '', 'g')) = upper(regexp_replace(NEW.transaction_id, '[^A-Za-z0-9]', '', 'g'))
  ) THEN
    RAISE EXCEPTION 'This transaction ID is already on another receipt. Check it in your bank app.' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS fee_receipt_transaction_once ON public.fee_receipts;
CREATE TRIGGER fee_receipt_transaction_once
  BEFORE INSERT ON public.fee_receipts
  FOR EACH ROW EXECUTE FUNCTION public.fee_receipt_transaction_once();

REVOKE ALL ON FUNCTION public.fee_receipt_transaction_once() FROM PUBLIC, anon, authenticated;

COMMIT;
