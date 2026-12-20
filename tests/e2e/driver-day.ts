import type { Page } from '@playwright/test';
import { E2E_NOW, E2E_TODAY } from './fixtures';

/** A stand-in for the runs database functions: one driver's day, kept in memory. */
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
export const PLACE = { g10: id(1), g11: id(2), f10: id(3), f11: id(4), nust: id(11), fast: id(12) };
const NAMES: Record<string, string> = { [PLACE.g10]: 'G-10 Markaz', [PLACE.g11]: 'G-11 Markaz, Metro Pillar 42', [PLACE.f10]: 'F-10 Markaz', [PLACE.f11]: 'F-11 Chowk', [PLACE.nust]: 'NUST H-12', [PLACE.fast]: 'FAST-NUCES' };

type Rider = { id: string; student_id: string; name: string; gender: 'female' | 'male'; phone: string; route_id: string; pickup_point_id: string; stop_name: string; stop_time: string | null; status: string; confirmed: boolean; walk_on: boolean; van_arrived_at: string | null; boarded_at: string | null; dropped_at: string | null; marked_at: string | null };

const at = (minutesAgo: number) => new Date(Date.parse(E2E_NOW) - minutesAgo * 60_000).toISOString();
let people = 100;
const WOMEN = ['Maha Noor', 'Ayesha Khan', 'Zainab Raza', 'Nida Farooq', 'Sara Malik'];
const rider = (name: string, stop: string, campus: string, time: string | null, confirmed = true, status = 'booked'): Rider => {
  people += 1;
  return { id: id(people), student_id: id(people + 500), name, gender: WOMEN.includes(name) ? 'female' : 'male', phone: `03001234${people}`, route_id: campus, pickup_point_id: stop, stop_name: NAMES[stop], stop_time: time, status, confirmed, walk_on: false, van_arrived_at: null, boarded_at: null, dropped_at: null, marked_at: null };
};
/** The office's pins, near where these sectors are. */
const PIN: Record<string, [number, number]> = { [PLACE.g10]: [33.6785, 73.0155], [PLACE.g11]: [33.6689, 72.998], [PLACE.f10]: [33.6932, 73.0043], [PLACE.f11]: [33.6835, 72.9865] };
const stop = (n: number, key: string, time: string | null) => ({ id: id(900 + n), kind: 'stop', position: n, time, pickup_point_id: key, route_id: null, name: NAMES[key], latitude: PIN[key][0], longitude: PIN[key][1] });
const campus = (n: number, key: string, time: string | null = null) => ({ id: id(950 + n), kind: 'campus', position: n, time, pickup_point_id: null, route_id: key, name: NAMES[key], latitude: null, longitude: null });
const trip = (n: number, name: string, leg: 'morning' | 'evening', starts_at: string, stops: unknown[], riders: Rider[]) => ({
  id: id(50 + n), run_id: id(60 + n), name, leg, starts_at, started_at: null as string | null, finished_at: null as string | null, coaster_id: id(70), coaster_number: 'EE-12', seats: 28, headcount: null as number | null, stops, riders,
});

export function driverDay() {
  const { g10, g11, f10, f11, nust, fast } = PLACE;
  const m1 = trip(1, 'Morning 1', 'morning', '07:00:00', [stop(1, g10, '07:00:00'), campus(2, nust)], [rider('Saad Mir', g10, nust, '07:00:00', true, 'boarded'), rider('Maha Noor', g10, nust, '07:00:00', true, 'boarded'), rider('Ali Haider', g10, nust, '07:00:00', false, 'missed')]);
  m1.started_at = at(250);
  m1.finished_at = at(192);
  const m2 = trip(2, 'Morning 2', 'morning', '11:00:00', [stop(1, g10, '10:55:00'), stop(2, g11, '11:00:00'), stop(3, f10, '11:08:00'), stop(4, f11, '11:16:00'), campus(5, nust), campus(6, fast)], [
    rider('Bilal Shah', g10, nust, '10:55:00'),
    rider('Ayesha Khan', g11, nust, '11:00:00'),
    rider('Hamza Tariq', g11, fast, '11:00:00'),
    rider('Zainab Raza', g11, nust, '11:00:00', false),
    rider('Usman Ali', g11, nust, '11:00:00', false, 'skipped'),
    rider('Nida Farooq', f10, nust, '11:08:00', false, 'skipped'),
    rider('Sara Malik', f11, fast, '11:16:00'),
    rider('Omar Farooq', f11, nust, '11:16:00'),
  ]);
  const r1 = trip(3, 'Return 1', 'evening', '15:30:00', [campus(1, nust, '15:30:00'), stop(2, f11, null), stop(3, f10, null), stop(4, g11, null)], [rider('Sara Malik', f11, nust, '15:30:00'), rider('Bilal Ahmed', f11, nust, '15:30:00'), rider('Omar Farooq', g11, nust, '15:30:00', false)]);
  return [m1, m2, r1];
}

