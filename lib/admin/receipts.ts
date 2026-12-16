/**
 * Checks on a fee receipt the rider sent, so the office can accept the
 * clean ones together. They compare the receipt with what the app knows;
 * they can't see the bank, so someone still finds each transaction there.
 */
export type ReceiptCheck = { key: 'amount' | 'unique' | 'month' | 'photo' | 'unpaid'; ok: boolean; text: string };

export type CheckableReceipt = {
  id: string;
  student_id: string;
  fee_month: string;
  amount_pkr: number;
  transaction_id: string;
  proof_path: string | null;
  status: 'pending' | 'accepted' | 'rejected';
  fee_status?: string | null;
  /** The student's monthly fee: route price, plus the AC surcharge if they ride AC. */
  route_fee?: number | null;
};

/** "TXN 12-34" and "txn1234" are the same transaction. */
export const normalizeTransaction = (id: string) => id.toUpperCase().replace(/[^A-Z0-9]/g, '');

export function receiptChecks(receipt: CheckableReceipt, all: CheckableReceipt[], thisMonth: string): ReceiptCheck[] {
  const fee = receipt.route_fee ?? null;
  const txn = normalizeTransaction(receipt.transaction_id);
  const twin = all.find((other) => other.id !== receipt.id && other.status !== 'rejected' && normalizeTransaction(other.transaction_id) === txn);
  return [
    {
      key: 'amount',
      ok: fee !== null && fee > 0 && receipt.amount_pkr === fee,
      text: fee === null || fee <= 0 ? 'No monthly fee to compare' : receipt.amount_pkr === fee ? 'Amount matches the monthly fee' : 'Amount differs from the monthly fee',
    },
    {
      key: 'unique',
      ok: !twin,
      text: twin ? (twin.student_id === receipt.student_id ? 'Same transaction ID as their earlier receipt' : 'Same transaction ID as another rider’s receipt') : 'Transaction ID not used before',
    },
    { key: 'month', ok: receipt.fee_month === thisMonth, text: receipt.fee_month === thisMonth ? 'For this month' : 'Not for this month' },
    { key: 'photo', ok: Boolean(receipt.proof_path), text: receipt.proof_path ? 'Screenshot attached' : 'No screenshot' },
    { key: 'unpaid', ok: receipt.fee_status !== 'paid', text: receipt.fee_status === 'paid' ? 'Already marked paid' : 'Not paid yet this month' },
  ];
}

export const passesAll = (checks: ReceiptCheck[]) => checks.every((check) => check.ok);
