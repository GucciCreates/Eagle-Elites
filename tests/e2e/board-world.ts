import type { Page } from '@playwright/test';
import { addDays } from '@/lib/date/pakistan';
import { toSaved, type BoardInput, type SavedVan } from '@/lib/board/day';
import { buildRunDay, type DayInput } from '@/lib/runs/day-plan';
import { toRuns, type RunRow } from '@/lib/runs/timetable';
import { E2E_TODAY } from './fixtures';

/** The office's sector board with a day's students, kept in memory. Sample names, times and vans only. */
export const bid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
export const BOARD_DAY = addDays(E2E_TODAY, 1);

export const SECTOR = { e9: bid(1), h12: bid(2) };
export const ROUTE = { wahA: bid(11), wahB: bid(12), taxila: bid(13), hassan: bid(14) };
const PLACES = [{ id: bid(21), name: 'Air University', price: 9500, sector_id: SECTOR.e9 }, { id: bid(22), name: 'Skans', price: 9000, sector_id: SECTOR.e9 }, { id: bid(23), name: 'NUST', price: 8000, sector_id: SECTOR.h12 }];
const AREAS = [{ id: bid(31), name: 'Wah Cantt' }, { id: bid(32), name: 'Taxila' }, { id: bid(33), name: 'Hassan Abdal' }];
const STOPS: Record<string, string[]> = { [ROUTE.wahA]: ['Gudwal', 'Barrier 3', 'Wah Model Town'], [ROUTE.wahB]: ['Lala Rukh', 'Barrier 1'], [ROUTE.taxila]: ['Taxila Chowk', 'HMC Road'], [ROUTE.hassan]: ['Hassan Abdal Chowk'] };
const stopId = (route: string, index: number) => bid(100 + Object.keys(STOPS).indexOf(route) * 10 + index);
const FIRST = ['Ayesha', 'Bilal', 'Hira', 'Usman', 'Sana', 'Hamza', 'Zainab', 'Omar', 'Maryam', 'Ali'];
const LAST = ['Khan', 'Malik', 'Raza', 'Shah', 'Butt'];

