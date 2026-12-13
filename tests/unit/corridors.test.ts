import { describe, expect, it } from 'vitest';
import { campusHubs, CORRIDOR_FILTERS, CORRIDORS, stopAnswer } from '@/lib/public/corridors';
import { isPageChange } from '@/lib/ui/nav-progress';

const route = (id: string, name: string) => ({ id, name, price: 14000, seatsLeft: null });
const ROUTES = [route('air', 'Air University (E-9 Campus)'), route('nust', 'NUST University (H-12)')];
const HUBS = campusHubs(['Air University', 'NUST'], ROUTES);
const ZONES = ['Wah Cantt (Br1–Br3)', 'GT Road / Taxila', 'B-17 MultiGardens'];
const STOPS = [{ name: 'G-13', routeId: 'air' }, { name: 'Rawalpindi Saddar', routeId: 'air' }];
const served = { zones: ZONES, stops: STOPS, hubs: HUBS };
const stop = (id: string) => CORRIDORS.flatMap((corridor) => corridor.stops).find((item) => item.id === id)!;
const hub = (name: string) => HUBS.find((item) => item.name === name)!;

describe('corridor map', () => {
  it('lists only our own campuses, NUST first, with the area from the route name', () => {
    expect(HUBS.map(({ label, area, route: r }) => [label, area, r?.id])).toEqual([['NUST', 'H-12', 'nust'], ['Air University', 'E-9', 'air']]);
  });

  it('reads the office’s own names for a stop', () => {
    for (const [id, place] of [['wah-cantt', ZONES[0]], ['barrier-3', ZONES[0]], ['taxila', ZONES[1]], ['b-17', ZONES[2]]]) {
      expect(stopAnswer(stop(id), hub('NUST'), served)).toMatchObject({ kind: 'covered', place });
    }
    expect(stopAnswer(stop('saddar'), hub('Air University'), served)).toMatchObject({ kind: 'covered', place: 'Rawalpindi Saddar' });
  });

  it('never promises a stop the office has not listed for that campus', () => {
    expect(stopAnswer(stop('g-13'), hub('NUST'), served)).toMatchObject({ kind: 'ask', other: { name: 'Air University' } });
    expect(stopAnswer(stop('dha-2'), hub('NUST'), served)).toMatchObject({ kind: 'ask', other: null });
    expect(stopAnswer(stop('chaklala'), null, served)).toEqual({ kind: 'ask', hub: null, other: null });
  });

  it('with no campus chosen, uses the first one the stop is served for', () => {
    expect(stopAnswer(stop('g-13'), null, served)).toMatchObject({ kind: 'covered', hub: { name: 'Air University' } });
  });

  it('every filter names real stops, and every stop is under a filter', () => {
    const all = CORRIDORS.flatMap((corridor) => corridor.stops.map((item) => item.id));
    const filtered = CORRIDOR_FILTERS.flatMap((filter) => filter.stops ?? []);
    expect(new Set(filtered)).toEqual(new Set(all));
  });
});

describe('golden bar', () => {
  const here = { origin: 'https://x.test', pathname: '/' };
  it('shows only for another page on this site', () => {
    expect(isPageChange('/auth/login', here)).toBe(true);
    expect(isPageChange('https://x.test/demo?a=1', here)).toBe(true);
    for (const url of ['/#fares', '/?tab=2', 'https://wa.me/92', 'http://[']) expect(isPageChange(url, here)).toBe(false);
  });
});
