/**
 * The four numbers on Admin › Today › Insights: sign-ups, where sign-ups stop,
 * no-shows and late fees. Pure functions over rows the page reads from
 * Supabase, so the rules live in one tested place.
 */
import { addDays, getPakistanDate, getPakistanDateForWeekday } from '@/lib/date/pakistan';
import { feeDayIn, type FeeFields } from '@/lib/fees';

/* ------------------------------------------------------------------ */
/* Months                                                              */
/* ------------------------------------------------------------------ */

/** "2026-12" → "2027-01" (or back with a negative step). */
export function shiftMonth(month: string, step: number) {
  const [year, mon] = month.split('-').map(Number);
  const date = new Date(Date.UTC(year, mon - 1 + step, 1));
  return date.toISOString().slice(0, 7);
}

/** Pakistan calendar date of a timestamp, or null. */
export function pkDay(timestamp: string | null | undefined) {
  if (!timestamp) return null;
  const date = new Date(timestamp);
  return Number.isNaN(date.getTime()) ? null : getPakistanDate(date);
}

const inMonth = (day: string | null, month: string) => Boolean(day && day.slice(0, 7) === month);

/* ------------------------------------------------------------------ */
/* Sign-ups and where they stop                                        */
/* ------------------------------------------------------------------ */

export type SignupPerson = { status: string | null; applied_at?: string | null; created_at?: string | null };

/** How far an account got: 0 started, 1 sent their details, 2 applied, 3 approved. */
export function signupStage(person: SignupPerson) {
  switch (person.status) {
    case 'incomplete':
      return person.applied_at ? 2 : 0;
    case 'payment_pending':
      return person.applied_at ? 2 : 1;
    case 'pending':
    case 'rejected':
      return 2;
    default:
      // active, and anything later (paused, left): they were approved once.
      return 3;
  }
}

export const FUNNEL_STEPS = [
  { key: 'started', label: 'Started sign-up', stuck: 'Stopped at the form' },
  { key: 'photos', label: 'Sent details', stuck: 'CNIC photos missing' },
  { key: 'applied', label: 'Sent application', stuck: 'Waiting for the office' },
  { key: 'approved', label: 'Approved', stuck: '' },
] as const;

export type FunnelRow = { key: string; label: string; reached: number; stuck: number; stuckLabel: string; ofPrevious: number | null };

/**
 * Each step: how many accounts got at least that far, how many stopped there,
 * and the share of the step before that made it. Rejected applications count
 * as applied, not as waiting.
 */
export function signupFunnel(people: SignupPerson[]): { rows: FunnelRow[]; rejected: number } {
  const stages = people.map(signupStage);
  const rejected = people.filter((person) => person.status === 'rejected').length;
  const rows = FUNNEL_STEPS.map((step, index) => {
    const reached = stages.filter((stage) => stage >= index).length;
    const at = stages.filter((stage) => stage === index).length;
    return {
      key: step.key,
      label: step.label,
      reached,
      stuck: index === 2 ? at - rejected : at,
      stuckLabel: step.stuck,
      ofPrevious: null as number | null,
    };
  });
  rows.forEach((row, index) => {
    if (index > 0) row.ofPrevious = rows[index - 1].reached ? row.reached / rows[index - 1].reached : null;
  });
  return { rows, rejected };
}

/** New accounts (when the table records it) and applications sent in a month. */
export function signupsIn(people: SignupPerson[], month: string) {
  const knowsStart = people.some((person) => person.created_at !== undefined);
  return {
    started: knowsStart ? people.filter((person) => inMonth(pkDay(person.created_at), month)).length : null,
    applied: people.filter((person) => inMonth(pkDay(person.applied_at), month)).length,
  };
}

/* ------------------------------------------------------------------ */
/* No-shows                                                            */
/* ------------------------------------------------------------------ */

export type PlannedDay = { week_start: string; day_of_week: string; morning_departure: string | null; evening_departure: string | null };

/** Days riders planned to ride in a month, up to and including `upTo`. */
export function plannedRides(rows: PlannedDay[], month: string, upTo: string) {
  return rows.filter((row) => {
    if (!row.morning_departure && !row.evening_departure) return false;
    const date = getPakistanDateForWeekday(row.week_start, row.day_of_week);
    return inMonth(date, month) && date <= upTo;
  }).length;
}

export type MissRow = { student_id: string; strike_date: string; kind: string; status: string; name?: string | null };

