import type { Page } from '@playwright/test';
import { addDays, weekdayOf, weekStartOf } from '@/lib/date/pakistan';
import { buildRunDay, type DayInput } from '@/lib/runs/day-plan';
import { isoWeekday } from '@/lib/schedule-cutoffs';
import { bookingRange, type RideKind } from '@/lib/student/bookings';
import { riderTime, toRuns, type RunRow } from '@/lib/runs/timetable';
import { E2E_TODAY } from './fixtures';

/**
 * One small world shared by the office, a student and a driver: what one of
 * them saves, the others see. It follows the rules of the runs migration;
 * the real rules are tested against Postgres in supabase/tests.
 */
export const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
export const AIR = uid(1);
export const NUST = uid(2);
export const DAY = addDays(E2E_TODAY, 1);
const campuses = [{ id: AIR, name: 'Air University E-9', price: 9500 }, { id: NUST, name: 'NUST H-12', price: 8000 }];
/** The signed-in user is every role in turn; as a student, they are Sana. */
const ME = 'u1';

type Pick = { id: string; student_id: string; week_start: string; day_of_week: string; pickup_point_id: string | null; morning_departure: string | null; evening_departure: string | null; morning_run_id: string | null; evening_run_id: string | null };
/** One weekday as book_rides takes it. */
type BookedDay = { pickup_point_id: string | null; morning_run_id: string | null; evening_run_id: string | null; morning: string | null; evening: string | null };
type Trip = DayInput['trips'][number];
type Ride = DayInput['rides'][number] & { id: string; seat_confirmed: boolean; route_id: string; pickup_point_id: string | null; van_arrived_at: string | null; boarded_at: string | null; dropped_at: string | null; marked_at: string | null };

