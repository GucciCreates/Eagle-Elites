/**
 * Checks on a fee receipt the rider sent, so the office can accept the
 * clean ones together. They compare the receipt with what the app knows;
 * they can't see the bank, so someone still finds each transaction there.
 */
export type ReceiptCheck = { key: 'amount' | 'unique' | 'month' | 'photo' | 'unpaid' | 'cash'; ok: boolean; text: string };

export type CheckableReceipt = {
  id: string;
  student_id: string;
  fee_month: string;
  amount_pkr: number;
  /** Cash has no transaction ID: the student names who took it. */
  method?: 'online' | 'cash';
  paid_to?: string | null;
  transaction_id: string | null;
  proof_path: string | null;
  status: 'pending' | 'accepted' | 'rejected';
  /** The student's first day not paid for (profiles.fee_due_date). */
  due_date?: string | null;
  /** The student's monthly fee: route price, plus the AC surcharge if they ride AC. */
  route_fee?: number | null;
};

/** "TXN 12-34" and "txn1234" are the same transaction. */
export const normalizeTransaction = (id: string | null) => (id ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');

export function receiptChecks(receipt: CheckableReceipt, all: CheckableReceipt[]): ReceiptCheck[] {
  const dueMonth = receipt.due_date ? `${receipt.due_date.slice(0, 7)}-01` : null;
  const alreadyPaid = dueMonth !== null && receipt.fee_month < dueMonth;
  const rightMonth = dueMonth === null || receipt.fee_month === dueMonth;
  const fee = receipt.route_fee ?? null;
  const txn = normalizeTransaction(receipt.transaction_id);
  const cash = receipt.method === 'cash';
  const twin = cash || !txn ? undefined : all.find((other) => other.id !== receipt.id && other.status !== 'rejected' && other.method !== 'cash' && normalizeTransaction(other.transaction_id) === txn);
  return [
    {
      key: 'amount',
      ok: fee !== null && fee > 0 && receipt.amount_pkr === fee,
      text: fee === null || fee <= 0 ? 'No monthly fee to compare' : receipt.amount_pkr === fee ? 'Amount matches the monthly fee' : 'Amount differs from the monthly fee',
    },
    // Always for a person to confirm, so cash is never accepted in bulk.
    cash ? { key: 'cash', ok: false, text: `Ask ${receipt.paid_to ?? 'the person'} if they got the cash` } : {
      key: 'unique',
      ok: !twin,
      text: twin ? (twin.student_id === receipt.student_id ? 'Same transaction ID as their earlier receipt' : 'Same transaction ID as another rider’s receipt') : 'Transaction ID not used before',
    },
    { key: 'month', ok: rightMonth, text: rightMonth ? 'For the month that is due' : 'Not for the month that is due' },
    { key: 'photo', ok: cash || Boolean(receipt.proof_path), text: receipt.proof_path ? (cash ? 'Photo of the slip attached' : 'Screenshot attached') : cash ? 'No slip: not needed for cash' : 'No screenshot' },
    { key: 'unpaid', ok: !alreadyPaid, text: alreadyPaid ? 'That month is already paid' : 'That month is not paid yet' },
  ];
}

export const passesAll = (checks: ReceiptCheck[]) => checks.every((check) => check.ok);
