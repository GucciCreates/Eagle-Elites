import { addDays } from '@/lib/date/pakistan';
import { feeState, nextFeeDay, type FeeFields } from '@/lib/fees';

export type FeeReceipt = {
  id: string;
  /** First of the month its fee day is in. */
  fee_month: string;
  amount_pkr: number;
  method: 'online' | 'cash';
  /** Cash only: who took it. */
  paid_to: string | null;
  paid_on: string | null;
  status: 'pending' | 'accepted' | 'rejected';
  review_note: string | null;
  created_at: string;
};
/** A payment the office recorded. */
export type FeePaid = { fee_month: string; amount: number; paid_on: string | null };

export type FeeView = {
  status: 'paid' | 'unpaid' | 'waiting' | 'later';
  /** The month shown: the oldest one still to be sent. */
  month: string;
  from: string | null;
  to: string | null;
  payBy: string | null;
  canSend: boolean;
  /** The office said no to the last try for this month. */
  refused: FeeReceipt | null;
  /** Other months that are due and not sent. */
  more: number;
};

/** Who takes cash, besides the drivers. */
export const CASH_TAKERS = ['Hammad', 'Waleed'];

const monthStart = (date: string) => `${date.slice(0, 7)}-01`;

/** What the Fees page says. A payment waits for the office before it counts as paid. */
export function feeView(student: FeeFields, receipts: FeeReceipt[], today: string, graceDays: number): FeeView {
  const fee = feeState(student, today, graceDays);
  const due = fee.due ?? monthStart(today);
  const start = student.fee_start_date ?? due;
  const months = [due];
  while (months.length < fee.owed) months.push(nextFeeDay(start, months[months.length - 1]));
  const open = months.filter((day) => !receipts.some((receipt) => receipt.fee_month === monthStart(day) && receipt.status !== 'rejected'));
  const from = open[0] ?? due;
  const month = monthStart(from);
  const sent = open.length === 0;
  const canSend = !sent && (fee.owed > 0 || fee.state === 'soon');
  return {
    status: sent ? 'waiting' : fee.owed > 0 ? 'unpaid' : fee.due && !fee.paidUntil ? 'later' : 'paid',
    month,
    from: fee.due && from,
    to: fee.due && addDays(nextFeeDay(start, from), -1),
    payBy: from === fee.due ? fee.payBy : fee.due && addDays(from, graceDays),
    canSend,
    refused: (canSend && receipts.filter((receipt) => receipt.fee_month === month && receipt.status === 'rejected').sort((a, b) => b.created_at.localeCompare(a.created_at))[0]) || null,
    more: fee.owed > 0 ? Math.max(0, open.length - 1) : 0,
  };
}

export type FeeEntry = { key: string; date: string; amount: number; how: string; status: 'paid' | 'waiting' | 'refused' };

/** Newest first: what the office recorded, and what it hasn't accepted. */
export function feeHistory(receipts: FeeReceipt[], payments: FeePaid[]): FeeEntry[] {
  const how = (receipt: FeeReceipt | undefined) => (!receipt ? 'Recorded by the office' : receipt.method === 'cash' ? `Cash to ${receipt.paid_to}` : 'Receipt');
  return [
    ...payments.map((payment) => ({
      key: `paid-${payment.fee_month}`,
      date: payment.paid_on ?? payment.fee_month,
      amount: Number(payment.amount),
      how: how(receipts.find((receipt) => receipt.fee_month === payment.fee_month && receipt.status === 'accepted')),
      status: 'paid' as const,
    })),
    ...receipts
      .filter((receipt) => receipt.status !== 'accepted')
      .map((receipt) => ({
        key: receipt.id,
        date: receipt.paid_on ?? receipt.created_at.slice(0, 10),
        amount: receipt.amount_pkr,
        how: how(receipt),
        status: receipt.status === 'pending' ? ('waiting' as const) : ('refused' as const),
      })),
  ].sort((a, b) => b.date.localeCompare(a.date));
}
