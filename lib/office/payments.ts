import { feeView, type FeeReceipt, type FeeView } from '@/lib/student/fee-view';
import type { FeeFields } from '@/lib/fees';

/** What office_payments() gives back (supabase/migrations/20270107000000_office_payments.sql). */
export type Payer = FeeFields & { id: string; name: string | null; phone: string | null; university: string | null; /** A month; null when the office never set it. */ fee: number | null; /** Only when it differs from the usual fee. */ own_fee: number | null };
export type Waiting = {
  id: string; student: string; name: string | null; fee: number | null; month: string; amount: number; method: 'online' | 'cash'; paid_to: string | null; paid_on: string | null; number: string | null; picture: string | null; sent_at: string;
  /** Whose payment had the very same picture. */
  same: string | null;
  /** That month is already paid, so this one can't be accepted. */
  paid: boolean;
};
export type Cash = { id: string; name: string | null; amount: number; paid_to: string; paid_on: string | null };
export type Payments = { students: Payer[]; waiting: Waiting[]; cash: Cash[]; /** Everyone who ever took cash. */ takers: string[] };

export type Row = { student: Payer; view: FeeView; /** Past the last day to pay. */ late: boolean; owes: number };

/** Everyone with where their fee stands; the longest unpaid first, then by name. */
export function payRows(data: Payments, today: string, graceDays: number): Row[] {
  return data.students
    .map((student) => {
      const sent = data.waiting.filter((item) => item.student === student.id).map((item): FeeReceipt => ({ id: item.id, fee_month: item.month, amount_pkr: item.amount, method: item.method, paid_to: item.paid_to, paid_on: item.paid_on, status: 'pending', review_note: null, created_at: item.sent_at }));
      const view = feeView(student, sent, today, graceDays);
      const unpaid = view.status === 'unpaid';
      return { student, view, late: unpaid && Boolean(view.payBy && view.payBy < today), owes: unpaid ? (view.more + 1) * (student.fee ?? 0) : 0 };
    })
    .sort((a, b) => (a.view.from ?? '').localeCompare(b.view.from ?? '') || (a.student.name ?? '').localeCompare(b.student.name ?? ''));
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Who holds how much, the most first. "hammad" and "Hammad" are one person. */
export function cashBy(list: Cash[]) {
  const people: { name: string; total: number; payments: Cash[] }[] = [];
  for (const item of list) {
    let person = people.find((other) => same(other.name, item.paid_to));
    if (!person) people.push((person = { name: item.paid_to, total: 0, payments: [] }));
    person.total += Number(item.amount);
    person.payments.push(item);
  }
  return people.sort((a, b) => b.total - a.total);
}

/** The names to pick from, each once. */
export const namesOf = (...lists: string[][]) => lists.flat().filter((name, i, all) => all.findIndex((other) => same(other, name)) === i);
