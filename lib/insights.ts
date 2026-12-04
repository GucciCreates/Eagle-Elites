import { countedPoints, type Strike, type StrikeKind } from '@/lib/punctuality';

/* ------------------------------------------------------------------ */
/* Exit question                                                       */
/* ------------------------------------------------------------------ */

export const EXIT_REASONS = [
  { key: 'graduating', label: 'Graduating or semester over' },
  { key: 'moving', label: 'Moving house or campus' },
  { key: 'price', label: 'Too expensive' },
  { key: 'timing', label: 'Times don’t suit me' },
  { key: 'late', label: 'Van was often late' },
  { key: 'own_transport', label: 'Got my own transport' },
  { key: 'other', label: 'Something else' },
] as const;
export type ExitReason = (typeof EXIT_REASONS)[number]['key'];

const EXIT_PREFIX = 'Leaving Eagle Elites.';

/** The office message a student sends when they plan to leave. */
export function exitMessage(reason: ExitReason, note: string, lastDay: string | null) {
  const label = EXIT_REASONS.find((item) => item.key === reason)?.label ?? 'Something else';
  return [EXIT_PREFIX, `Reason: ${label}.`, lastDay ? `Last day: ${lastDay}.` : '', note.trim() ? `Note: ${note.trim()}` : '']
    .filter(Boolean)
    .join(' ');
}

/** Reads the reason back out of an office message; null when it isn't an exit message. */
export function exitReasonOf(message: string): ExitReason | null {
  if (!message.startsWith(EXIT_PREFIX)) return null;
  const label = /Reason: (.+?)\./.exec(message)?.[1];
  return EXIT_REASONS.find((item) => item.label === label)?.key ?? 'other';
}

/* ------------------------------------------------------------------ */
/* Student monthly report card                                         */
/* ------------------------------------------------------------------ */

export type ReportCard = {
  rides: number;
  missed: number;
  skipped: number;
  strikes: number;
  lateStrikes: number;
  underLimit: boolean;
};

const LATE_KINDS: StrikeKind[] = ['no_show', 'kept_waiting'];

export function reportCard({
  month,
  trips,
  skips,
  strikes,
  limit,
}: {
  month: string;
  trips: { assignment_date: string; attendance_status: 'present' | 'absent' | null }[];
  skips: string[];
  strikes: Pick<Strike, 'strike_date' | 'points' | 'status' | 'kind'>[];
  limit: number;
}): ReportCard {
  const prefix = month.slice(0, 7);
  const inMonth = trips.filter((trip) => trip.assignment_date.startsWith(prefix));
  const own = strikes.filter((strike) => strike.strike_date.startsWith(prefix));
  const points = own.reduce((sum, strike) => sum + countedPoints(strike), 0);
  return {
    rides: inMonth.filter((trip) => trip.attendance_status === 'present').length,
    missed: inMonth.filter((trip) => trip.attendance_status === 'absent').length,
    skipped: skips.filter((date) => date.startsWith(prefix)).length,
    strikes: points,
    lateStrikes: own.filter((strike) => LATE_KINDS.includes(strike.kind) && countedPoints(strike) > 0).length,
    underLimit: points < limit,
  };
}

/* ------------------------------------------------------------------ */
/* Driver score                                                        */
/* ------------------------------------------------------------------ */

/**
 * 0–100: 70% student rating (1★ = 0, 5★ = 100) and 30% how often the
 * driver tapped "I'm here" at stops. Problems on the road aren't counted,
 * because traffic and breakdowns usually aren't the driver's fault.
 * Needs at least 3 ratings or 5 driving days, otherwise null.
 */
export function driverScore({ avg, ratings, herePct, tripDays }: { avg: number | null; ratings: number; herePct: number | null; tripDays: number }) {
  const rating = avg !== null && ratings >= 3 ? ((avg - 1) / 4) * 100 : null;
  const here = herePct !== null && tripDays >= 5 ? herePct : null;
  if (rating === null && here === null) return null;
  if (rating === null) return Math.round(here!);
  if (here === null) return Math.round(rating);
  return Math.round(rating * 0.7 + here * 0.3);
}

export const scoreTone = (score: number | null) => (score === null ? 'muted' : score >= 80 ? 'good' : score >= 60 ? 'info' : score >= 45 ? 'warn' : 'bad') as 'muted' | 'good' | 'info' | 'warn' | 'bad';

/* ------------------------------------------------------------------ */
/* Profit per route                                                    */
/* ------------------------------------------------------------------ */

export type RouteProfit = { routeId: string | null; name: string; students: number; revenue: number; costs: number; margin: number };

/**
 * Fees recorded for the month by the student's route, minus that month's
 * van costs for vans whose usual route it is. Costs for vans with no usual
 * route, and fees from students with no route, are listed on their own.
 * Driver pay isn't in the app, so it isn't included.
 */
export function routeProfit({
  routes,
  payments,
  studentRoute,
  expenses,
  vanRoute,
}: {
  routes: { id: string; name: string }[];
  payments: { student_id: string; amount: number }[];
  studentRoute: Map<string, string | null>;
  expenses: { coaster_id: string | null; amount_pkr: number }[];
  vanRoute: Map<string, string | null>;
}): RouteProfit[] {
  const rows = new Map<string | null, RouteProfit>();
  const row = (routeId: string | null) => {
    let entry = rows.get(routeId);
    if (!entry) {
      entry = { routeId, name: routes.find((route) => route.id === routeId)?.name ?? 'No route', students: 0, revenue: 0, costs: 0, margin: 0 };
      rows.set(routeId, entry);
    }
    return entry;
  };
  for (const route of routes) row(route.id);
  for (const payment of payments) {
    const entry = row(studentRoute.get(payment.student_id) ?? null);
    entry.students += 1;
    entry.revenue += Number(payment.amount) || 0;
  }
  for (const expense of expenses) {
    const entry = row(expense.coaster_id ? (vanRoute.get(expense.coaster_id) ?? null) : null);
    entry.costs += Number(expense.amount_pkr) || 0;
  }
  return [...rows.values()]
    .map((entry) => ({ ...entry, margin: entry.revenue - entry.costs }))
    .filter((entry) => entry.routeId !== null || entry.revenue > 0 || entry.costs > 0)
    .sort((a, b) => (a.routeId === null ? 1 : b.routeId === null ? -1 : b.margin - a.margin));
}

/* ------------------------------------------------------------------ */
/* Demand                                                              */
/* ------------------------------------------------------------------ */

export type DemandRow = { key: string; riders: number; waiting: number };

/** Students by area (or campus): riding now vs. still waiting to be accepted. */
export function demandBy(people: { status?: string | null; area: string | null }[]): DemandRow[] {
  const rows = new Map<string, DemandRow>();
  for (const person of people) {
    const key = (person.area ?? '').trim() || 'Not given';
    const entry = rows.get(key.toLowerCase()) ?? { key, riders: 0, waiting: 0 };
    if (person.status === 'active') entry.riders += 1;
    else if (person.status === 'pending' || person.status === 'payment_pending') entry.waiting += 1;
    else continue;
    rows.set(key.toLowerCase(), entry);
  }
  return [...rows.values()].sort((a, b) => b.riders + b.waiting - (a.riders + a.waiting) || a.key.localeCompare(b.key));
}
