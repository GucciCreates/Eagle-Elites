import { monthCosts, type OfficeCost, type VanCost } from '@/lib/admin/month-costs';
import { monthlyFee } from '@/lib/onboarding/pricing';

/**
 * Accounting's sums. Money in comes from fee_payments (one row per student
 * per month). It counts in the month the money arrived, so a past month keeps
 * what was really collected instead of today's paid/unpaid flags. Money out is
 * the office's expenses plus the drivers' van log, counted once (monthCosts).
 */
export type Payment = { student_id: string; amount: number | string; fee_month: string; /** The day the money arrived. */ paid_on: string };
export type Rider = { id: string; route_id: string | null; wants_ac?: boolean | null };
export type RouteRow = { id: string; name: string; price: number };
export type VanRow = VanCost & { id: string; expense_date: string; note?: string | null };
export type Office = OfficeCost & { route_id: string | null };

/** "December 2026" for 2026-12-01, the way Accounting stores an expense's month. */
export const monthName = (iso: string) => new Date(`${iso.slice(0, 7)}-01T00:00:00Z`).toLocaleString('en-PK', { month: 'long', year: 'numeric', timeZone: 'UTC' });

/** The last `count` months, newest first, as "YYYY-MM-01", from a Pakistan date. */
export function lastMonths(today: string, count = 6): string[] {
  const [year, month] = today.split('-').map(Number);
  return Array.from({ length: count }, (_, i) => new Date(Date.UTC(year, month - 1 - i, 1)).toISOString().slice(0, 10));
}

/** The first day after the month. */
export const nextMonth = (iso: string) => {
  const [year, month] = iso.split('-').map(Number);
  return new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 10);
};

/** `received` is the money that arrived in the period; `due` the payments for fees that came due in it. */
export function routeRevenue(route: RouteRow, riders: Rider[], received: Payment[], due: Payment[] = received) {
  const onRoute = riders.filter((rider) => rider.route_id === route.id);
  const ids = new Set(onRoute.map((rider) => rider.id));
  const paid = new Set(due.filter((payment) => ids.has(payment.student_id)).map((payment) => payment.student_id)).size;
  return {
    expected: onRoute.reduce((sum, rider) => sum + monthlyFee(Number(route.price) || 0, Boolean(rider.wants_ac)), 0),
    collected: received.filter((payment) => ids.has(payment.student_id)).reduce((sum, payment) => sum + Number(payment.amount), 0),
    students: onRoute.length,
    paid,
    unpaid: onRoute.length - paid,
  };
}

/** Costs of a period, and each route's part: its own expenses plus an equal share of the rest. */
export function periodCosts(van: VanRow[], office: Office[], routeIds: string[]) {
  const costs = monthCosts(van, office);
  const own = new Map(routeIds.map((id) => [id, office.filter((row) => row.route_id === id).reduce((sum, row) => sum + Number(row.amount), 0)]));
  const ownTotal = [...own.values()].reduce((sum, value) => sum + value, 0);
  const shared = Math.max(0, costs.total - ownTotal);
  const share = routeIds.length ? Math.round(shared / routeIds.length) : 0;
  return { ...costs, forRoute: (id: string) => (own.get(id) ?? 0) + share };
}

export const collectedIn = (payments: Payment[], month: string) => payments.filter((payment) => payment.paid_on.slice(0, 7) === month.slice(0, 7)).reduce((sum, payment) => sum + Number(payment.amount), 0);
