import { describe, expect, it } from 'vitest';
import { clampView, fitView, MAX_ZOOM, MIN_ZOOM, panBy, placeLabels, projector, REGION } from '@/lib/map/fleet-map';
import { campusOf, CAMPUSES } from '@/lib/map/places';

const W = 700;
const H = 320;

describe('fleet map', () => {
  it('puts north up and east right, and shows the whole region when no van is out', () => {
    const view = fitView([], W, H);
    expect(view.zoom).toBe(1);
    const project = projector(view, W, H);
    const nw = project({ lat: REGION.north, lng: REGION.west });
    const se = project({ lat: REGION.south, lng: REGION.east });
    expect(nw.x).toBeLessThan(se.x);
    expect(nw.y).toBeLessThan(se.y);
    for (const corner of [nw, se]) {
      expect(corner.x).toBeGreaterThanOrEqual(-0.01);
      expect(corner.x).toBeLessThanOrEqual(W + 0.01);
      expect(corner.y).toBeGreaterThanOrEqual(-0.01);
      expect(corner.y).toBeLessThanOrEqual(H + 0.01);
    }
  });

  it('fits every van, and never zooms past the limit for one', () => {
    const vans = [{ lat: 33.65, lng: 72.98 }, { lat: 33.71, lng: 73.03 }];
    const project = projector(fitView(vans, W, H), W, H);
    for (const van of vans) {
      const { x, y } = project(van);
      expect(x).toBeGreaterThan(0);
      expect(x).toBeLessThan(W);
      expect(y).toBeGreaterThan(0);
      expect(y).toBeLessThan(H);
    }
    expect(fitView([vans[0]], W, H).zoom).toBeLessThanOrEqual(MAX_ZOOM);
  });

  it('follows a drag but stays inside the region', () => {
    const view = { centre: { lat: 33.68, lng: 73 }, zoom: 3 };
    const before = projector(view, W, H)({ lat: 33.69, lng: 73.01 });
    const after = projector(panBy(view, 20, -10, W, H), W, H)({ lat: 33.69, lng: 73.01 });
    expect(after.x - before.x).toBeCloseTo(20);
    expect(after.y - before.y).toBeCloseTo(-10);
    expect(panBy(view, 1e6, 0, W, H).centre.lng).toBe(REGION.west);
    expect(clampView({ ...view, zoom: 0.1 }).zoom).toBe(MIN_ZOOM);
  });

  it('keeps labels apart, drops one with no room, and always shows a van', () => {
    const label = (key: string, x: number, y: number) => ({ key, x, y, width: 60, height: 16 });
    const spots = placeLabels([label('a', 100, 100), label('b', 104, 100)], W, H);
    expect(spots.get('a')).toBe('below');
    expect(spots.get('b')).not.toBe('below');
    const tight = [label('van', 20, 10), label('campus', 22, 10)];
    expect(placeLabels(tight, 40, 20).size).toBe(0);
    expect([...placeLabels(tight, 40, 20, (key) => key === 'van').keys()]).toEqual(['van']);
  });
});

describe('campusOf', () => {
  it('places the campuses riders type in different ways', () => {
    expect(campusOf('NUST University (H-12)')?.key).toBe('nust');
    expect(campusOf('FAST-NUCES')?.key).toBe('fast');
    expect(campusOf('Air University')?.key).toBe('air');
    expect(campusOf('Bahria University (E-9)')?.key).toBe('bahria');
  });
  it('says nothing about a place it does not know, or a housing scheme', () => {
    expect(campusOf('Bahria Town')).toBeNull();
    expect(campusOf('PIMS Hospital')).toBeNull();
    expect(campusOf(null)).toBeNull();
  });
  it('keeps every campus on the map', () => {
    for (const campus of CAMPUSES) {
      expect(campus.lat).toBeGreaterThan(REGION.south);
      expect(campus.lat).toBeLessThan(REGION.north);
      expect(campus.lng).toBeGreaterThan(REGION.west);
      expect(campus.lng).toBeLessThan(REGION.east);
    }
  });
});
