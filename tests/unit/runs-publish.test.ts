import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { assignRuns, loadRunDay, publishRunDay } from '@/lib/runs/day';
import { loadPlanInput } from '@/lib/ops/publish-plan';

type Answer = { data: unknown; error: { code?: string; message: string } | null };
type Call = { table: string; action: string; body?: unknown };

/** Answers every read of a table with its rows and remembers what was written. */
function fakeService(tables: Record<string, unknown[] | { missing: true }>, writes: (call: Call) => Answer = () => ({ data: [{}], error: null })) {
  const calls: Call[] = [];
  const from = (table: string) => {
    const rows = tables[table] ?? [];
    let answer: Answer = Array.isArray(rows) ? { data: rows, error: null } : { data: null, error: { code: 'PGRST205', message: `Could not find the table 'public.${table}' in the schema cache` } };
    const write = (action: string) => (body: unknown) => {
      const call = { table, action, body };
      calls.push(call);
      answer = writes(call);
      return builder;
    };
    const builder: Record<string, unknown> = { update: write('update'), insert: write('insert'), then: (done: (value: Answer) => unknown) => Promise.resolve(answer).then(done) };
    for (const name of ['select', 'eq', 'in', 'is', 'or', 'not', 'match', 'ilike', 'lte', 'gte', 'order', 'limit']) builder[name] = () => builder;
    return builder;
  };
  const rpc = (name: string, body: unknown) => {
    // A read: who is on a university break. Missing until the database update.
    if (name === 'students_on_break') {
      const rows = tables[name] ?? [];
      return Promise.resolve(Array.isArray(rows) ? { data: rows, error: null } : { data: null, error: { code: 'PGRST202', message: 'Could not find the function' } });
    }
    const call = { table: name, action: 'rpc', body };
    calls.push(call);
    return Promise.resolve(writes(call));
  };
  return { service: { from, rpc } as unknown as SupabaseClient, calls };
}

const MONDAY = '2026-12-14';
const named = (name: string) => ({ name });
const tables = {
  runs: [{
    id: 'm1', name: 'Morning 1', leg: 'morning', weekdays: null, active: true,
    run_stops: [
      { kind: 'campus', pickup_point_id: null, route_id: 'air', position: 2, stop_time: null, pickup_points: null, routes: named('Air') },
      { kind: 'stop', pickup_point_id: 'g11', route_id: null, position: 1, stop_time: '07:10:00', pickup_points: named('G-11'), routes: null },
    ],
  }],
  profiles: [{ id: 'ali', full_name: 'Ali', route_id: 'air', pickup_point_id: 'g11', status: 'active' }, { id: 'bano', full_name: 'Bano', route_id: 'air', pickup_point_id: 'g11', status: 'active' }],
  weekly_schedules: [
    { student_id: 'ali', day_of_week: 'Monday', pickup_point_id: null, morning_departure: '07:10:00', evening_departure: '15:30:00', morning_run_id: 'm1', evening_run_id: null },
    { student_id: 'bano', day_of_week: 'Tuesday', pickup_point_id: null, morning_departure: '07:10:00', evening_departure: '15:30:00', morning_run_id: 'm1', evening_run_id: null },
  ],
  coasters: [{ id: 'v1', coaster_number: 'EE-07', seat_capacity: 14, default_route_id: 'air', maintenance_status: 'active' }],
  drivers: [{ id: 'd1', full_name: 'Imran', phone: null, usual_vehicle_id: 'v1', active: true }],
  pickup_points: [{ id: 'g11', name: 'G-11' }], routes: [{ id: 'air', name: 'Air' }],
};