export function runWorld() {
  let next = 1000;
  const id = () => uid((next += 1));
  const points = [
    { id: uid(11), name: 'G-11 Markaz', route_id: AIR }, { id: uid(12), name: 'F-10 Markaz', route_id: AIR }, { id: uid(13), name: 'G-11 Markaz', route_id: NUST },
  ];
  const students = [
    { id: ME, full_name: 'Sana Iqbal', route_id: AIR, pickup_point_id: uid(11), phone: '03001230001' },
    { id: uid(21), full_name: 'Bilal Ahmed', route_id: NUST, pickup_point_id: uid(13), phone: '03001230002' },
    { id: uid(22), full_name: 'Hira Malik', route_id: AIR, pickup_point_id: uid(12), phone: '03001230003' },
  ];
  const coasters = [{ id: uid(31), coaster_number: 'EE-07', seat_capacity: 14, maintenance_status: 'active' }, { id: uid(32), coaster_number: 'EE-12', seat_capacity: 26, maintenance_status: 'active' }, { id: uid(33), coaster_number: 'EE-21', seat_capacity: 14, maintenance_status: 'maintenance' }];
  const drivers = [{ id: ME, full_name: 'Imran Ali', usual_vehicle_id: uid(31), phone: '03001112223' }, { id: uid(42), full_name: 'Saleem Khan', usual_vehicle_id: uid(32), phone: '03001112224' }];
  const state = {
    runs: [] as RunRow[], points, students, coasters, drivers, campuses,
    // Bilal booked the day before runs existed.
    picks: [{ id: id(), student_id: uid(21), week_start: weekStartOf(DAY), day_of_week: weekdayOf(DAY), pickup_point_id: uid(13), morning_departure: '07:15:00', evening_departure: '15:30:00', morning_run_id: null, evening_run_id: null }] as Pick[],
    trips: [] as Trip[], rides: [] as Ride[],
    events: [] as Record<string, unknown>[],
    log: [] as { path: string; method: string; body: unknown }[],
  };
  const runs = () => toRuns(state.runs);

  /** As the database does: the run sets the time, or refuses. */
  const fill = (row: Pick) => {
    const student = students.find((item) => item.id === row.student_id)!;
    for (const leg of ['morning', 'evening'] as const) {
      const runId = row[`${leg}_run_id`];
      if (!runId) continue;
      const run = runs().find((item) => item.id === runId)!;
      const time = riderTime(run, row.pickup_point_id ?? student.pickup_point_id, student.route_id);
      if (!time) return `${run.name} does not serve your stop.`;
      row[`${leg}_departure`] = `${time}:00`;
    }
    return row.morning_departure && row.evening_departure ? null : 'null value in column violates not-null constraint';
  };
  const savePick = (key: Partial<Pick>, patch: Partial<Pick>) => {
    const found = state.picks.find((row) => row.student_id === key.student_id && row.week_start === key.week_start && row.day_of_week === key.day_of_week);
    const row = { ...(found ?? { id: id(), student_id: '', week_start: '', day_of_week: '', pickup_point_id: null, morning_departure: null, evening_departure: null, morning_run_id: null, evening_run_id: null }), ...key, ...patch } as Pick;
    const error = fill(row);
    if (error) return { error, row: null };
    state.picks = [...state.picks.filter((item) => item.id !== row.id), row];
    return { error: null, row: { ...row, change_count: 0, last_changed_at: null, pickup_points: { name: points.find((point) => point.id === row.pickup_point_id)?.name } } };
  };

  /** book_rides, without holidays, breaks or days changed by hand. */
  const bookRides = (body: { p_kind: RideKind; p_from: string; p_preview: boolean; p_days: Record<string, BookedDay> }) => {
    const range = bookingRange(body.p_kind, body.p_from, null);
    if (!range) return { error: 'The office has not set your semester dates yet. Book a month for now.', result: null };
    const dates: string[] = [];
    for (let date = range.from; date <= range.to; date = addDays(date, 1)) if (body.p_days[isoWeekday(date)]) dates.push(date);
    for (const date of body.p_preview ? [] : dates) {
      const pick = body.p_days[isoWeekday(date)];
      const { error } = savePick(
        { student_id: ME, week_start: weekStartOf(date), day_of_week: weekdayOf(date) },
        { pickup_point_id: pick.pickup_point_id, morning_run_id: pick.morning_run_id, evening_run_id: pick.evening_run_id, ...(pick.morning ? { morning_departure: pick.morning } : {}), ...(pick.evening ? { evening_departure: pick.evening } : {}) },
      );
      if (error) return { error, result: null };
    }
    return { error: null, result: { ...range, days: dates.length, first: dates[0] ?? null, last: dates.at(-1) ?? null, off: [], changed: [], removed: [], kept: [], closed: [] } };
  };

  const day = (date: string) =>
    buildRunDay({
      date, holiday: null, runs: runs(), students,
      picks: state.picks.filter((row) => row.week_start === weekStartOf(date) && row.day_of_week === weekdayOf(date)),
      offIds: [], trips: date === DAY ? state.trips : [], rides: date === DAY ? state.rides : [], daily: [], coasters, drivers, awayDriverIds: [], extras: [],
      stops: points, campuses,
    });

  const publish = (body: { trips: { run_id: string; coaster_id: string; driver_id: string }[]; drop?: string[] }) => {
    state.trips = state.trips.filter((trip) => !body.drop?.includes(trip.id));
    for (const item of body.trips) {
      const run = runs().find((row) => row.id === item.run_id)!;
      state.trips = [...state.trips.filter((trip) => trip.run_id !== item.run_id || trip.coaster_id !== item.coaster_id), { id: id(), run_id: run.id, leg: run.leg, name: run.name, starts_at: run.stops.find((stop) => stop.time)?.time ?? null, coaster_id: item.coaster_id, driver_id: item.driver_id, started_at: null, finished_at: null }];
    }
    state.rides = state.picks.filter((row) => row.week_start === weekStartOf(DAY) && row.day_of_week === weekdayOf(DAY)).flatMap((row) =>
      (['morning', 'evening'] as const).flatMap((leg) => {
        const runId = row[`${leg}_run_id`];
        const student = students.find((item) => item.id === row.student_id)!;
        const old = state.rides.find((ride) => ride.student_id === row.student_id && ride.leg === leg);
        if (!runId) return [];
        const trip = state.trips.find((item) => item.run_id === runId) ?? null;
        return [{ id: old?.id ?? id(), student_id: student.id, leg, run_id: runId, trip_id: trip?.id ?? null, status: 'booked', walk_on: false, stop_name: points.find((point) => point.id === row.pickup_point_id)?.name ?? null, stop_time: row[`${leg}_departure`], seat_confirmed: false, route_id: student.route_id, pickup_point_id: row.pickup_point_id, van_arrived_at: null, boarded_at: null, dropped_at: null, marked_at: null }];
      }),
    );
    return { trips: state.trips.length, riders: state.rides.filter((ride) => ride.trip_id).length, waiting: state.rides.filter((ride) => !ride.trip_id).length, skipped: 0 };
  };

  const driverTrips = () =>
    state.trips.filter((trip) => trip.driver_id === ME).sort((a, b) => a.leg === b.leg ? 0 : a.leg === 'morning' ? -1 : 1).map((trip) => ({
      ...trip, coaster_number: coasters.find((van) => van.id === trip.coaster_id)?.coaster_number, seats: coasters.find((van) => van.id === trip.coaster_id)?.seat_capacity,
      stops: runs().find((run) => run.id === trip.run_id)!.stops.map((stop) => ({ id: id(), kind: stop.kind, position: stop.position, time: stop.time, pickup_point_id: stop.kind === 'stop' ? stop.placeId : null, route_id: stop.kind === 'campus' ? stop.placeId : null, name: stop.name, latitude: null, longitude: null })),
      riders: state.rides.filter((ride) => ride.trip_id === trip.id).map((ride) => ({ ...ride, name: students.find((item) => item.id === ride.student_id)?.full_name, phone: null, confirmed: ride.seat_confirmed })),
    }));

  const serve = (page: Page, role: 'office' | 'student' | 'driver') =>
    page.route(/\/rest\/v1\/|\/api\/(driver|admin)\//, async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      const path = url.pathname.replace('/rest/v1/', '');
      const method = request.method();
      const body = method === 'GET' || method === 'HEAD' ? null : request.postDataJSON();
      const single = (request.headers().accept ?? '').includes('pgrst.object');
      const eq = (key: string) => url.searchParams.get(key)?.replace(/^eq\./, '');
      if (body) state.log.push({ path, method, body });
      const refuse = (message: string) => route.fulfill({ status: 400, json: { code: '23514', message } });

      if (path === 'runs' && method === 'GET') return route.fulfill({ json: state.runs });
      if (path === 'runs' && method === 'PATCH') {
        Object.assign(state.runs.find((run) => run.id === eq('id'))!, body);
        return route.fulfill({ status: 204, body: '' });
      }
      if (path === 'rpc/save_run') {
        const runId = body.p_id ?? id();
        const row: RunRow = {
          id: runId, name: body.p_name, leg: body.p_leg, weekdays: body.p_weekdays, active: body.p_active,
          run_stops: body.p_stops.map((item: { kind: 'stop' | 'campus'; place: string; time: string | null }, index: number) => ({
            kind: item.kind, position: index + 1, stop_time: item.time && `${item.time}:00`,
            pickup_point_id: item.kind === 'stop' ? item.place : null, route_id: item.kind === 'campus' ? item.place : null,
            pickup_points: points.find((point) => point.id === item.place) ?? null, routes: campuses.find((campus) => campus.id === item.place) ?? null,
          })),
        };
        state.runs = [...state.runs.filter((run) => run.id !== runId), row];
        return route.fulfill({ json: runId });
      }
      if (path === 'pickup_points') {
        if (method === 'POST') {
          const added = (body as { name: string; route_id: string }[]).map((item) => ({ ...item, id: id() }));
          points.push(...added);
          return route.fulfill({ status: 201, json: added });
        }
        return route.fulfill({ json: single ? { latitude: null, longitude: null } : points.filter((point) => !eq('route_id') || eq('route_id') === 'not.is.null' || point.route_id === eq('route_id')) });
      }
      if (path === 'routes') return route.fulfill({ json: single ? campuses.find((campus) => campus.id === eq('id')) : campuses });
      if (path === '/api/admin/runs') {
        if (body.action === 'assign') {
          for (const item of body.riders) savePick({ student_id: item.studentId, week_start: weekStartOf(body.date), day_of_week: weekdayOf(body.date) }, { ...(item.morning ? { morning_run_id: item.morning } : {}), ...(item.evening ? { evening_run_id: item.evening } : {}) });
          return route.fulfill({ json: { ok: true, day: day(body.date), moved: body.riders.length, failed: [] } });
        }
        const published = body.action === 'publish' ? publish(body) : undefined;
        return route.fulfill({ json: { ok: true, day: day(body.date), published, whatsapp: published && { sent: state.rides.length, failed: 0, skipped: 0 } } });
      }

      if (path === 'weekly_schedules' && role !== 'driver') {
        if (method === 'GET') return route.fulfill({ json: role === 'office' ? state.picks : state.picks.filter((row) => row.student_id === ME && row.week_start >= (url.searchParams.get('week_start') ?? '').replace(/^(gte|eq)\./, '')).map((row) => ({ ...row, change_count: 0, last_changed_at: null, pickup_points: { name: points.find((point) => point.id === row.pickup_point_id)?.name } })) });
        const key = method === 'POST' ? body : { student_id: eq('student_id'), week_start: eq('week_start'), day_of_week: eq('day_of_week') };
        const { error, row } = savePick(key, body);
        return error ? refuse(error) : route.fulfill({ json: row });
      }
      if (role === 'student') {
        const me = { ...students[0], email: 'sana@example.test', institution: 'Air University', role: 'student', status: 'active', fee_status: 'paid', departure_group_id: null, whatsapp_opt_in: true };
        if (path === 'profiles') return route.fulfill({ json: single ? me : [me] });
        if (path === 'daily_assignments' || path === 'student_strikes') return single ? route.fulfill({ status: 406, json: { code: 'PGRST116', message: 'no rows' } }) : route.fulfill({ json: [] });
        if (path === 'run_riders' && method === 'GET')
          return route.fulfill({
            json: eq('run_date') !== DAY ? [] : state.rides.filter((ride) => ride.student_id === ME).map((ride) => {
              const trip = state.trips.find((item) => item.id === ride.trip_id);
              const driver = drivers.find((item) => item.id === trip?.driver_id);
              return { ...ride, run_trips: trip ? { ...trip, driver_name: driver?.full_name, driver_contact: driver?.phone, coasters: coasters.find((van) => van.id === trip.coaster_id) } : null };
            }),
          });
        if (path === 'ride_bookings' || path === 'semesters' || path === 'term_breaks') return route.fulfill({ json: [] });
        if (path === 'rpc/book_rides') {
          const { error, result } = bookRides(body);
          return error ? refuse(error) : route.fulfill({ json: result });
        }
        if (path === 'trip_events') return route.fulfill({ json: state.events });
        if (path === 'rpc/my_run_driver') return route.fulfill({ json: [{ first_name: 'Imran', coaster_number: 'EE-07', driving_since: 2012, cnic_checked: true, licence_valid: true, police_checked: true, rating: null, ratings: 0 }] });
      }
      if (path === 'run_riders' && method === 'PATCH') {
        const ids = (url.searchParams.get('id') ?? '').replace(/^(in\.\(|eq\.)|\)$/g, '').replaceAll('"', '').split(',');
        const hit = state.rides.filter((ride) => ids.includes(ride.id));
        hit.forEach((ride) => Object.assign(ride, body));
        return route.fulfill({ json: hit.map((ride) => ({ id: ride.id })) });
      }
      if (role === 'driver') {
        if (path === 'rpc/driver_day') return route.fulfill({ json: body.p_date === DAY ? driverTrips() : [] });
        if (path === 'vehicle_checks' && method === 'GET') return route.fulfill({ json: { cleared_at: null, brakes_ok: true, tyres_ok: true, created_at: `${DAY}T01:30:00Z` } });
        if (path === 'trip_events' && method === 'GET') return route.fulfill({ json: state.events });
        if (path === '/api/driver/notify-student') return route.fulfill({ json: { ok: true, sent: 0, pushed: 1, told: body.studentIds.length } });
        if (path === '/api/driver/trip-status') {
          const trip = state.trips.find((item) => item.id === body.tripId);
          if (trip && body.kind === 'on_the_way') trip.started_at = body.at;
          if (trip && body.kind === 'arrived') trip.finished_at = body.at;
          state.events.push({ leg: body.leg, kind: body.kind, problem_type: null, created_at: body.at, resolved_at: null, trip_id: body.tripId, route_id: body.routeId ?? null });
          return route.fulfill({ json: { ok: true, notified: 0, pushed: 0 } });
        }
      }
      return route.fallback();
    });

  return { state, serve };
}
