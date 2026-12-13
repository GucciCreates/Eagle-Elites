import { describe, expect, it } from 'vitest';
import { buildRunDay, expected, suggestedTrips, type DayInput } from '@/lib/runs/day-plan';
import { asRun, copyDraft, draftOf, missingPoints, newName, placesOf, spaceOut, type Point } from '@/lib/runs/draft';
import { runDemand, runProblems, type Run } from '@/lib/runs/plan';
import { nearestRun, runOptions, weekdaysLabel } from '@/lib/runs/timetable';

const stop = (placeId: string, name: string, position: number, time: string | null = null) => ({ kind: 'stop' as const, placeId, name, position, time });
const campus = (placeId: string, name: string, position: number, time: string | null = null) => ({ kind: 'campus' as const, placeId, name, position, time });
// Two campuses, each with its own row for G-11.
const m1: Run = { id: 'm1', name: 'Morning 1', leg: 'morning', weekdays: [1, 2, 3, 4, 5], active: true, stops: [stop('air-g11', 'G-11', 1, '07:10'), stop('nust-g11', 'G-11', 2, '07:10'), stop('air-f10', 'F-10', 3, '07:20'), campus('air', 'Air', 4), campus('nust', 'NUST', 5)] };
const m2: Run = { id: 'm2', name: 'Morning 2', leg: 'morning', weekdays: null, active: true, stops: [stop('air-g11', 'G-11', 1, '09:30'), campus('air', 'Air', 2)] };
const e1: Run = { id: 'e1', name: 'Return 1', leg: 'evening', weekdays: null, active: true, stops: [campus('air', 'Air', 1, '15:30'), campus('nust', 'NUST', 2, '15:40'), stop('air-f10', 'F-10', 3), stop('air-g11', 'G-11', 4), stop('nust-g11', 'G-11', 5)] };

const MONDAY = '2026-12-14';
const student = (id: string, route: string, point: string | null) => ({ id, full_name: id, route_id: route, pickup_point_id: point });
const pick = (student_id: string, patch: Partial<DayInput['picks'][number]> = {}) => ({ student_id, pickup_point_id: null, morning_departure: null, evening_departure: null, ...patch });
const day = (patch: Partial<DayInput> = {}) =>
  buildRunDay({
    date: MONDAY, holiday: null, runs: [m1, m2, e1],
    students: [student('Ali', 'air', 'air-g11'), student('Bano', 'nust', 'nust-g11'), student('Chand', 'air', 'air-f10'), student('Dua', 'air', 'air-g11')],
    picks: [], offIds: [], trips: [], rides: [], daily: [],
    coasters: [{ id: 'v1', coaster_number: 'EE-07', seat_capacity: 2, maintenance_status: 'active' }, { id: 'v2', coaster_number: 'EE-12', seat_capacity: 26, maintenance_status: null }, { id: 'v3', coaster_number: 'EE-21', seat_capacity: 14, maintenance_status: 'maintenance' }],
    drivers: [{ id: 'd1', full_name: 'Imran', usual_vehicle_id: 'v1' }, { id: 'd2', full_name: 'Saleem', usual_vehicle_id: 'v2' }, { id: 'd3', full_name: 'Tariq', usual_vehicle_id: 'v3' }],
    awayDriverIds: [], extras: [],
    stops: [{ id: 'air-g11', name: 'G-11' }, { id: 'nust-g11', name: 'G-11' }, { id: 'air-f10', name: 'F-10' }], campuses: [{ id: 'air', name: 'Air' }, { id: 'nust', name: 'NUST' }],
    ...patch,
  });
const run = (plan: ReturnType<typeof day>, id: string) => plan.runs.find((item) => item.id === id)!;

