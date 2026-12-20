import { describe, expect, it } from 'vitest';
import { canDoBoth, lateVans, pickOwn, planDay, seat, splitStops, suggestShift, vansAtStops, vansFromStops, type BoardList, type PoolVan, type VanPlan } from '@/lib/board/plan';

const van = (id: string, seats: number, home: string | null = null, sector: string | null = null): PoolVan => ({ id, number: id.toUpperCase(), seats, driverId: `d-${id}`, homeRouteId: home, sectorId: sector });
/** counts: students at each stop. */
const list = (route: string, counts: number[], over: Partial<BoardList> = {}): BoardList => ({
  runId: `${over.shiftId ?? 's1'}-${route}`, shiftId: 's1', leg: 'morning', sectorId: 'e9', homeRouteId: route, name: route, start: '07:00', gate: '08:00', minutes: 60,
  stops: counts.map((_, index) => ({ id: `${route}${index}`, name: `${route} stop ${index}`, time: `07:${10 + index * 5}` })),
  riders: counts.flatMap((count, index) => Array.from({ length: count }, (_, n) => ({ id: `${over.shiftId ?? 's1'}-${route}${index}-${n}`, name: `${route}${index} ${String(n).padStart(2, '0')}`, stopId: `${route}${index}` }))),
  ...over,
});
const none = { small: 0, near: () => false };
const close = { small: 5, near: () => true };
const suggest = (lists: BoardList[], pool: PoolVan[], rules = none, base: VanPlan[] | null = null, busy: Parameters<typeof suggestShift>[0]['busy'] = []) => suggestShift({ lists, pool, busy, base, rules });
const result = (plan: ReturnType<typeof suggest>, lists: BoardList[], pool: PoolVan[]) => {
  const seating = seat(plan.vans, lists, (id) => pool.find((item) => item.id === id)!.seats);
  return { taken: Object.fromEntries(seating.taken), short: [...seating.short.values()].reduce((a, b) => a + b, 0) };
};

describe('one shift', () => {
  it('gives each home route its own van, with nothing to approve', () => {
    const lists = [list('wah', [10, 5]), list('taxila', [12])];
    const pool = [van('v1', 17, 'wah'), van('v2', 17, 'taxila'), van('v3', 29)];
    const plan = suggest(lists, pool);
    expect(plan.fixes).toEqual([]);
    expect(result(plan, lists, pool)).toEqual({ taken: { v1: 15, v2: 12 }, short: 0 });
  });

  it('too many: a bigger vehicle first', () => {
    const lists = [list('wah', [15, 8])];
    const pool = [van('v1', 17, 'wah'), van('big', 29), van('v2', 17)];
    const plan = suggest(lists, pool);
    expect(plan.fixes.map((fix) => fix.kind)).toEqual(['bigger']);
    expect(plan.vans.map((item) => item.vanId)).toEqual(['big']);
  });

  it('then a second van, split by whole stops in one piece of the road', () => {
    const lists = [list('wah', [15, 8, 10])];
    const pool = [van('big', 29, 'wah'), van('v2', 17)];
    const plan = suggest(lists, pool);
    expect(plan.fixes.map((fix) => fix.kind)).toEqual(['second']);
    expect(result(plan, lists, pool).short).toBe(0);
    const stops = vansAtStops(plan.vans, lists[0]);
    expect([...stops.values()].every((vans) => vans.length === 1)).toBe(true);
  });

  it('then spare seats on a nearby home route, and only a nearby one', () => {
    const lists = [list('wah', [15, 6]), list('taxila', [8])];
    const pool = [van('v1', 17, 'wah'), van('v2', 17, 'taxila')];
    const plan = suggest(lists, pool, { small: 0, near: () => true });
    expect(plan.fixes.map((fix) => fix.kind)).toEqual(['spare']);
    expect(result(plan, lists, pool)).toEqual({ taken: { v1: 15, v2: 14 }, short: 0 });
    const far = suggest(lists, pool);
    expect(far.fixes.map((fix) => fix.kind)).toEqual(['none']);
    expect(result(far, lists, pool).short).toBe(4);
  });

  it('a few students join a nearby van; with no room there they keep their own', () => {
    const pool = [van('v1', 17, 'wah'), van('v2', 17, 'taxila')];
    const room = [list('wah', [12]), list('taxila', [3])];
    const plan = suggest(room, pool, close);
    expect(plan.fixes.map((fix) => fix.kind)).toEqual(['join']);
    expect(result(plan, room, pool)).toEqual({ taken: { v1: 15 }, short: 0 });
    const full = [list('wah', [16]), list('taxila', [3])];
    expect(suggest(full, pool, close).fixes).toEqual([]);
  });

  it('two small groups end up in one van, not swapped into each other', () => {
    const lists = [list('wah', [3]), list('taxila', [2])];
    const pool = [van('v1', 17, 'wah'), van('v2', 17, 'taxila')];
    const plan = suggest(lists, pool, close);
    expect(plan.vans).toHaveLength(1);
    expect(result(plan, lists, pool).short).toBe(0);
  });

  it('never uses a van kept for another sector, or one without a driver', () => {
    const lists = [list('wah', [4])];
    const pool = [van('v1', 17, 'wah', 'h12'), { ...van('v2', 17, 'wah'), driverId: null }];
    expect(suggest(lists, pool).fixes.map((fix) => fix.kind)).toEqual(['none']);
  });

  it('keeps what the office decided, and only deals with students left over', () => {
    const lists = [list('wah', [10, 10])];
    const pool = [van('v1', 17, 'wah'), van('v2', 17), van('big', 29)];
    const base: VanPlan[] = [{ vanId: 'v1', driverId: 'x', runId: 's1-wah', loads: [{ runId: 's1-wah', points: ['wah0'] }] }, { vanId: 'v2', driverId: 'y', runId: 's1-wah', loads: [{ runId: 's1-wah', points: ['wah1'] }] }];
    const plan = suggest(lists, pool, none, base);
    expect(plan.fixes).toEqual([]);
    expect(plan.vans).toEqual(base);
  });

  it('leaves a van on the road alone', () => {
    const lists = [list('wah', [20])];
    const pool = [van('v1', 17, 'wah'), van('big', 29)];
    const plan = suggest(lists, pool, none, [{ vanId: 'v1', driverId: 'd-v1', runId: 's1-wah', loads: [{ runId: 's1-wah', points: null }], started: true }]);
    expect(plan.vans.map((item) => item.vanId)).toEqual(['v1', 'big']);
    expect(result(plan, lists, pool).short).toBe(0);
  });
});

