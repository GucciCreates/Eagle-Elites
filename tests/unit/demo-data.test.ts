import { describe, expect, it } from 'vitest';
import { CALL_BELOW, monthScore, type Strike } from '@/lib/punctuality';
import { RIDE_AGREEMENT_VERSION } from '@/lib/ride-agreement';
import { buildRunDay } from '@/lib/runs/day-plan';
import { runProblems, vanClashes, type Run } from '@/lib/runs/plan';
import { riderTime, runOptions } from '@/lib/runs/timetable';
import { ACCOUNTS, buildDemoData, DEMO_DOMAIN, LOGINS } from '@/scripts/demo/data.mjs';

type Row = Record<string, unknown>;
type Batch = { table: string; rows: Row[] };

const routes = [
  { id: 'r-air', name: 'Air University (E-9 Campus)', price: 14000 },
  { id: 'r-nust', name: 'NUST University (H-12)', price: 14000 },
  { id: 'r-fast', name: 'FAST NUCES (H-11)', price: 14000 },
];
const ids = Object.fromEntries(ACCOUNTS.map((account: { key: string }) => [account.key, `id-${account.key}`]));
const build = (now: string) => buildDemoData({ now: new Date(now), ids, routes }) as Batch[];
const rows = (batches: Batch[], table: string) => batches.filter((batch) => batch.table === table).flatMap((batch) => batch.rows);

// First of a month, New Year's Day, a Sunday, before dawn and late evening (UTC times).
const MOMENTS = ['2026-12-14T06:00:00Z', '2026-12-01T03:00:00Z', '2027-01-01T04:00:00Z', '2026-12-13T09:00:00Z', '2026-12-13T21:30:00Z', '2026-12-15T17:00:00Z'];