describe('what a student can pick', () => {
  it('shows only runs for their stop, campus and weekday, with their own time', () => {
    const seen = (leg: Run['leg'], date: string, point: string, route: string) => runOptions([e1, m2, m1], leg, date, point, route).map((option) => `${option.run.name} ${option.time}`);
    expect(seen('morning', MONDAY, 'air-g11', 'air')).toEqual(['Morning 1 07:10', 'Morning 2 09:30']);
    expect(seen('morning', '2026-12-19', 'air-g11', 'air')).toEqual(['Morning 2 09:30']);
    expect(seen('morning', MONDAY, 'nust-g11', 'nust')).toEqual(['Morning 1 07:10']);
    expect(seen('evening', MONDAY, 'nust-g11', 'nust')).toEqual(['Return 1 15:40']);
    expect(runOptions([m2], 'morning', MONDAY, 'air-g11', 'nust')).toEqual([]);
  });

  it('never offers a run that is off or unfinished', () => {
    expect(runOptions([{ ...m1, active: false }, { ...m2, stops: m2.stops.slice(0, 1) }], 'morning', MONDAY, 'air-g11', 'air')).toEqual([]);
  });

  it('finds the run nearest to the time asked for', () => {
    const options = runOptions([m1, m2], 'morning', MONDAY, 'air-g11', 'air');
    expect(nearestRun(options, '07:15')).toBe('m1');
    expect(nearestRun(options, '09:00')).toBe('m2');
    expect(nearestRun(options, null)).toBeNull();
  });
});

describe('a day for the office', () => {
  it('counts riders per run and gives each run the smallest van that fits', () => {
    const plan = day({ picks: [pick('Ali', { morning_run_id: 'm1', evening_run_id: 'e1' }), pick('Bano', { morning_run_id: 'm1', evening_run_id: 'e1' }), pick('Chand', { morning_run_id: 'm1' }), pick('Dua', { morning_run_id: 'm2' })] });
    expect(run(plan, 'm1').riders.map((rider) => `${rider.name} ${rider.time}`)).toEqual(['Ali 07:10', 'Bano 07:10', 'Chand 07:20']);
    expect(plan.loose).toEqual([]);
    expect(suggestedTrips(plan)).toEqual([
      { run_id: 'm1', coaster_id: 'v2', driver_id: 'd2' },
      { run_id: 'm2', coaster_id: 'v1', driver_id: 'd1' },
      { run_id: 'e1', coaster_id: 'v1', driver_id: 'd1' },
    ]);
  });

  it('keeps the office’s vans and only adds what is missing', () => {
    const picks = ['Ali', 'Bano', 'Chand'].map((id) => pick(id, { morning_run_id: 'm1' }));
    const trip = { id: 't1', run_id: 'm1', leg: 'morning' as const, name: 'Morning 1', starts_at: '07:10', coaster_id: 'v1', driver_id: 'd1', started_at: null, finished_at: null };
    expect(suggestedTrips(day({ picks, trips: [trip] }))).toEqual([{ run_id: 'm1', coaster_id: 'v2', driver_id: 'd2' }]);
    expect(suggestedTrips(day({ picks: picks.slice(0, 2), trips: [trip] }))).toEqual([]);
  });

  it('leaves out vans in the workshop and drivers on leave', () => {
    expect(suggestedTrips(day({ picks: [pick('Ali', { morning_run_id: 'm1' })], awayDriverIds: ['d1', 'd2'] }))).toEqual([]);
  });

  it('leaves out vans already carrying riders on the older list', () => {
    const picks = [pick('Ali', { morning_run_id: 'm1' })];
    const plan = day({ picks, daily: [{ student_id: 'Dua', coaster_id: 'v1', driver_id: 'd1' }] });
    expect(plan.older).toEqual([{ vanId: 'v1', driverId: 'd1', name: 'Dua' }]);
    expect(suggestedTrips(plan)).toEqual([{ run_id: 'm1', coaster_id: 'v2', driver_id: 'd2' }]);
  });

  it('riders not riding stay on the list but need no seat', () => {
    const plan = day({ picks: [pick('Ali', { morning_run_id: 'm1' }), pick('Bano', { morning_run_id: 'm1' })], offIds: ['Ali'] });
    expect(run(plan, 'm1').riders.map((rider) => rider.off)).toEqual([true, false]);
    expect(expected(run(plan, 'm1').riders)).toBe(1);
  });

  it('lists riders without a run: an old time, a run switched off, or a stop taken away', () => {
    const plan = day({
      runs: [m1, m2, e1, { ...m2, id: 'm9', name: 'Morning 9', active: false }],
      picks: [pick('Ali', { morning_departure: '07:15:00', evening_departure: '15:30:00' }), pick('Dua', { morning_run_id: 'm9', morning_departure: '09:30:00' }), pick('Chand', { morning_run_id: 'm2', morning_departure: '09:30:00' })],
    });
    expect(plan.loose.map((item) => [item.name, item.legs.map((leg) => `${leg.leg} ${leg.time} ${leg.was} → ${leg.suggested}`)])).toEqual([
      ['Ali', ['morning 07:15 null → m1', 'evening 15:30 null → e1']],
      ['Chand', ['morning 09:30 Morning 2 → m1']],
      ['Dua', ['morning 09:30 Morning 9 → m2']],
    ]);
    expect(plan.runs.some((item) => item.id === 'm9')).toBe(false);
  });

  it('shows extra-day requests with the runs that could take them, and walk-ons where they boarded', () => {
    const plan = day({
      extras: [{ id: 'x1', student_id: 'Dua', note: 'Exam' }],
      trips: [{ id: 't1', run_id: 'm1', leg: 'morning', name: 'Morning 1', starts_at: null, coaster_id: 'v2', driver_id: 'd2', started_at: 'x', finished_at: null }],
      rides: [{ student_id: 'Chand', leg: 'morning', run_id: 'm1', trip_id: 't1', status: 'boarded', walk_on: true, stop_name: 'F-10', stop_time: '07:20:00' }],
    });
    expect(plan.loose[0]).toMatchObject({ name: 'Dua', extra: { id: 'x1', note: 'Exam' }, legs: [{ leg: 'morning', options: [{ runId: 'm1', time: '07:10' }, { runId: 'm2', time: '09:30' }] }, { leg: 'evening' }] });
    expect(run(plan, 'm1').riders).toMatchObject([{ name: 'Chand', walkOn: true, tripId: 't1' }]);
  });

  it('plans nothing on a holiday', () => {
    expect(day({ holiday: 'Eid', picks: [pick('Ali', { morning_run_id: 'm1' })] })).toMatchObject({ holiday: 'Eid', runs: [], suggested: [] });
  });
});

