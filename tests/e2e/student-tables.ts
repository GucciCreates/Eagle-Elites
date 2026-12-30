import type { Page } from '@playwright/test';

// A few of the office's real stops and times (docs/arrival-stops.csv); the areas and departures are only for the test.
// It is Wednesday 9 December 2026, 11:00 AM.
const stop = (id: string, name: string, area = 'wah') => ({ id, name, subsector: null, home_route_id: area });
const HOME = stop('home', 'Qaiser Karyana');
export const QADIR = stop('qadir', 'Qadir Town');
const BASTI = stop('basti', 'Basti Chowk');
const B17 = stop('b17', 'B17 Gate 2 Opposite, GT Road', 'b17');
const time = (id: string, kind: string, ride_time: string, stops: [ReturnType<typeof stop>, string][] = []) => ({
  id, kind, ride_time: `${ride_time}:00`, active: true, ride_time_stops: stops.map(([pickup_points, stop_time]) => ({ stop_time: `${stop_time}:00`, pickup_points })),
});
export const TIMES = [
  time('a1', 'arrival', '08:30', [[HOME, '06:40']]),
  time('a2', 'arrival', '09:50', [[QADIR, '08:22'], [BASTI, '08:30'], [B17, '09:20']]),
  time('a3', 'arrival', '11:20', [[QADIR, '09:33'], [BASTI, '09:42'], [B17, '10:32']]),
  time('a4', 'arrival', '13:20', [[B17, '12:42']]),
  time('d1', 'departure', '14:30'),
  time('d2', 'departure', '17:30'),
];
type Row = { arrival_id: string | null; stop_id: string | null; departure_id: string | null };
const usual: Row = { arrival_id: 'a1', stop_id: 'home', departure_id: 'd1' };
const everyDay = () => Object.fromEntries([1, 2, 3, 4, 5].map((day) => [day, { ...usual }])) as Record<number, Row>;
export const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*' };

/** A small stand-in for the student's tables. The real rules are tested in supabase/tests/rides_test.sh. */
export async function student(page: Page, start: { week?: Record<number, Row>; times?: unknown[]; receipts?: Record<string, unknown>[]; home?: typeof HOME; me?: Record<string, unknown>; vans?: unknown[]; cancelled?: unknown[]; gates?: unknown[]; planDays?: unknown[] } = {}) {
  const me = {
    id: 'u1', full_name: 'Ayesha Khan', role: 'student', status: 'active', route_id: 'r1', pickup_point_id: (start.home ?? HOME).id, wants_ac: false,
    fee_status: 'unpaid', fee_start_date: '2026-11-08', fee_due_date: '2026-12-08', fee_extended_until: null, approved_at: '2026-11-07T06:00:00Z', ...start.me,
  };
  const week = start.week ?? everyDay();
  const days: Record<string, Row> = {};
  const receipts = start.receipts ?? [];
  const calls: { name: string; body: Record<string, unknown> }[] = [];
  const state = { problem: null as string | null };
  const row = (body: Record<string, unknown>) => ({ arrival_id: body.p_arrival ?? body.arrival ?? null, stop_id: body.p_stop ?? body.stop ?? null, departure_id: body.p_departure ?? body.departure ?? null }) as Row;
  await page.route('**/storage/v1/object/fee-receipts/**', (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ headers: cors });
    calls.push({ name: 'upload', body: { path: new URL(route.request().url()).pathname.split('fee-receipts/')[1] } });
    return route.fulfill({ json: { Key: 'x' }, headers: cors });
  });
  await page.route('**/rest/v1/**', (route) => {
    const request = route.request();
    const name = new URL(request.url()).pathname.split('/rest/v1/')[1];
    const send = (json: unknown, status = 200) => route.fulfill({ json, status, headers: cors });
    if (request.method() === 'OPTIONS') return route.fulfill({ headers: cors });
    if (name === 'rpc/my_vans') return send(start.vans ?? []);
    if (name === 'cancelled_rides') return send(start.cancelled ?? []);
    if (name === 'departure_universities') return send(start.gates ?? []);
    if (name === 'plan_days') return send(start.planDays ?? []);
    if (request.method() === 'POST') {
      const body = request.postDataJSON();
      calls.push({ name, body });
      if (state.problem) return send({ code: '23514', message: state.problem }, 400);
      if (name === 'rpc/save_ride_week') for (const day of body.p_days) week[day.day] = row(day);
      if (name === 'rpc/save_ride') {
        if (body.p_every) week[((new Date(`${body.p_date}T00:00:00Z`).getUTCDay() + 6) % 7) + 1] = row(body);
        else days[body.p_date] = row(body);
      }
      if (name === 'fee_receipts') receipts.unshift({ id: `r${receipts.length}`, status: 'pending', review_note: null, created_at: '2026-12-09T06:00:00Z', ...body });
      return send(null, name === 'fee_receipts' ? 201 : 200);
    }
    if (name === 'profiles') return send([me]);
    if (name === 'pickup_points') return send([start.home ?? HOME]);
    if (name === 'ride_times') return send(start.times ?? TIMES);
    if (name === 'weekly_rides') return send(Object.entries(week).map(([weekday, value]) => ({ weekday: Number(weekday), ...value })));
    if (name === 'day_rides') return send(Object.entries(days).map(([ride_date, value]) => ({ ride_date, ...value })));
    if (name === 'app_settings') return send([]);
    if (name === 'fee_receipts') return send(receipts);
    if (name === 'fee_payments') return send([{ fee_month: '2026-11-01', amount: 9500, paid_on: '2026-11-09' }]);
    return route.fallback();
  });
  return { calls, state, receipts, me };
}