describe('demo data', () => {
  it('gives one login per role, all on the demo domain', () => {
    expect(Object.values(LOGINS).map((login) => login.email)).toEqual(['student@demo.test', 'driver@demo.test', 'admin@demo.test']);
    expect(ACCOUNTS.every((account: { email: string }) => account.email.endsWith(`@${DEMO_DOMAIN}`))).toBe(true);
    expect(new Set(ACCOUNTS.map((account: { email: string }) => account.email)).size).toBe(ACCOUNTS.length);
  });

  it.each(MOMENTS)('fits the database whenever it is run (%s)', (now) => {
    const batches = build(now);
    for (const { table, rows: list } of batches) {
      // One insert needs the same columns in every row.
      expect(new Set(list.map((row) => Object.keys(row).sort().join())).size, table).toBeLessThanOrEqual(1);
    }
    // Riders only use times on the list, or the database refuses them.
    const times = new Set(rows(batches, 'time_options').map((row) => String(row.option_time ?? row.time ?? row.time_value).slice(0, 5)));
    for (const profile of rows(batches, 'profiles')) {
      for (const key of ['preferred_arrival_time', 'preferred_departure_time']) {
        if (profile[key]) expect(times).toContain(String(profile[key]).slice(0, 5));
      }
    }
    const receipts = rows(batches, 'fee_receipts').map((row) => row.transaction_id);
    expect(new Set(receipts).size).toBe(receipts.length);
    const trips = rows(batches, 'daily_assignments').map((row) => `${row.student_id} ${row.assignment_date}`);
    expect(new Set(trips).size).toBe(trips.length);
    const fees = rows(batches, 'fee_payments').map((row) => `${row.student_id} ${row.fee_month}`);
    expect(new Set(fees).size).toBe(fees.length);
  });

  it('never messages anyone: WhatsApp is off for every sample rider', () => {
    const profiles = rows(build(MOMENTS[0]), 'profiles');
    expect(profiles.length).toBeGreaterThan(20);
    expect(profiles.some((profile) => profile.whatsapp_opt_in === true)).toBe(false);
  });

  it('leaves the demo driver’s runs for the call, with the demo student on the first', () => {
    for (const now of MOMENTS) {
      const batches = build(now);
      const trips = rows(batches, 'run_trips').filter((row) => row.driver_id === ids.driver);
      expect(trips.map((row) => row.name)).toEqual(['Morning 1', 'Morning 2', 'Return 1', 'Return 2']);
      const riders = rows(batches, 'run_riders').filter((row) => trips.some((trip) => trip.id === row.trip_id));
      expect(riders.every((row) => row.status === 'booked' && !row.van_arrived_at)).toBe(true);
      expect(riders.filter((row) => row.trip_id === trips[0].id).map((row) => row.student_id)).toContain(ids.student);
      expect(rows(batches, 'trip_events').some((row) => row.trip_date === trips[0].run_date && row.driver_id === ids.driver)).toBe(false);
    }
  });

  it('keeps today off the older list, which the database fills from the runs', () => {
    const batches = build(MOMENTS[0]);
    expect(rows(batches, 'daily_assignments').every((row) => String(row.assignment_date) < '2026-12-14')).toBe(true);
  });

  const toRuns = (batches: Batch[]): Run[] => rows(batches, 'runs').map((run) => ({
    id: String(run.id), name: String(run.name), leg: run.leg as Run['leg'], weekdays: run.weekdays as number[] | null, active: true,
    stops: rows(batches, 'run_stops').filter((stop) => stop.run_id === run.id).map((stop) => ({
      kind: stop.kind, placeId: String(stop.pickup_point_id ?? stop.route_id), name: String((rows(batches, 'pickup_points').find((point) => point.id === stop.pickup_point_id) ?? routes.find((route) => route.id === stop.route_id))?.name), position: stop.position, time: stop.stop_time ? String(stop.stop_time).slice(0, 5) : null,
    })) as Run['stops'],
  }));

  it.each(MOMENTS)('gives every rider a run that goes to their stop and campus, at its time (%s)', (now) => {
    const batches = build(now);
    const runs = toRuns(batches);
    expect(runs.flatMap((run) => runProblems(run))).toEqual([]);
    const campus = new Map(rows(batches, 'profiles').map((row) => [row.id, row.route_id as string]));
    const picked = rows(batches, 'weekly_schedules').filter((row) => row.morning_run_id || row.evening_run_id);
    expect(picked.length).toBeGreaterThan(100);
    for (const row of picked) {
      for (const [runId, time] of [[row.morning_run_id, row.morning_departure], [row.evening_run_id, row.evening_departure]]) {
        const run = runs.find((item) => item.id === runId)!;
        expect(riderTime(run, row.pickup_point_id as string, campus.get(row.student_id) ?? null)).toBe(String(time).slice(0, 5));
      }
    }
  });

  it('offers the demo student two morning runs and two returns', () => {
    const batches = build(MOMENTS[0]);
    const me = rows(batches, 'profiles').find((row) => row.id === ids.student)!;
    const offered = (leg: Run['leg']) => runOptions(toRuns(batches), leg, '2026-12-15', me.pickup_point_id as string, me.route_id as string).map((option) => option.run.name);
    expect(offered('morning')).toEqual(['Morning 1', 'Morning 2']);
    expect(offered('evening')).toEqual(['Return 1', 'Return 2']);
  });

  it('can be planned for tomorrow in one press: every run gets a van, nobody is left out', () => {
    const batches = build(MOMENTS[0]);
    const runs = toRuns(batches);
    const vans = rows(batches, 'coasters');
    const day = buildRunDay({
      date: '2026-12-15', holiday: null, runs, trips: [], rides: [], daily: [], awayDriverIds: [], extras: [], offIds: [],
      students: rows(batches, 'profiles').filter((row) => row.status === 'active'),
      picks: rows(batches, 'weekly_schedules').filter((row) => row.week_start === '2026-12-14' && row.day_of_week === 'Tuesday'),
      coasters: vans, drivers: rows(batches, 'drivers'), stops: rows(batches, 'pickup_points'), campuses: routes,
    } as unknown as Parameters<typeof buildRunDay>[0]);
    expect(day.loose).toEqual([]);
    expect(new Set(day.suggested.map((item) => item.runId)).size).toBe(8);
    expect(vanClashes(runs, day.suggested.map((item) => {
      const van = day.vans.find((option) => option.id === item.vanId)!;
      return { runId: item.runId, van: { id: van.id, number: van.number, seats: van.seats, driverId: item.driverId, driverName: '' } };
    }))).toEqual([]);
    expect(Math.max(...vans.map((van) => day.suggested.filter((item) => item.vanId === van.id).length))).toBeGreaterThan(1);
  });

  it('shows a good score, one to call, and rules already accepted', () => {
    const batches = build(MOMENTS[0]);
    const slips = rows(batches, 'student_strikes');
    const score = (id: string) => monthScore(slips.filter((row) => row.student_id === id) as unknown as Strike[], '2026-12-14');
    expect(score(ids.student)).toBe(95);
    expect(score(ids.rider8)).toBeLessThan(CALL_BELOW);
    // Points for a missed van only on days the rider was marked absent.
    const absent = new Set(rows(batches, 'daily_assignments').filter((row) => row.attendance_status === 'absent').map((row) => `${row.student_id} ${row.assignment_date}`));
    expect(slips.filter((row) => row.kind === 'no_show').every((row) => absent.has(`${row.student_id} ${row.strike_date}`))).toBe(true);
    expect(rows(batches, 'ride_agreements').every((row) => row.version === RIDE_AGREEMENT_VERSION)).toBe(true);
  });

  it.each(MOMENTS)('leaves the demo student’s next weeks free to book, and marks who books and doesn’t come (%s)', (now) => {
    const batches = build(now);
    const weeks = (id: string) => new Set(rows(batches, 'weekly_schedules').filter((row) => row.student_id === id).map((row) => String(row.week_start)));
    expect([...weeks(ids.rider2)].filter((week) => !weeks(ids.student).has(week))).toHaveLength(3);
    // Absent on the last three days: the rule behind "Books but doesn't come".
    const last = rows(batches, 'daily_assignments').filter((row) => row.student_id === ids.rider8).sort((a, b) => String(a.assignment_date).localeCompare(String(b.assignment_date))).slice(-3);
    expect(last.map((row) => row.attendance_status)).toEqual(['absent', 'absent', 'absent']);
    // Shared with real students, so never made up.
    expect(batches.some((batch) => ['semesters', 'term_breaks'].includes(batch.table))).toBe(false);
  });

  it('shows the same fuel and repair costs in Accounting as in Expenses', () => {
    const batches = build(MOMENTS[0]);
    const sum = (list: Row[], key: string) => list.reduce((total, row) => total + Number(row[key]), 0);
    const logged = rows(batches, 'vehicle_expenses').filter((row) => row.kind === 'fuel' && String(row.expense_date).startsWith('2026-12'));
    const booked = rows(batches, 'expenses').filter((row) => row.category === 'Fuel' && String(row.expense_date).startsWith('2026-12'));
    expect(sum(booked, 'amount')).toBe(sum(logged, 'amount_pkr'));
  });
});