/**
 * Not at the stop, plus cancelling after the cutoff, in a month. Ones the
 * office forgave don't count. Riders with two or more come first.
 */
export function noShows(strikes: MissRow[], month: string, rides: number) {
  const counted = strikes.filter(
    (row) => (row.kind === 'no_show' || row.kind === 'late_cancel') && row.status !== 'forgiven' && inMonth(row.strike_date, month),
  );
  const byStudent = new Map<string, { student_id: string; name: string; count: number }>();
  for (const row of counted) {
    const entry = byStudent.get(row.student_id) ?? { student_id: row.student_id, name: row.name || 'Student', count: 0 };
    entry.count += 1;
    byStudent.set(row.student_id, entry);
  }
  return {
    noShow: counted.filter((row) => row.kind === 'no_show').length,
    lateCancel: counted.filter((row) => row.kind === 'late_cancel').length,
    total: counted.length,
    rides,
    rate: rides > 0 ? counted.length / rides : null,
    repeat: [...byStudent.values()].filter((entry) => entry.count >= 2).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)),
  };
}

/* ------------------------------------------------------------------ */
/* Late fees                                                           */
/* ------------------------------------------------------------------ */

export type FeeStudent = FeeFields & { id: string; full_name: string | null };
export type FeeTiming = 'on_time' | 'late' | 'overdue' | 'not_due';

/**
 * Each active rider's fee that came due in a month, on their own date. Late is
 * after the days to pay from Settings, the same rule as Clean Month. An
 * accepted receipt counts from the day the rider sent it.
 */
export function feeTimeliness({
  students,
  payments,
  month,
  graceDays,
  today,
}: {
  students: FeeStudent[];
  payments: { student_id: string; period_start: string | null; paid_on: string | null }[];
  month: string;
  graceDays: number;
  today: string;
}) {
  const paid = new Map(payments.map((payment) => [payment.student_id, payment]));
  const rows = students.flatMap((student): { id: string; name: string; due: string; paidOn: string | null; state: FeeTiming }[] => {
    const day = student.fee_start_date ? feeDayIn(student.fee_start_date, month) : null;
    // Joined later than this month, or no fee date yet.
    if (!day || day < (student.fee_start_date as string)) return [];
    const payment = paid.get(student.id);
    const name = student.full_name || 'Student';
    if (payment) {
      const paidOn = payment.paid_on;
      const state: FeeTiming = paidOn && paidOn > addDays(payment.period_start ?? day, graceDays) ? 'late' : 'on_time';
      return [{ id: student.id, name, due: day, paidOn, state }];
    }
    // Paid ahead without a payment on record for this month.
    if (student.fee_due_date && student.fee_due_date > day) return [];
    const extra = student.fee_due_date === day ? student.fee_extended_until : null;
    const payBy = [addDays(day, graceDays), extra ?? ''].sort()[1];
    return [{ id: student.id, name, due: day, paidOn: null, state: today > payBy ? 'overdue' : 'not_due' }];
  });
  const count = (state: FeeTiming) => rows.filter((row) => row.state === state).length;
  const settled = count('on_time') + count('late') + count('overdue');
  return {
    onTime: count('on_time'),
    late: count('late'),
    overdue: count('overdue'),
    notDue: count('not_due'),
    lateShare: settled > 0 ? (count('late') + count('overdue')) / settled : null,
    rows,
  };
}

/** "12%" (or "—" when there's nothing to divide by). */
export function percent(share: number | null) {
  return share === null ? '—' : `${Math.round(share * 100)}%`;
}

/* ------------------------------------------------------------------ */
/* Before sign-up                                                      */
/* ------------------------------------------------------------------ */

export type SiteVisit = { visit_day: string; step: string; visit_id: string };

/**
 * Website visits in a month that reached the home page and the sign-up page
 * (each browser tab counted once per step), then accounts created. A visit
 * that went straight to sign-up still counts as reaching the site.
 */
export function visitFunnel(visits: SiteVisit[], month: string, accounts: number | null) {
  const of = (step: string) => new Set(visits.filter((row) => row.step === step && inMonth(row.visit_day, month)).map((row) => row.visit_id));
  const home = of('home');
  const signup = of('signup');
  const site = new Set([...home, ...signup]).size;
  return {
    site,
    signup: signup.size,
    accounts,
    toSignup: site ? signup.size / site : null,
    toAccount: accounts !== null && signup.size ? accounts / signup.size : null,
  };
}