export function boardWorld() {
  const homeRoutes = [
    { id: ROUTE.wahA, name: 'Wah Route A', area_id: AREAS[0].id, near: [ROUTE.wahB] as string[], active: true, sort_order: 0 },
    { id: ROUTE.wahB, name: 'Wah Route B', area_id: AREAS[0].id, near: [ROUTE.wahA] as string[], active: true, sort_order: 1 },
    { id: ROUTE.taxila, name: 'Taxila', area_id: AREAS[1].id, near: [ROUTE.hassan] as string[], active: true, sort_order: 2 },
    { id: ROUTE.hassan, name: 'Hassan Abdal', area_id: AREAS[2].id, near: [ROUTE.taxila] as string[], active: true, sort_order: 3 },
  ];
  const shifts = [
    { id: bid(41), sector_id: SECTOR.e9, leg: 'morning' as const, name: '1st shift', at_time: '08:00:00' },
    { id: bid(42), sector_id: SECTOR.h12, leg: 'morning' as const, name: '1st shift', at_time: '09:00:00' },
    { id: bid(43), sector_id: SECTOR.e9, leg: 'evening' as const, name: '1st departure', at_time: '12:20:00' },
    { id: bid(44), sector_id: SECTOR.e9, leg: 'evening' as const, name: '2nd departure', at_time: '14:30:00' },
    { id: bid(45), sector_id: SECTOR.h12, leg: 'evening' as const, name: '1st departure', at_time: '14:00:00' },
  ];
  const links = homeRoutes.flatMap((route) => [{ home_route_id: route.id, sector_id: SECTOR.e9, minutes: 60 }, { home_route_id: route.id, sector_id: SECTOR.h12, minutes: 50 }]);
  const clock = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}:00`;
  const runs: RunRow[] = shifts.flatMap((shift, s) => homeRoutes.map((route, r): RunRow => {
    const gate = Number(shift.at_time.slice(0, 2)) * 60 + Number(shift.at_time.slice(3, 5));
    const sector = shift.sector_id === SECTOR.e9 ? 'E-9 / E-8 / F-8' : 'H-12';
    const stops = STOPS[route.id].map((name, index) => ({ kind: 'stop' as const, stop_time: shift.leg === 'morning' ? clock(gate - 60 + index * 10) : null, pickup_point_id: stopId(route.id, index), route_id: null, pickup_points: { name }, routes: null }));
    const gates = PLACES.filter((place) => place.sector_id === shift.sector_id).map((place) => ({ kind: 'campus' as const, stop_time: shift.at_time, pickup_point_id: null, route_id: place.id, pickup_points: null, routes: { name: place.name } }));
    return {
      id: bid(200 + s * 10 + r), name: `${shift.name} · ${shift.leg === 'morning' ? `${route.name} → ${sector}` : `${sector} → ${route.name}`}`, leg: shift.leg, weekdays: null, active: true,
      home_route_id: route.id, sector_id: shift.sector_id, shift_id: shift.id, from_shift: true, kept_off: false,
      run_stops: (shift.leg === 'morning' ? [...stops, ...gates] : [...gates, ...[...stops].reverse()]).map((stop, index) => ({ ...stop, position: index + 1 })),
    };
  }));
  const runOf = (shift: number, route: string) => runs[shift * 4 + Object.keys(STOPS).indexOf(route)];

  const students: DayInput['students'] = [];
  const picks: DayInput['picks'] = [];
  /** Books `count` students on a shift and, if any, a departure. */
  const book = (route: string, place: string, count: number, into: number, home: number) => {
    for (let i = 0; i < count; i += 1) {
      const n = students.length;
      const point = stopId(route, i % STOPS[route].length);
      const student = { id: bid(500 + n), full_name: `${FIRST[n % 10]} ${LAST[Math.floor(n / 10) % 5]}`, route_id: place, pickup_point_id: point };
      const goes = runOf(into, route), back = runOf(home, route);
      students.push(student);
      picks.push({ student_id: student.id, pickup_point_id: point, morning_departure: goes.run_stops!.find((stop) => stop.pickup_point_id === point)!.stop_time, evening_departure: shifts[home].at_time, morning_run_id: goes.id, evening_run_id: back.id });
    }
  };
  book(ROUTE.wahA, PLACES[0].id, 14, 0, 2);
  book(ROUTE.wahA, PLACES[1].id, 8, 0, 3);
  book(ROUTE.wahB, PLACES[0].id, 12, 0, 2);
  book(ROUTE.taxila, PLACES[0].id, 11, 0, 2);
  book(ROUTE.hassan, PLACES[1].id, 3, 0, 3);
  book(ROUTE.hassan, PLACES[2].id, 6, 1, 4);

  const coaster = (n: number, number: string, seats: number, home: string | null) => ({ id: bid(60 + n), coaster_number: number, seat_capacity: seats, maintenance_status: 'active', home_route_id: home, sector_id: null });
  const coasters = [coaster(1, 'EE-11', 17, ROUTE.wahA), coaster(2, 'EE-12', 17, ROUTE.wahB), coaster(3, 'EE-13', 18, ROUTE.taxila), coaster(4, 'EE-29', 29, null)];
  const drivers = ['Imran Ali', 'Saleem Khan', 'Tariq Mehmood', 'Nadeem Akhtar'].map((full_name, i) => ({ id: bid(71 + i), full_name, usual_vehicle_id: coasters[i].id }));
  const state = { plans: [] as BoardInput['plans'], trips: [] as DayInput['trips'], loads: [] as BoardInput['loads'], rides: [] as DayInput['rides'], log: [] as Record<string, unknown>[], ready: true };

  const day = (date: string) =>
    buildRunDay({
      date, holiday: null, runs: toRuns(runs), students, picks: date === BOARD_DAY ? picks : [], offIds: [], trips: state.trips, rides: state.rides, daily: [], coasters, drivers, awayDriverIds: [], extras: [],
      stops: Object.entries(STOPS).flatMap(([route, names]) => names.map((name, index) => ({ id: stopId(route, index), name }))), campuses: PLACES,
      board: { sectors: [{ id: SECTOR.e9, name: 'E-9 / E-8 / F-8' }, { id: SECTOR.h12, name: 'H-12' }], areas: AREAS, homeRoutes, links, shifts, plans: state.plans, loads: state.loads, small: 5 },
    });
  const keep = (shift: string, vans: SavedVan[], when: { plan_date: string | null; weekday: number | null }) => {
    state.plans = [...state.plans.filter((plan) => plan.shift_id !== shift || (when.plan_date ? plan.plan_date !== when.plan_date : plan.weekday !== when.weekday)), { shift_id: shift, vans, saved_by: 'u1', ...when }];
  };
  const publish = (date: string) => {
    let n = 0;
    for (const shift of day(date).board!.shifts) {
      for (const van of toSaved(shift.vans)) {
        const run = runs.find((item) => item.id === van.run_id)!;
        const id = bid(800 + (n += 1));
        state.trips.push({ id, run_id: run.id, leg: run.leg, name: run.name, starts_at: null, coaster_id: van.coaster_id, driver_id: van.driver_id, started_at: null, finished_at: null });
        state.loads.push(...van.loads.flatMap((load) => (load.points ?? [null]).map((point) => ({ trip_id: id, run_id: load.run_id, pickup_point_id: point }))));
      }
    }
  };

  const setup: Record<string, unknown[]> = {
    sectors: [{ id: SECTOR.e9, name: 'E-9 / E-8 / F-8', sort_order: 0, active: true }, { id: SECTOR.h12, name: 'H-12', sort_order: 1, active: true }],
    routes: PLACES, home_routes: homeRoutes, home_route_sectors: links, pickup_zones: AREAS, shift_times: [], coasters,
    shifts: shifts.map((shift) => ({ ...shift, extra_minutes: 0, weekdays: null, active: true })),
    pickup_points: Object.entries(STOPS).flatMap(([route, names]) => names.map((name, index) => ({ id: stopId(route, index), name, home_route_id: route, route_position: index + 1, minutes_from_first: index * 10, active: true }))),
    runs: runs.map((run) => ({ ...run, run_stops: run.run_stops })),
  };

  const serve = (page: Page) =>
    page.route(/\/rest\/v1\/|\/api\/admin\/runs/, async (route) => {
      const request = route.request();
      const path = new URL(request.url()).pathname.replace('/rest/v1/', '');
      const body = request.method() === 'GET' || request.method() === 'HEAD' ? null : request.postDataJSON();
      if (path === '/api/admin/runs') {
        const weekday = new Date(`${body.date}T00:00:00Z`).getUTCDay() || 7;
        if (body.action) state.log.push(body);
        if (body.action === 'approve') {
          keep(body.shift, body.vans, { plan_date: body.date, weekday: null });
          if (body.every) keep(body.shift, body.vans, { plan_date: null, weekday });
        }
        if (body.action === 'publish-board') publish(body.date);
        return route.fulfill({ json: { ok: true, day: day(body.date), ...(body.action === 'publish-board' ? { published: { trips: state.trips.length, riders: students.length, waiting: 6, skipped: 0 } } : {}) } });
      }
      if (path.startsWith('rpc/save_') || path === 'rpc/add_place') {
        state.log.push({ path, ...body });
        return route.fulfill({ json: bid(999) });
      }
      if (setup[path] && request.method() === 'GET') {
        if (!state.ready && !['routes', 'pickup_zones', 'coasters', 'pickup_points', 'runs'].includes(path)) return route.fulfill({ status: 404, json: { code: 'PGRST205', message: `Could not find the table 'public.${path}' in the schema cache` } });
        return route.fulfill({ json: setup[path] });
      }
      return route.fallback();
    });
  return { state, serve, day, shifts, runOf };
}
