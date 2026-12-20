import { describe, expect, it } from 'vitest';
import { planDay, suggestShift, type BoardList, type PoolVan, type Rules } from '@/lib/board/plan';
import { haversineKm, resolveStandby, standbyText } from '@/lib/board/standby';

const van = (id: string, seats: number, over: Partial<PoolVan> = {}): PoolVan => ({
  id,
  number: id.toUpperCase(),
  seats,
  driverId: `d-${id}`,
  homeRouteId: null,
  sectorId: null,
  ...over,
});

const list = (route: string, counts: number[], over: Partial<BoardList> = {}): BoardList => ({
  runId: `${over.shiftId ?? 's1'}-${route}`,
  shiftId: 's1',
  leg: 'morning',
  sectorId: 'e9',
  homeRouteId: route,
  name: route,
  start: '07:00',
  gate: '08:00',
  minutes: 60,
  stops: counts.map((_, index) => ({ id: `${route}${index}`, name: `${route} stop ${index}`, time: `07:${10 + index * 5}` })),
  riders: counts.flatMap((count, index) =>
    Array.from({ length: count }, (_, n) => ({
      id: `${over.shiftId ?? 's1'}-${route}${index}-${n}`,
      name: `${route}${index} ${String(n).padStart(2, '0')}`,
      stopId: `${route}${index}`,
    })),
  ),
  ...over,
});

const rules: Rules = {
  small: 0,
  near: (a, b) => (a === 'wah' && b === 'taxila') || (a === 'taxila' && b === 'wah'),
  homeRouteName: (id) => ({ wah: 'Wah Route A', taxila: 'Taxila', b17: 'B-17', hassan: 'Hassan Abdal' }[id]),
  sectorName: (id) => ({ e9: 'E-9 / E-8 / F-8', h12: 'H-12 (NUST)' }[id]),
  minutesToSector: (route, sector) => (sector === 'e9' ? ({ b17: 25, taxila: 45, wah: 55, hassan: 75 }[route]) : undefined),
};

describe('Sector Board Version 3: standby locations and closest-van assignment', () => {
  it('picks the closest free van with enough seats when a morning shift overflows', () => {
    const lists = [list('wah', [15, 8, 10])]; // 33 riders; v-own has 29 seats -> needs 4+ seats
    const pool = [
      van('v-own', 29, { homeRouteId: 'wah' }),
      van('v-far', 17, { standby: { homeRouteId: 'b17' } }),
      van('v-close', 29, { standby: { homeRouteId: 'wah', label: 'Barrier 2' } }),
    ];
    const plan = suggestShift({ lists, pool, busy: [], base: null, rules });
    expect(plan.vans.map((item) => item.vanId)).toEqual(['v-own', 'v-close']);
    expect(plan.fixes[0].kind).toBe('second');
    expect(plan.fixes[0].text).toContain('V-CLOSE');
    expect(plan.fixes[0].text).toContain('Wah Route A · Barrier 2');
  });

  it('skips a closer van that does not have enough seats and picks the closest one that fits', () => {
    const lists = [list('wah', [20])]; // no own van; needs 20 seats
    const pool = [
      van('v-too-small', 14, { standby: { homeRouteId: 'wah' } }),
      van('v-nearby-fits', 29, { standby: { homeRouteId: 'taxila' } }),
      van('v-far-fits', 29, { standby: { homeRouteId: 'b17' } }),
    ];
    const plan = suggestShift({ lists, pool, busy: [], base: null, rules });
    expect(plan.vans.map((item) => item.vanId)).toEqual(['v-nearby-fits']);
    expect(plan.fixes[0].text).toContain('Taxila');
  });

  it('uses GPS distance when coordinates are available to choose the nearest standby van', () => {
    // Wah Cantt ~ (33.7715, 72.7511); Taxila ~ (33.7463, 72.8397) ~ 8.6 km; Islamabad F-10 ~ (33.6938, 73.0124) ~ 25.6 km
    const origin = { lat: 33.7715, lng: 72.7511 };
    const lists = [list('hassan', [22], { originPoint: origin })];
    const pool = [
      van('v-own', 17, { homeRouteId: 'hassan' }),
      van('v-isb', 29, { standby: { label: 'F-10 Markaz', lat: 33.6938, lng: 73.0124 } }),
      van('v-taxila', 29, { standby: { label: 'Taxila Chowk', lat: 33.7463, lng: 72.8397 } }),
    ];
    expect(haversineKm(origin, { lat: 33.7463, lng: 72.8397 })).toBeLessThan(haversineKm(origin, { lat: 33.6938, lng: 73.0124 }));
    const plan = suggestShift({ lists, pool, busy: [], base: null, rules });
    expect(plan.vans.map((item) => item.vanId)).toEqual(['v-taxila']);
    expect(plan.fixes[0].kind).toBe('bigger');
    expect(plan.fixes[0].text).toContain('Taxila Chowk');
    expect(plan.fixes[0].text).toContain('km');
  });

  it('for an evening departure, picks a van parked on standby at that campus sector first', () => {
    const evening = list('wah', [15], { leg: 'evening', start: '14:30', gate: '14:30' });
    const pool = [
      van('v-wah-standby', 17, { standby: { homeRouteId: 'wah' } }),
      van('v-e9-standby', 17, { standby: { sectorId: 'e9', label: 'E-9 Gate' } }),
    ];
    const plan = suggestShift({ lists: [evening], pool, busy: [], base: null, rules });
    expect(plan.vans.map((item) => item.vanId)).toEqual(['v-e9-standby']);
    expect(plan.fixes[0].text).toContain('E-9 / E-8 / F-8');
  });

  it('prefers a van that already finished a morning shift at the same sector for an evening overflow', () => {
    const morning = { id: 'm1', lists: [list('b17', [10], { shiftId: 'm1', leg: 'morning', sectorId: 'e9', start: '07:00', gate: '08:00', minutes: 25 })] };
    const evening = { id: 'e1', lists: [list('wah', [22], { shiftId: 'e1', leg: 'evening', sectorId: 'e9', start: '14:30', gate: '14:30', minutes: 55 })] };
    const pool = [
      van('v-wah', 17, { homeRouteId: 'wah' }),
      // v-b17 finishes morning shift m1 at sector e9 by 08:00, so it is already at e9 for 14:30!
      van('v-b17', 29, { homeRouteId: 'b17' }),
      van('v-far', 29, { standby: { homeRouteId: 'hassan' } }),
    ];
    const plans = planDay({ shifts: [morning, evening], pool, busy: [], decided: new Map(), rules });
    expect(plans.get('e1')!.vans.map((item) => item.vanId)).toEqual(['v-b17']);
    expect(plans.get('e1')!.fixes[0].text).toContain('already at E-9 / E-8 / F-8');
  });

  it('inherits the driver standby location when the van has no explicit standby set', () => {
    const resolved = resolveStandby(
      { homeRouteId: null, sectorId: null, label: null },
      { homeRouteId: 'taxila', label: 'Taxila Chowk' },
    );
    expect(resolved).toEqual({ homeRouteId: 'taxila', label: 'Taxila Chowk' });
    expect(standbyText(resolved, { homeRoute: rules.homeRouteName, sector: rules.sectorName })).toBe('Taxila · Taxila Chowk');
  });
});
