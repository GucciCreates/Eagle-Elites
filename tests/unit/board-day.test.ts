import { describe, expect, it } from 'vitest';
import { copyText, shiftState, toSaved, vanLoads } from '@/lib/board/day';
import { buildRunDay, droppedTrips, suggestedTrips } from '@/lib/runs/day-plan';
import { countDue, type Shift } from '@/lib/driver/trip-flow';
import { addOp, applyOps, type DriverOp } from '@/lib/ops/offline-queue';
import { BOARD_DAY, boardWorld } from '../e2e/board-world';

const THURSDAY = 4;
const shiftAt = (day: ReturnType<typeof buildRunDay>, name: string, sector = 'e9') => day.board!.shifts.find((item) => item.name === name && day.board!.sectors.find((row) => row.id === item.sectorId)!.name.toLowerCase().replace('-', '').startsWith(sector))!;
const numbers = (day: ReturnType<typeof buildRunDay>, vans: { vanId: string }[]) => vans.map((van) => day.vans.find((item) => item.id === van.vanId)!.number).sort();

describe('the sector board for a day', () => {
  it('plans every shift together, and gives every student one seat', () => {
    const world = boardWorld();
    const day = world.day(BOARD_DAY);
    const first = shiftAt(day, '1st shift');
    expect(numbers(day, first.vans)).toEqual(['EE-12', 'EE-13', 'EE-29']);
    expect(first.fixes.map((fix) => fix.kind).sort()).toEqual(['bigger', 'join']);
    expect(shiftState(first)).toBe('look');
    const seats = (id: string) => day.vans.find((van) => van.id === id)!.seats;
    for (const shift of day.board!.shifts) {
      const { vans, waiting } = vanLoads(shift, seats);
      const all = [...vans.flatMap((van) => van.riders), ...waiting].map((rider) => rider.id);
      expect(new Set(all).size).toBe(all.length);
      expect(all.length).toBe(shift.lists.reduce((sum, list) => sum + list.riders.length, 0));
      vans.forEach((van) => expect(van.riders.length).toBeLessThanOrEqual(seats(van.van.vanId)));
    }
    // Tonight's job sends these vans, with whose stops they take.
    expect(suggestedTrips(day).every((trip) => 'loads' in trip && trip.loads!.length > 0)).toBe(true);
  });

  it('the last free van goes where the most students would be left standing', () => {
    const day = boardWorld().day(BOARD_DAY);
    // 6 wait for H-12 at 2:00 PM, 3 for E-9 at 2:30 PM, and one van can't do both.
    expect(numbers(day, shiftAt(day, '1st departure', 'h12').vans)).toEqual(['EE-29']);
    expect(numbers(day, shiftAt(day, '2nd departure').vans)).not.toContain('EE-29');
  });

  it('a weekday the office keeps is used, until a date has its own vans', () => {
    const world = boardWorld();
    const shift = shiftAt(world.day(BOARD_DAY), '1st shift');
    world.state.plans = [{ shift_id: shift.id, plan_date: null, weekday: THURSDAY, vans: toSaved(shift.vans), saved_by: 'u1' }];
    expect(shiftAt(world.day(BOARD_DAY), '1st shift')).toMatchObject({ chosen: 'weekday', fixes: [], published: false });
    world.state.plans.push({ shift_id: shift.id, plan_date: BOARD_DAY, weekday: null, vans: toSaved(shift.vans.slice(0, 1)), saved_by: null });
    expect(shiftAt(world.day(BOARD_DAY), '1st shift').chosen).toBe('app');
  });

  it('a kept van that is out of service is not used', () => {
    const world = boardWorld();
    const shift = shiftAt(world.day(BOARD_DAY), '1st shift');
    const gone = { ...toSaved(shift.vans)[0], coaster_id: '00000000-0000-4000-8000-000000009999' };
    world.state.plans = [{ shift_id: shift.id, plan_date: BOARD_DAY, weekday: null, vans: [gone], saved_by: 'u1' }];
    const now = shiftAt(world.day(BOARD_DAY), '1st shift');
    expect(now.vans.some((van) => van.vanId === gone.coaster_id)).toBe(false);
    expect(now.chosen).toBeNull();
  });

  it('once students are told, nothing is sent twice; a late booking that needs a change is', () => {
    const world = boardWorld();
    const day = world.day(BOARD_DAY);
    for (const [n, trip] of suggestedTrips(day).entries()) {
      const id = `t${n}`;
      world.state.trips.push({ id, run_id: trip.run_id, leg: day.runs.find((run) => run.id === trip.run_id)!.leg, name: '', starts_at: null, coaster_id: trip.coaster_id, driver_id: trip.driver_id, started_at: null, finished_at: null });
      world.state.loads.push(...trip.loads!.flatMap((load) => (load.points ?? [null]).map((point) => ({ trip_id: id, run_id: load.run_id, pickup_point_id: point }))));
    }
    const told = world.day(BOARD_DAY);
    expect(suggestedTrips(told).filter((trip) => !told.trips.every((item) => item.runId !== trip.run_id))).toEqual([]);
    expect(droppedTrips(told)).toEqual([]);
  });

  it('copies names by stop, with no phone numbers', () => {
    const day = boardWorld().day(BOARD_DAY);
    const shift = shiftAt(day, '1st shift');
    const load = vanLoads(shift, (id) => day.vans.find((van) => van.id === id)!.seats).vans.find((van) => van.riders[0].list.name === 'Wah Route B')!;
    const text = copyText({ day: 'Thursday', shift, sector: 'E-9', van: 'EE-12', driver: 'Saleem', riders: load.riders, campusName: () => 'Air University', clock: (time) => time, copiedAt: '9:00 PM' });
    expect(text).toContain('*07:00 Lala Rukh* (6)');
    expect(text.match(/^\d+\. /gm)).toHaveLength(12);
  });
});

describe('counting heads before leaving', () => {
  const rider = (id: string, status: 'booked' | 'boarded' | 'missed') => ({ id, studentId: id, name: id, phone: null, stopKey: 'x', campusKey: 'c', time: null, confirmed: true, walkOn: false, status, arrivedAt: null, droppedAt: null });
  const shift = (headcount?: number | null): Shift => ({ id: 't', source: 'run', name: '', leg: 'evening', startsAt: null, startedAt: null, finishedAt: null, coasterId: null, coasterNumber: null, seats: 17, places: [], riders: [rider('a', 'boarded'), rider('b', 'booked'), rider('c', 'missed')], passed: [], ...(headcount === undefined ? {} : { headcount }) });

  it('is asked once, and again if the list changed; never before the database update', () => {
    expect([countDue(shift(null)), countDue(shift(2)), countDue(shift(3)), countDue(shift())]).toEqual([2, null, 2, null]);
  });

  it('works without signal, and only the last count is sent', () => {
    const op = (id: string, count: number): DriverOp => ({ kind: 'count', id, date: 'd', at: 'a', shiftId: 't', source: 'run', leg: 'evening', count });
    const ops = addOp(addOp([], op('1', 5)), op('2', 2));
    expect(ops.map((item) => item.id)).toEqual(['2']);
    expect(applyOps([shift(null)], ops)[0].headcount).toBe(2);
  });
});
