import { describe, expect, it } from 'vitest';
import { allowedTime, campusForRoute, onlyDepartment, routeForCampus } from '@/lib/onboarding/campus-choice';
import type { TimeOption } from '@/lib/time-options';

// The live route and campus names.
const ROUTES = ['Air University (E-9 Campus)', 'Air University South (H-11 Campus)', 'Bahria University (E-9)', 'NUST University (H-12)', 'FAST NUCES (H-11)', 'National Defence University (E-9)'].map((name, i) => ({ id: `r${i}`, name }));
const CAMPUSES = ['Air University', 'Bahria University', 'FAST-NUCES', 'National Defence University', 'NUST'];
const option = (time_value: string) => ({ id: time_value, kind: 'arrival', time_value, label: null, group_id: null, sort_order: 0, active: true }) as TimeOption;

describe('campus and route choice', () => {
  it('finds the campus for every live route', () => {
    expect(ROUTES.map((route) => campusForRoute(route, CAMPUSES))).toEqual(['Air University', 'Air University', 'Bahria University', 'NUST', 'FAST-NUCES', 'National Defence University']);
    expect(campusForRoute({ id: 'x', name: 'Wah Cantt → Islamabad' }, CAMPUSES)).toBe('');
  });

  it('picks the only route, leaves a real choice to the rider, and keeps one that already fits', () => {
    expect(routeForCampus('NUST', '', ROUTES)).toBe('r3');
    expect(routeForCampus('Air University', '', ROUTES)).toBe('');
    expect(routeForCampus('Air University', 'r1', ROUTES)).toBe('r1');
    expect(routeForCampus('NUST', 'r1', ROUTES)).toBe('r3');
    expect(routeForCampus('COMSATS', 'r1', ROUTES)).toBe('r1'); // no route names it: don't guess
  });

  it('skips the department question when there is only one', () => {
    const groups = [{ id: 'a', university: 'NUST' }, { id: 'b', university: 'FAST' }, { id: 'c', university: 'FAST' }];
    expect(onlyDepartment('NUST', groups)).toBe('a');
    expect(onlyDepartment('FAST', groups)).toBe('');
  });

  it('drops a saved time the campus does not offer', () => {
    expect(allowedTime('07:10:00', [option('07:10:00')])).toBe('07:10');
    expect(allowedTime('09:50', [option('07:10:00')])).toBe('');
    expect(allowedTime('09:50', [])).toBe('09:50'); // the office has set no times
  });
});
