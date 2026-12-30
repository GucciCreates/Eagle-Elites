import { describe, expect, it } from 'vitest';
import { areasOf, linksOf, NO_LINKS, placeOf, servesCampus } from '@/lib/sectors';
import { shownStop, stopLabel } from '@/lib/stops';

const links = linksOf([{ id: 'air', sector_id: 'e9' }], [{ home_route_id: 'wah', sector_id: 'e9' }], [{ id: 'wah', name: 'Wah Route A', area: 'Wah Cantt' }, { id: 'tax', name: 'Taxila' }]);
const stop = (id: string, name: string, at: number, subsector: string | null = null, home = 'wah') => ({ id, name, subsector, home_route_id: home, route_position: at, ...placeOf({ home_route_id: home }, links) });

describe('subsectors', () => {
  it('groups stops by area, then subsector, in road order', () => {
    const areas = areasOf([stop('c', 'Qaiser Karyana', 3), stop('b', 'Main bazaar', 2, 'gadwal'), stop('a', 'School gate', 1, 'Gadwal'), stop('t', 'Chowk', 1, null, 'tax')]);
    expect(areas.map((area) => area.name)).toEqual(['Taxila', 'Wah Cantt']);
    expect(areas[1].subsectors.map((item) => [item.name, item.stops.map((one) => one.id)])).toEqual([['Gadwal', ['a', 'b']], ['Qaiser Karyana', ['c']]]);
  });

  it('puts a campus’s own stops last', () => {
    expect(areasOf([{ id: 'x', name: 'Saddar', route_id: 'air' }, stop('a', 'Gadwal', 1)]).map((area) => area.name)).toEqual(['Wah Cantt', 'Other stops']);
  });

  it('names a stop with its subsector only when they differ', () => {
    expect(stopLabel({ name: 'Main bazaar', subsector: 'Gadwal' })).toBe('Gadwal, Main bazaar');
    expect(stopLabel({ name: 'Gadwal', subsector: 'gadwal ' })).toBe('Gadwal');
    expect(stopLabel({ name: 'Gadwal' })).toBe('Gadwal');
  });

  it('leaves out only stops marked hidden (old databases have no mark)', () => {
    expect([{}, { active: true }, { active: false }].map(shownStop)).toEqual([true, true, false]);
  });
});

describe('a stop the office set for everyone', () => {
  it('suits every university, under its own area', () => {
    const shared = { name: 'Gadwal', route_id: null, home_route_id: null, area: ' Wah Cantt ' };
    expect(servesCampus(shared, 'air', NO_LINKS)).toBe(true);
    expect(servesCampus(shared, null, NO_LINKS)).toBe(false);
    expect(servesCampus({ ...shared, route_id: 'nust' }, 'air', NO_LINKS)).toBe(false);
    expect(placeOf(shared, NO_LINKS).area).toBe('Wah Cantt');
  });
});
