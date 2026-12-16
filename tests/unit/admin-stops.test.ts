import { describe, expect, it } from 'vitest';
import { areaProblem, deleteStopError, moveArea, stopProblem, stopUsage, usageLabel, type AreaRow, type StopRow } from '@/lib/admin/stops';
import { shownStop } from '@/lib/stops';

const stop = (id: string, name: string, route_id: string | null, active?: boolean): StopRow => ({ id, name, route_id, latitude: null, longitude: null, ...(active === undefined ? {} : { active }) });
const stops = [stop('a', 'G-11 Markaz', 'fast'), stop('b', 'G-11 Markaz', 'nust'), stop('c', 'Saddar', 'fast')];

describe('stopProblem', () => {
  it('needs a name and a campus', () => {
    expect(stopProblem({ id: null, name: '  ', routeId: 'fast' }, stops)).toMatch(/name/);
    expect(stopProblem({ id: null, name: 'F-10', routeId: '' }, stops)).toMatch(/campus/);
    expect(stopProblem({ id: null, name: 'x'.repeat(81), routeId: 'fast' }, stops)).toMatch(/80/);
  });
  it('refuses the same stop twice on one campus, ignoring case and spaces', () => {
    expect(stopProblem({ id: null, name: ' g-11 markaz ', routeId: 'fast' }, stops)).toBe('This campus already has “G-11 Markaz”.');
  });
  it('allows the same name on another campus, and saving a stop as itself', () => {
    expect(stopProblem({ id: null, name: 'Saddar', routeId: 'nust' }, stops)).toBe('');
    expect(stopProblem({ id: 'a', name: 'G-11 Markaz', routeId: 'fast' }, stops)).toBe('');
  });
  it('refuses moving a stop onto a campus that already has it', () => {
    expect(stopProblem({ id: 'a', name: 'G-11 Markaz', routeId: 'nust' }, stops)).toMatch(/already/);
  });
});

describe('stopUsage', () => {
  it('counts each rider once, and runs separately', () => {
    const use = stopUsage(
      [{ id: 's1', pickup_point_id: 'a' }, { id: 's2', pickup_point_id: null }],
      [{ student_id: 's1', pickup_point_id: 'a' }, { student_id: 's2', pickup_point_id: 'a' }, { student_id: 's2', pickup_point_id: 'c' }],
      [{ run_id: 'r1', pickup_point_id: 'a' }, { run_id: 'r1', pickup_point_id: 'a' }, { run_id: 'r2', pickup_point_id: 'b' }],
    );
    expect(use.get('a')).toEqual({ riders: 2, runs: 1 });
    expect(use.get('b')).toEqual({ riders: 0, runs: 1 });
    expect(use.get('c')).toEqual({ riders: 1, runs: 0 });
    expect(usageLabel(use.get('a'))).toBe('2 riders · 1 run');
    expect(usageLabel(use.get('c'))).toBe('1 rider');
    expect(usageLabel(undefined)).toBe('Not used yet');
  });
});

describe('areas', () => {
  const areas: AreaRow[] = [
    { id: 'x', name: 'B-17', sort_order: 10, active: true },
    { id: 'y', name: 'D-17', sort_order: 20, active: true },
    { id: 'z', name: 'E-11', sort_order: 20, active: false },
  ];
  it('moves an area and renumbers only what changed', () => {
    expect(moveArea(areas, 'z', -1)).toEqual([{ id: 'y', sort_order: 30 }]);
    expect(moveArea(areas, 'x', 1)).toEqual([{ id: 'y', sort_order: 10 }, { id: 'x', sort_order: 20 }, { id: 'z', sort_order: 30 }]);
  });
  it("won't move past either end", () => {
    expect(moveArea(areas, 'x', -1)).toEqual([]);
    expect(moveArea(areas, 'z', 1)).toEqual([]);
  });
  it('refuses empty and repeated names', () => {
    expect(areaProblem({ id: null, name: '' }, areas)).toMatch(/name/);
    expect(areaProblem({ id: null, name: 'b-17' }, areas)).toMatch(/already/);
    expect(areaProblem({ id: 'x', name: 'B-17' }, areas)).toBe('');
  });
});

describe('hidden stops', () => {
  it('only stops marked hidden are left out (old databases have no mark)', () => {
    expect(shownStop({})).toBe(true);
    expect(shownStop({ active: true })).toBe(true);
    expect(shownStop({ active: false })).toBe(false);
  });
  it('explains a refused delete in plain words', () => {
    expect(deleteStopError('Riders use this stop. Hide it instead of deleting it.')).toMatch(/Hide it instead/);
    expect(deleteStopError('update or delete on table "pickup_points" violates foreign key constraint')).toMatch(/A run uses/);
  });
});
