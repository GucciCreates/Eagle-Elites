import { describe, expect, it } from 'vitest';
import { extendTrail, projectTrail } from '@/lib/student/trail-map';

describe('projectTrail', () => {
  it('returns null with nothing to draw', () => {
    expect(projectTrail({ trail: [], van: null, stop: null, width: 300, height: 120 })).toBeNull();
  });

  it('keeps every point inside the padded box, north up', () => {
    const out = projectTrail({
      trail: [
        { lat: 33.66, lng: 73.02 },
        { lat: 33.665, lng: 73.025 },
      ],
      van: { lat: 33.67, lng: 73.03 },
      stop: { lat: 33.684, lng: 73.048 },
      width: 300,
      height: 120,
      pad: 10,
    })!;
    for (const p of [...out.trail, out.van!, out.stop!]) {
      expect(p.x).toBeGreaterThanOrEqual(10);
      expect(p.x).toBeLessThanOrEqual(290);
      expect(p.y).toBeGreaterThanOrEqual(10);
      expect(p.y).toBeLessThanOrEqual(110);
    }
    // The stop is north-east of the van: further right, higher up.
    expect(out.stop!.x).toBeGreaterThan(out.van!.x);
    expect(out.stop!.y).toBeLessThan(out.van!.y);
  });

  it('centres a lone van instead of dividing by zero', () => {
    const out = projectTrail({ trail: [], van: { lat: 33.67, lng: 73.03 }, stop: null, width: 200, height: 100 })!;
    expect(out.van).toEqual({ x: 100, y: 50 });
  });
});

describe('extendTrail', () => {
  it('skips tiny moves and keeps the newest points', () => {
    const start = [{ lat: 33.67, lng: 73.03 }];
    expect(extendTrail(start, { lat: 33.67001, lng: 73.03001 })).toBe(start);
    const grown = extendTrail(start, { lat: 33.671, lng: 73.031 });
    expect(grown).toHaveLength(2);
    let long = start;
    for (let i = 1; i <= 30; i++) long = extendTrail(long, { lat: 33.67 + i * 0.001, lng: 73.03 }, 5);
    expect(long).toHaveLength(5);
    expect(long[4].lat).toBeCloseTo(33.7);
  });
});
