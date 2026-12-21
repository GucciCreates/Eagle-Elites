import { addDays, getPakistanDate } from '@/lib/date/pakistan';

/**
 * Fees on each student's own date. The database keeps fee_start_date (the first
 * riding day) and fee_due_date (the first day not paid for yet); everything the
 * apps show is worked out from them here. Start 15 January: due 15 January,
 * covers to 14 February, next due 15 February. Started on the 31st: the last day
 * of shorter months, then the 31st again. Mirrors fee_day_in() and
 * fee_status_for() in 20261221000000_cnic_and_own_fee_dates.sql.
 */
export type FeeFields = {
  fee_status?: string | null;
  fee_start_date?: string | null;
  fee_due_date?: string | null;
  fee_extended_until?: string | null;
};

/** The fee day in a month ("2027-02" or a date in it) for someone who started on `start`. */
export function feeDayIn(start: string, month: string) {
  const [year, m] = month.split('-').map(Number);
  const last = new Date(Date.UTC(year, m, 0)).getUTCDate();
  return `${month.slice(0, 7)}-${String(Math.min(Number(start.slice(8, 10)), last)).padStart(2, '0')}`;
}

/** The fee day one month after `due`. */
export function nextFeeDay(start: string, due: string) {
  return feeDayIn(start, addDays(`${due.slice(0, 7)}-28`, 7));
}

/** Days before the due date when the app and WhatsApp start reminding. */
export const REMIND_DAYS = 3;

export type FeeState = {
  /** paid: nothing due soon. soon: due within three days. due: pay now. overdue: past the days to pay. */
  state: 'paid' | 'soon' | 'due' | 'overdue';
  /** The first day not paid for; null for a student with no dates yet. */
  due: string | null;
  /** Last day covered; null before the first payment. */
  paidUntil: string | null;
  /** Last day to pay, with the days to pay and any extra time the office gave. */
  payBy: string | null;
  /** The last day the next payment covers. */
  coversTo: string | null;
  /** Months that have come due and aren't paid. */
  owed: number;
  extended: boolean;
};

export function feeState(student: FeeFields, today: string, graceDays: number): FeeState {
  const due = student.fee_due_date;
  if (!due) {
    const paid = student.fee_status === 'paid';
    return { state: paid ? 'paid' : 'due', due: null, paidUntil: null, payBy: null, coversTo: null, owed: paid ? 0 : 1, extended: false };
  }
  const start = student.fee_start_date ?? due;
  const normal = addDays(due, graceDays);
  const extended = Boolean(student.fee_extended_until && student.fee_extended_until > normal);
  const payBy = extended ? (student.fee_extended_until as string) : normal;
  let owed = 0;
  for (let day = due; day <= today && owed < 24; day = nextFeeDay(start, day)) owed += 1;
  return {
    state: due > addDays(today, REMIND_DAYS) ? 'paid' : due > today ? 'soon' : today <= payBy ? 'due' : 'overdue',
    due,
    paidUntil: due > start ? addDays(due, -1) : null,
    payBy,
    coversTo: addDays(nextFeeDay(start, due), -1),
    owed,
    extended,
  };
}

/** Money expected now: every month that has come due. */
export const feeOwed = (student: FeeFields, monthly: number, today: string, graceDays: number) => feeState(student, today, graceDays).owed * monthly;

/** "15 February", with the year only when it isn't this one. */
export function feeDate(iso: string, today?: string) {
  const year = today && iso.slice(0, 4) !== today.slice(0, 4) ? ({ year: 'numeric' } as const) : {};
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC', ...year });
}

/**
 * The WhatsApp reminder for today: three days before the due date, and the day
 * after it if nothing has come in (not while the office has given more time).
 */
export function feeReminderFor(student: FeeFields, today: string): 'due' | 'overdue' | null {
  const due = student.fee_due_date;
  if (!due) return null;
  if (due === addDays(today, REMIND_DAYS)) return 'due';
  const effectiveDue = student.fee_extended_until && student.fee_extended_until > due ? student.fee_extended_until : due;
  if (effectiveDue === addDays(today, -1)) return 'overdue';
  return null;
}

/** Own fee dates began here; students approved before it have a shared 1st-of-month fee date. */
const OWN_DATES_FROM = '2026-12-21';

/** The day a student joined: their first riding day, or the approval day for those who joined before own fee dates. */
export function joinedOn(student: { fee_start_date?: string | null; approved_at?: string | null }) {
  const start = student.fee_start_date ?? null;
  const approved = student.approved_at ? getPakistanDate(new Date(student.approved_at)) : null;
  if (!approved) return start;
  return !start || approved < OWN_DATES_FROM || approved > start ? approved : start;
}
