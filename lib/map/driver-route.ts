import type { Point } from '@/lib/live-van';
import type { Place, Shift } from '@/lib/driver/trip-flow';
import { baseScale, KX, REGION, sector, type MapView, type XY } from '@/lib/map/fleet-map';
import { campusOf } from '@/lib/map/places';

/**
 * Where a shift's stops go on the driver's map. The office's own pin comes
 * first; without one, the sector or area in the stop's name is good enough to
 * draw it (never to navigate: that button uses the name itself).
 */

const at = (lat: number, lng: number): Point => ({ lat, lng });
/** Places outside the sector grid, roughly. Longer names first. */
const KNOWN: [RegExp, Point][] = [
  [/barrier|wah\b|wah cantt/i, at(33.778, 72.738)],
  [/taxila/i, at(33.742, 72.812)],
  [/\bb-?17\b|multi ?gardens?/i, at(33.692, 72.828)],
  [/tarnol/i, at(33.648, 72.906)],
  [/faizabad/i, at(33.665, 73.086)],
  [/chaklala/i, at(33.59, 73.083)],
  [/saddar/i, at(33.597, 73.048)],
];
const ROWS: Record<string, number> = { e: 2, f: 1, g: 0, h: -1, i: -2 };

/** The middle of the sector a name mentions: "G-11 Markaz" → G-11. */
export function sectorOf(name: string): Point | null {
  const match = /\b([e-i])-?\s?(\d{1,2})\b/i.exec(name);
  const column = Number(match?.[2]);
  if (!match || column < 5 || column > 16) return null;
  return sector(column, ROWS[match[1].toLowerCase()]);
}

export function placeSpot(place: Pick<Place, 'kind' | 'name' | 'lat' | 'lng'>): Point | null {
  if (place.lat !== null && place.lng !== null) return at(place.lat, place.lng);
  if (place.kind === 'campus') return campusOf(place.name) ?? sectorOf(place.name);
  return sectorOf(place.name) ?? KNOWN.find(([pattern]) => pattern.test(place.name))?.[1] ?? null;
}

export type Spot = { place: Place; point: Point; /** Drawn between its neighbours: its name says nothing about where it is. */ guessed: boolean };

/** Every place with a point. One we can't locate sits between the ones around it, so the order still shows. */
export function routeSpots(shift: Pick<Shift, 'places'>): Spot[] {
  const points = shift.places.map(placeSpot);
  return shift.places.flatMap((place, index): Spot[] => {
    const own = points[index];
    if (own) return [{ place, point: own, guessed: false }];
    const before = points.slice(0, index).findLastIndex(Boolean);
    const after = points.findIndex((point, i) => i > index && point !== null);
    if (before < 0 || after < 0) return [];
    const [a, b] = [points[before]!, points[after]!];
    const t = (index - before) / (after - before);
    return [{ place, point: at(a.lat + (b.lat - a.lat) * t, a.lng + (b.lng - a.lng) * t), guessed: true }];
  });
}

/* ---------- the view ---------- */

export type Pads = { top: number; right: number; bottom: number; left: number };
export const CLOSEST = 14;

/** The closest view with every point inside the part of the screen that isn't covered by buttons or the sheet. */
export function fitInside(points: Point[], width: number, height: number, pads: Pads, closest = CLOSEST): MapView {
  const all = points.length ? points : [at(REGION.south, REGION.west), at(REGION.north, REGION.east)];
  const lats = all.map((point) => point.lat);
  const lngs = all.map((point) => point.lng);
  const spanX = Math.max(0.004, (Math.max(...lngs) - Math.min(...lngs)) * KX);
  const spanY = Math.max(0.004, Math.max(...lats) - Math.min(...lats));
  const roomX = Math.max(60, width - pads.left - pads.right);
  const roomY = Math.max(60, height - pads.top - pads.bottom);
  const base = baseScale(width, height);
  const zoom = Math.min(closest, Math.max(0.6, Math.min(roomX / spanX, roomY / spanY) / base));
  const scale = base * zoom;
  // The free part's middle is not the screen's middle.
  const offX = (pads.left - pads.right) / 2;
  const offY = (pads.top - pads.bottom) / 2;
  return {
    zoom,
    centre: {
      lat: (Math.min(...lats) + Math.max(...lats)) / 2 + offY / scale,
      lng: (Math.min(...lngs) + Math.max(...lngs)) / 2 - offX / (KX * scale),
    },
  };
}

/* ---------- the streets ---------- */

/** Which sector blocks to draw: columns 6 to 13, rows I to F. */
const BLOCKS = [6, 7, 8, 9, 10, 11, 12, 13].flatMap((column) => [-2, -1, 0, 1].map((row) => ({ column, row }))).concat([8, 9, 10, 11].map((column) => ({ column, row: 2 })));
const LETTER = ['I', 'H', 'G', 'F', 'E'];

/** The sector's name and a few streets and a green inside it, for the close-up look. */
export const SECTORS = BLOCKS.map(({ column, row }) => {
  const inside = (c: number, r: number) => sector(column + c, row + r);
  const box = (c: number, r: number, w: number, h: number) => [inside(c - w, r - h), inside(c + w, r - h), inside(c + w, r + h), inside(c - w, r + h)];
  return {
    name: `${LETTER[row + 2]}-${column}`,
    middle: inside(0, 0),
    green: box(0, 0, 0.11, 0.13),
    streets: [
      ...[-0.36, -0.22, 0.22, 0.36].map((c) => [inside(c, -0.42), inside(c, 0.42)]),
      ...[-0.34, -0.2, 0.2, 0.34].map((r) => [inside(-0.42, r), inside(0.42, r)]),
      [...box(0, 0, 0.16, 0.17), inside(-0.16, -0.17)],
    ],
  };
});

/** The longest stretch of a road that is on screen, for its name: the middle and the angle (never upside down). */
export function nameSpot(points: XY[], width: number, top: number, bottom: number) {
  let best: { x: number; y: number; angle: number; length: number } | null = null;
  for (let i = 1; i < points.length; i += 1) {
    const [a, b] = [points[i - 1], points[i]];
    const [dx, dy] = [b.x - a.x, b.y - a.y];
    // Cut the stretch at the screen's edges.
    let [from, to] = [0, 1];
    for (const [step, low, high] of [[dx, -a.x, width - a.x], [dy, top - a.y, bottom - a.y]]) {
      if (step === 0) {
        if (low > 0 || high < 0) to = -1;
        continue;
      }
      const [t1, t2] = [low / step, high / step].sort((x, y) => x - y);
      from = Math.max(from, t1);
      to = Math.min(to, t2);
    }
    const length = (to - from) * Math.hypot(dx, dy);
    if (to <= from || length <= (best?.length ?? 0)) continue;
    const middle = (from + to) / 2;
    let angle = (Math.atan2(dy, dx) * 180) / Math.PI;
    if (angle > 90) angle -= 180;
    if (angle < -90) angle += 180;
    best = { x: a.x + dx * middle, y: a.y + dy * middle, angle, length };
  }
  return best;
}

/* ---------- leaving a place ---------- */

/** Metres within which the van is "at" a place, and beyond which it has left. Campuses are big, and their point is rough. */
export const NEAR = { stop: { in: 150, out: 450 }, campus: { in: 700, out: 1300 } } as const;

/**
 * Whether a place can tell the app that the van has left it: the office's own
 * pin for a stop, a campus we know. Never a sector's middle, which can be a
 * kilometre from the real stop.
 */
export const exactSpot = (place: Place): Point | null => (place.kind === 'campus' || (place.lat !== null && place.lng !== null) ? placeSpot(place) : null);
