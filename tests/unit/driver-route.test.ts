import { describe, expect, it } from 'vitest';
import type { Place } from '@/lib/driver/trip-flow';
import { exactSpot, fitInside, nameSpot, placeSpot, routeSpots, sectorOf } from '@/lib/map/driver-route';
import { projector, sector } from '@/lib/map/fleet-map';

const stop = (name: string, lat: number | null = null, lng: number | null = null): Place => ({ key: name, kind: 'stop', name, time: null, lat, lng });
const campus = (name: string): Place => ({ key: name, kind: 'campus', name, time: null, lat: null, lng: null });

describe('the driver’s route on the map', () => {
  it('uses the office’s pin, else the sector or area in the name', () => {
    expect(placeSpot(stop('G-11 Markaz', 33.66, 72.99))).toEqual({ lat: 33.66, lng: 72.99 });
    expect(placeSpot(stop('G-11 Markaz, Pillar 42'))).toEqual(sector(11, 0));
    expect(sectorOf('i 8')).toEqual(sector(8, -2));
    expect(sectorOf('Pillar 42')).toBeNull();
    expect(placeSpot(stop('Rawalpindi Saddar'))).not.toBeNull();
    expect(placeSpot(campus('G-11 Markaz → NUST University (H-12)'))?.lat).toBeCloseTo(33.6425);
    expect(placeSpot(stop('Stop not set'))).toBeNull();
  });

  it('keeps the order when a stop can’t be placed', () => {
    const spots = routeSpots({ places: [stop('G-10'), stop('Near the bakery'), campus('NUST H-12')] });
    expect(spots.map((spot) => spot.guessed)).toEqual([false, true, false]);
    expect(spots[1].point.lat).toBeCloseTo((spots[0].point.lat + spots[2].point.lat) / 2);
    expect(routeSpots({ places: [stop('Near the bakery'), stop('G-10')] })).toHaveLength(1);
  });

  it('only a real pin or a known campus can tell that the van has left', () => {
    expect(exactSpot(stop('G-11 Markaz'))).toBeNull();
    expect(exactSpot(stop('G-11 Markaz', 33.66, 72.99))).not.toBeNull();
    expect(exactSpot(campus('NUST H-12'))).not.toBeNull();
    expect(exactSpot(campus('Campus'))).toBeNull();
  });

  it('fits the route between the buttons and the sheet', () => {
    const pads = { top: 130, right: 74, bottom: 420, left: 44 };
    const points = [sector(10, 0), sector(11, 0), sector(11, 1), { lat: 33.6425, lng: 72.9903 }];
    const project = projector(fitInside(points, 390, 780, pads), 390, 780);
    for (const point of points) {
      const { x, y } = project(point);
      expect(x).toBeGreaterThanOrEqual(43.9);
      expect(x).toBeLessThanOrEqual(316.1);
      expect(y).toBeGreaterThanOrEqual(129.9);
      expect(y).toBeLessThanOrEqual(360.1);
    }
  });

  it('puts a road’s name on the stretch that shows, the right way up', () => {
    const spot = nameSpot([{ x: 900, y: 50 }, { x: -500, y: 50 }], 400, 0, 100)!;
    expect([spot.x, spot.y, Math.round(spot.length)]).toEqual([200, 50, 400]);
    expect(Math.abs(spot.angle)).toBe(0);
    expect(nameSpot([{ x: 500, y: 0 }, { x: 600, y: 50 }], 400, 0, 100)).toBeNull();
  });
});
