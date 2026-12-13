import { describe, expect, it } from 'vitest';
import { runDemand, runProblems, runsOn, runsOverlap, runStart, suggestVans, vanClashes, type Run, type RunStop, type Van } from '@/lib/runs/plan';

const stop = (placeId: string, position: number, time: string | null): RunStop => ({ kind: 'stop', placeId, name: placeId, position, time });
const campus = (placeId: string, position: number, time: string | null = null): RunStop => ({ kind: 'campus', placeId, name: placeId, position, time });
const run = (id: string, leg: Run['leg'], stops: RunStop[]): Run => ({ id, name: id, leg, weekdays: null, active: true, stops });

const m1 = run('Morning 1', 'morning', [stop('G-10', 1, '07:10'), stop('G-11', 2, '07:18'), stop('F-10', 3, '07:26'), campus('NUST', 4), campus('FAST', 5)]);
const m2 = run('Morning 2', 'morning', [stop('G-10', 1, '09:30'), campus('NUST', 2)]);
const early = run('Morning 1b', 'morning', [stop('Saddar', 1, '07:30'), campus('NUST', 2)]);
const r1 = run('Return 1', 'evening', [campus('NUST', 1, '15:30'), campus('FAST', 2, '15:40'), stop('F-10', 3, null), stop('G-11', 4, null)]);

const van = (id: string, seats: number): Van => ({ id, number: id, seats, driverId: `driver-${id}`, driverName: `Driver ${id}` });

describe('timetable', () => {
  it('starts at the first stop in the morning and the first gate on a return', () => {
    expect(runStart(m1)).toBe('07:10');
    expect(runStart(r1)).toBe('15:30');
  });

  it('accepts a good run and names what is missing in a bad one', () => {
    expect(runProblems(m1)).toEqual([]);
    expect(runProblems(r1)).toEqual([]);
    expect(runProblems(run('x', 'morning', [stop('G-10', 1, '07:20'), stop('G-11', 2, '07:10')]))).toEqual([
      'Add at least one campus.',
      'G-11 comes after G-10, so its time must be later.',
    ]);
    expect(runProblems(run('x', 'evening', [campus('NUST', 1, null), stop('G-10', 2, null)]))).toEqual(['Set a time for NUST.']);
  });

  it('knows which weekdays a run goes', () => {
    expect(runsOn({ active: true, weekdays: null }, 7)).toBe(true);
    expect(runsOn({ active: true, weekdays: [1, 2, 3] }, 5)).toBe(false);
    expect(runsOn({ active: false, weekdays: null }, 1)).toBe(false);
  });
});

describe('runDemand', () => {
  it('counts riders per stop, keeps empty stops, and flags riders the run no longer serves', () => {
    const demand = runDemand(m1, [
      { studentId: 'a', runId: m1.id, stopId: 'G-10', campusId: 'NUST' },
      { studentId: 'b', runId: m1.id, stopId: 'G-10', campusId: 'FAST' },
      { studentId: 'c', runId: m1.id, stopId: 'I-8', campusId: 'NUST' },
      { studentId: 'd', runId: m2.id, stopId: 'G-10', campusId: 'NUST' },
    ]);
    expect(demand.riders).toBe(3);
    expect(demand.stops.map((item) => [item.name, item.riders])).toEqual([['G-10', 2], ['G-11', 0], ['F-10', 0]]);
    expect(demand.strays).toEqual(['c']);
  });
});

describe('choosing vans', () => {
  const vans = [van('EE-07', 14), van('EE-12', 28), van('EE-21', 18)];
  const numbers = (picks: ReturnType<typeof suggestVans>) => picks.map((pick) => pick.vans.map((item) => item.number));

  it('uses the smallest van that holds everyone', () => {
    expect(numbers(suggestVans([m1], new Map([[m1.id, 15]]), vans))).toEqual([['EE-21']]);
  });

  it('reuses a van for a later run, but never for two at once', () => {
    const picks = suggestVans([m1, early, m2, r1], new Map([[m1.id, 24], [early.id, 20], [m2.id, 19], [r1.id, 25]]), vans);
    expect(numbers(picks)).toEqual([['EE-12'], ['EE-21', 'EE-07'], ['EE-12'], ['EE-12']]);
    expect(picks.every((pick) => pick.short === 0)).toBe(true);
  });

  it('adds a second van when one is not enough, and says how many are still without a seat', () => {
    expect(numbers(suggestVans([m1], new Map([[m1.id, 40]]), vans))).toEqual([['EE-12', 'EE-07']]);
    expect(suggestVans([m1], new Map([[m1.id, 70]]), vans)[0].short).toBe(10);
  });

  it('gives no van to a run nobody picked', () => {
    expect(numbers(suggestVans([m1], new Map(), vans))).toEqual([[]]);
  });

  it('spots a van or a driver in two places', () => {
    expect(runsOverlap(m1, early)).toBe(true);
    expect(runsOverlap(m1, m2)).toBe(false);
    const shared = { ...van('EE-30', 14), driverId: 'driver-EE-12', driverName: 'Imran' };
    expect(vanClashes([m1, early, m2], [{ runId: m1.id, van: vans[1] }, { runId: early.id, van: vans[1] }, { runId: m2.id, van: vans[1] }])).toEqual([
      'EE-12 is on Morning 1 and Morning 1b at the same time.',
    ]);
    expect(vanClashes([m1, early], [{ runId: m1.id, van: vans[1] }, { runId: early.id, van: shared }])).toEqual(['Driver EE-12 is on Morning 1 and Morning 1b at the same time.']);
    expect(vanClashes([m1], [{ runId: m1.id, van: vans[0] }, { runId: m1.id, van: vans[0] }])).toEqual(['EE-07 is twice on Morning 1.']);
  });
});