/** Serves `trips` as the driver's day and applies what the app sends. */
export async function serveDriverDay(page: Page, trips = driverDay()) {
  const log: { path: string; body: Record<string, unknown>; ids?: string[] }[] = [];
  const events: Record<string, unknown>[] = [];
  let check: Record<string, unknown> | null = null;
  const state = { trips, log, events, offline: false, clear: () => check && (check.cleared_at = at(0)) };
  const riders = () => trips.flatMap((item) => item.riders);

  await page.route(/\/rest\/v1\/|\/api\/driver\//, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace('/rest/v1/', '');
    if (state.offline) return route.abort('internetdisconnected');
    const body = request.method() === 'GET' ? {} : ((request.postDataJSON() ?? {}) as Record<string, unknown>);
    if (request.method() !== 'GET') log.push({ path, body });

    if (path === 'rpc/driver_day') return route.fulfill({ json: body.p_date === E2E_TODAY ? trips : trips.slice(1).map((item) => ({ ...item, started_at: null })) });
    if (path === 'trip_events' && request.method() === 'GET') return route.fulfill({ json: events });
    if (path === 'vehicle_checks') {
      if (request.method() === 'GET') return route.fulfill({ json: check });
      check = { cleared_at: null, ...check, ...body };
      return route.fulfill({ status: 201, body: '' });
    }
    if (path === 'run_riders' && request.method() === 'PATCH') {
      const ids = (url.searchParams.get('id') ?? '').replace(/^in\.\(|\)$/g, '').replaceAll('"', '').split(',');
      const hit = riders().filter((item) => ids.includes(item.id) && !(url.searchParams.has('van_arrived_at') && item.van_arrived_at));
      hit.forEach((item) => Object.assign(item, body));
      return route.fulfill({ json: hit.map((item) => ({ id: item.id })) });
    }
    if (path === 'rpc/find_their_van') {
      const found = [
        { student_id: id(800), full_name: 'Daniyal Afridi', gender: 'male', campus: 'NUST H-12', stop_name: 'G-13', state: 'other', coaster_number: 'EE-07', van_time: '11:10:00' },
        { student_id: id(801), full_name: 'Danish Rauf', gender: 'male', campus: 'NUST H-12', stop_name: 'G-10 Markaz', state: 'off', coaster_number: 'EE-12', van_time: '10:55:00' },
        { student_id: id(802), full_name: 'Dania Noor', gender: 'female', campus: 'NUST H-12', stop_name: 'G-10 Markaz', state: 'none', coaster_number: null, van_time: null },
      ];
      return route.fulfill({ json: found.filter((item) => item.full_name.toLowerCase().includes(String(body.p_query).toLowerCase())) });
    }
    if (path === 'rpc/add_walk_on') {
      const extra = { ...rider('Danish Rauf', PLACE.g10, PLACE.nust, null, false, 'boarded'), walk_on: true };
      trips.find((item) => item.id === body.p_trip)!.riders.push(extra);
      return route.fulfill({ json: extra.id });
    }
    if (path === 'rpc/save_headcount') {
      trips.find((item) => item.id === body.p_trip)!.headcount = Number(body.p_count);
      return route.fulfill({ status: 204, body: '' });
    }
    if (path === 'rpc/remove_walk_on') {
      for (const item of trips) item.riders = item.riders.filter((person) => person.id !== body.p_rider);
      return route.fulfill({ status: 204, body: '' });
    }
    if (path === '/api/driver/notify-student') return route.fulfill({ json: { ok: true, sent: 0, pushed: 1, told: (body.studentIds as string[]).length } });
    if (path === '/api/driver/trip-status') {
      const run = trips.find((item) => item.id === body.tripId);
      if (run && body.kind === 'on_the_way') run.started_at = body.at as string;
      if (run && body.kind === 'arrived') run.finished_at = body.at as string;
      events.push({ leg: body.leg, kind: body.kind, created_at: body.at, trip_id: body.tripId, route_id: body.routeId ?? null });
      return route.fulfill({ json: { ok: true, notified: 0, pushed: 0 } });
    }
    return route.fallback();
  });
  return state;
}
