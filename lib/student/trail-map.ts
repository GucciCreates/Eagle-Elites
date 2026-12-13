import type { Point } from '@/lib/live-van';

export type XY = { x: number; y: number };

/** Smallest area the mini map shows (~450 m), so a parked van isn't zoomed to a dot. */
const MIN_SPAN_DEG = 0.004;

/**
 * Fits the van's recent trail, the van, the rider's stop and (when given) the
 * campus into a box of `width` × `height` (north up), keeping distances true
 * in both directions. Returns null when there's nothing to draw.
 */
export function projectTrail({
  trail,
  van,
  stop,
  campus = null,
  width,
  height,
  pad = 18,
}: {
  trail: Point[];
  van: Point | null;
  stop: Point | null;
  campus?: Point | null;
  width: number;
  height: number;
  pad?: number;
}): { trail: XY[]; van: XY | null; stop: XY | null; campus: XY | null } | null {
  const all = [...trail, ...(van ? [van] : []), ...(stop ? [stop] : []), ...(campus ? [campus] : [])];
  if (all.length === 0) return null;

  // Longitude degrees shrink with latitude; scale them so the map isn't squashed.
  const midLat = all.reduce((sum, p) => sum + p.lat, 0) / all.length;
  const kx = Math.cos((midLat * Math.PI) / 180);
  const xs = all.map((p) => p.lng * kx);
  const ys = all.map((p) => p.lat);
  let minX = Math.min(...xs);
  let maxX = Math.max(...xs);
  let minY = Math.min(...ys);
  let maxY = Math.max(...ys);
  const grow = (lo: number, hi: number) => {
    const extra = Math.max(0, MIN_SPAN_DEG - (hi - lo)) / 2;
    return [lo - extra, hi + extra];
  };
  [minX, maxX] = grow(minX, maxX);
  [minY, maxY] = grow(minY, maxY);

  const innerW = Math.max(1, width - pad * 2);
  const innerH = Math.max(1, height - pad * 2);
  const scale = Math.min(innerW / (maxX - minX), innerH / (maxY - minY));
  const offsetX = pad + (innerW - (maxX - minX) * scale) / 2;
  const offsetY = pad + (innerH - (maxY - minY) * scale) / 2;
  const at = (p: Point): XY => ({
    x: Math.round((offsetX + (p.lng * kx - minX) * scale) * 10) / 10,
    y: Math.round((offsetY + (maxY - p.lat) * scale) * 10) / 10,
  });

  return { trail: trail.map(at), van: van ? at(van) : null, stop: stop ? at(stop) : null, campus: campus ? at(campus) : null };
}

/** Adds a position to the trail if it moved (~15 m), keeping the last `max`. */
export function extendTrail(trail: Point[], next: Point, max = 24): Point[] {
  const last = trail[trail.length - 1];
  if (last && Math.abs(last.lat - next.lat) < 0.00013 && Math.abs(last.lng - next.lng) < 0.00013) return trail;
  return [...trail, next].slice(-max);
}