describe('a day of runs on the server', () => {
  afterEach(() => vi.restoreAllMocks());

  it('the nightly job publishes the suggested vans for that weekday’s riders', async () => {
    const { service, calls } = fakeService(tables, (call) => ({ data: call.table === 'publish_runs' ? { trips: 1, riders: 1, waiting: 0, skipped: 0 } : [], error: null }));
    expect(await publishRunDay(service, MONDAY)).toMatchObject({ trips: 1, riders: 1, stuck: 0 });
    expect(calls).toEqual([{ table: 'publish_runs', action: 'rpc', body: { p_date: MONDAY, p_trips: [{ run_id: 'm1', coaster_id: 'v1', driver_id: 'd1' }], p_places: [], p_drop: [] } }]);
  });

  it('does nothing before the database update, on a holiday, or without runs', async () => {
    const patches: Record<string, unknown[] | { missing: true }>[] = [{ runs: { missing: true } }, { holidays: [{ reason: 'Eid' }] }, { runs: [], weekly_schedules: [] }];
    for (const patch of patches) {
      const { service, calls } = fakeService({ ...tables, ...patch });
      expect(await publishRunDay(service, MONDAY)).toBeNull();
      expect(calls).toEqual([]);
    }
    expect(await loadRunDay(fakeService({ runs: { missing: true } }).service, MONDAY)).toBeNull();
  });

  it('leaves out students on a university break, and plans everyone before that update', async () => {
    const away = fakeService({ ...tables, students_on_break: ['ali'] });
    await publishRunDay(away.service, MONDAY);
    expect(JSON.stringify(away.calls)).not.toContain('ali');
    expect((await loadPlanInput(fakeService({ ...tables, weekly_schedules: [{ student_id: 'ali', day_of_week: 'Monday' }], runs: [], students_on_break: ['ali'] }).service, MONDAY)).skippedIds).toContain('ali');
    const before = fakeService({ ...tables, students_on_break: { missing: true } }, (call) => ({ data: call.table === 'publish_runs' ? { trips: 1, riders: 1, waiting: 0, skipped: 0 } : [], error: null }));
    expect(await publishRunDay(before.service, MONDAY)).toMatchObject({ riders: 1 });
  });

  it('counts riders whose run was switched off, so the office hears about them', async () => {
    const { service, calls } = fakeService({ ...tables, runs: [{ ...tables.runs[0], active: false }] });
    expect(await publishRunDay(service, MONDAY)).toMatchObject({ trips: 0, stuck: 1 });
    expect(calls).toEqual([]);
  });

  it('a refusal from the database stops the plan', async () => {
    const { service } = fakeService(tables, () => ({ data: null, error: { code: '23514', message: 'EE-07 has more riders than seats on Morning 1.' } }));
    await expect(publishRunDay(service, MONDAY)).rejects.toThrow('more riders than seats');
  });

  it('puts riders on runs, and marks an extra day as given only once it worked', async () => {
    const { service, calls } = fakeService({}, (call) => (call.action === 'insert' && (call.body as { student_id: string }).student_id === 'bad' ? { data: null, error: { message: 'Morning 1 does not serve your stop.' } } : { data: [{}], error: null }));
    const failed = await assignRuns(service, MONDAY, [
      { studentId: 'ali', morning: 'm1', evening: null, extraId: null },
      { studentId: 'bano', morning: 'm1', evening: 'e1', extraId: 'x1' },
      { studentId: 'bad', morning: 'm1', evening: 'e1', extraId: 'x2' },
    ]);
    expect(failed).toEqual([{ studentId: 'bad', reason: 'Morning 1 does not serve your stop.' }]);
    expect(calls.map((call) => `${call.action} ${call.table}`)).toEqual(['update weekly_schedules', 'rpc repeat_run_fix', 'insert weekly_schedules', 'update extra_ride_requests', 'insert weekly_schedules']);
    // The same trouble on Ali's later weeks is fixed with it.
    expect(calls[1].body).toEqual({ p_student: 'ali', p_date: MONDAY, p_morning: 'm1', p_evening: null });
    expect(calls[2].body).toEqual({ student_id: 'bano', week_start: MONDAY, day_of_week: 'Monday', morning_run_id: 'm1', evening_run_id: 'e1' });
  });

  it('the older plan leaves out run riders and busy vans, and works as before without the tables', async () => {
    const busy = await loadPlanInput(fakeService({ ...tables, run_trips: [{ coaster_id: 'v1', driver_id: 'd1' }] }).service, MONDAY);
    expect([busy.scheduledIds, busy.coasters, busy.drivers]).toEqual([[], [], []]);
    const before = await loadPlanInput(fakeService({ ...tables, weekly_schedules: [{ student_id: 'ali', day_of_week: 'Monday' }], run_trips: { missing: true } }).service, MONDAY);
    expect(before.coasters).toHaveLength(1);
  });
});