describe('editing a run', () => {
  const points: Point[] = [{ id: 'air-g11', name: 'G-11', route_id: 'air' }, { id: 'nust-g11', name: 'g-11 ', route_id: 'nust' }, { id: 'air-f10', name: 'F-10', route_id: 'air' }];

  it('shows a shared stop once and saves it for both campuses', () => {
    const draft = draftOf(m1);
    expect(draft.stops).toEqual([{ name: 'G-11', time: '07:10' }, { name: 'F-10', time: '07:20' }]);
    expect(missingPoints(draft, points)).toEqual([{ name: 'F-10', route_id: 'nust' }]);
    expect(placesOf(draft, [...points, { id: 'nust-f10', name: 'F-10', route_id: 'nust' }]).map((place) => `${place.place} ${place.time}`)).toEqual(['air-g11 07:10', 'nust-g11 07:10', 'air-f10 07:20', 'nust-f10 07:20', 'air null', 'nust null']);
    expect(runProblems(m1)).toEqual([]);
    expect(runDemand(m1, [{ studentId: 'a', runId: 'm1', stopId: 'air-g11', campusId: 'air' }, { studentId: 'b', runId: 'm1', stopId: 'nust-g11', campusId: 'nust' }]).stops).toMatchObject([{ name: 'G-11', riders: 2 }, { name: 'F-10', riders: 0 }]);
  });

  it('makes the way home from a morning run, stops reversed and times to fill in', () => {
    const back = copyDraft(draftOf(m1), 'evening', [m1, e1]);
    expect(back).toMatchObject({ id: null, name: 'Return 2', leg: 'evening', stops: [{ name: 'F-10' }, { name: 'G-11' }] });
    expect(runProblems(asRun(back))).toEqual(['Set a time for Air.', 'Set a time for NUST.']);
    expect(placesOf({ ...back, campuses: back.campuses.map((item) => ({ ...item, time: '15:30' })) }, points)[0]).toMatchObject({ kind: 'campus', place: 'air' });
  });

  it('names the next run and spaces the stops out', () => {
    expect(newName('morning', [m1, m2])).toBe('Morning 3');
    expect(spaceOut([{ time: '07:55' }, { time: '' }, { time: '' }], 8).map((item) => item.time)).toEqual(['07:55', '08:03', '08:11']);
    expect([null, [1, 2, 3, 4, 5], [1, 3], [5]].map((days) => weekdaysLabel(days))).toEqual(['Every day', 'Mon to Fri', 'Mon, Wed', 'Fri']);
  });
});