describe('vans doing several shifts', () => {
  const first = list('wah', [5]);
  it('needs time to drive back', () => {
    expect(canDoBoth(first, list('wah', [5], { shiftId: 's2', start: '08:30', gate: '09:30' }))).toBe(false);
    expect(canDoBoth(first, list('wah', [5], { shiftId: 's2', start: '09:15', gate: '10:15' }))).toBe(true);
  });
  it('a return that starts at the same gates needs no empty drive', () => {
    expect(canDoBoth(first, list('wah', [5], { shiftId: 's3', leg: 'evening', start: '08:20', gate: '08:20' }))).toBe(true);
  });
  it('two sectors at the same hour need two vans', () => {
    const other = list('wah', [5], { shiftId: 's2', sectorId: 'h12', runId: 's2-wah' });
    const pool = [van('v1', 17, 'wah'), van('v2', 17, 'wah', 'h12')];
    const own = pickOwn([first, other], pool, []);
    expect([own.get('s1-wah')?.vanId, own.get('s2-wah')?.vanId]).toEqual(['v1', 'v2']);
  });
  it('a spare van is promised once a day, and another route’s own van is not taken for a fix', () => {
    const a = { id: 's1', lists: [list('wah', [25])] };
    const b = { id: 's2', lists: [list('taxila', [20], { shiftId: 's2', sectorId: 'h12', runId: 's2-taxila' })] };
    const pool = [van('v1', 17, 'wah'), van('v2', 17, 'taxila'), van('big', 29)];
    const plans = planDay({ shifts: [a, b], pool, busy: [], decided: new Map(), rules: none });
    expect(plans.get('s1')!.vans.map((item) => item.vanId)).toEqual(['big']);
    // v1 was freed by the bigger vehicle, so it can help the other sector.
    expect(plans.get('s2')!.vans.map((item) => item.vanId).sort()).toEqual(['v1', 'v2']);
  });
  it('says who is late, and when they are ready', () => {
    const next = list('wah', [5], { shiftId: 's2', runId: 's2-wah', start: '08:30', gate: '09:30' });
    const plan = (item: BoardList): VanPlan => ({ vanId: 'v1', driverId: 'd', runId: item.runId, loads: [] });
    expect(lateVans([{ van: plan(first), list: first, number: 'EE-1', driver: 'A' }, { van: plan(next), list: next, number: 'EE-1', driver: 'A' }])[0].text).toContain('ready again at about 9:10 AM');
  });
});

describe('stops and vans', () => {
  it('goes to the editor and back unchanged', () => {
    const lists = [list('wah', [5, 5]), list('taxila', [2])];
    const vans: VanPlan[] = [
      { vanId: 'v1', driverId: 'd1', runId: 's1-wah', loads: [{ runId: 's1-wah', points: ['wah0'] }, { runId: 's1-taxila', points: null }] },
      { vanId: 'v2', driverId: 'd2', runId: 's1-wah', loads: [{ runId: 's1-wah', points: ['wah1'] }] },
    ];
    const choice = new Map(lists.map((item) => [item.runId, vansAtStops(vans, item)]));
    const back = vansFromStops(lists, choice, [van('v1', 17, 'wah'), van('v2', 17)], (id) => (id === 'v1' ? 'd1' : 'd2'));
    expect(back).toEqual(vans);
  });
  it('splits whole stops only', () => {
    expect(splitStops(list('wah', [10, 10, 10]), 20, 10)).toEqual({ first: ['wah0', 'wah1'], second: ['wah2'] });
    expect(splitStops(list('wah', [30]), 20, 10)).toBeNull();
  });
});
