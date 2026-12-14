import type { Point } from '@/lib/live-van';

/**
 * The office's map of Islamabad, Rawalpindi and Wah Cantt, drawn by us: main
 * roads and areas at their approximate positions, so vans can be placed on it
 * at their real ones. No map service is asked, so it costs nothing and always
 * loads. Pure functions, unit tested.
 */

export type XY = { x: number; y: number };
export type MapView = { centre: Point; zoom: number };

/** What zoom 1 shows: Wah Cantt to COMSATS, Saddar to the Margalla Hills. */
export const REGION = { south: 33.565, north: 33.8, west: 72.71, east: 73.19 };
export const MIN_ZOOM = 1;
export const MAX_ZOOM = 10;

const MID: Point = { lat: (REGION.south + REGION.north) / 2, lng: (REGION.west + REGION.east) / 2 };
/** Longitude degrees are shorter than latitude ones here; without this the map is squashed. */
export const KX = Math.cos((MID.lat * Math.PI) / 180);

/** Pixels per degree of latitude at zoom 1, so the whole region fits. */
export const baseScale = (width: number, height: number) =>
  Math.min(Math.max(1, width) / ((REGION.east - REGION.west) * KX), Math.max(1, height) / (REGION.north - REGION.south));

export const clampZoom = (zoom: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));

/** Keeps the centre inside the region, so the map can't be dragged away. */
export function clampView(view: MapView): MapView {
  return {
    zoom: clampZoom(view.zoom),
    centre: {
      lat: Math.min(REGION.north, Math.max(REGION.south, view.centre.lat)),
      lng: Math.min(REGION.east, Math.max(REGION.west, view.centre.lng)),
    },
  };
}

/** Turns positions into pixels for a view, north up. */
export function projector(view: MapView, width: number, height: number) {
  const scale = baseScale(width, height) * view.zoom;
  return (point: Point): XY => ({
    x: width / 2 + (point.lng - view.centre.lng) * KX * scale,
    y: height / 2 - (point.lat - view.centre.lat) * scale,
  });
}

/** The view after dragging the map by so many pixels. */
export function panBy(view: MapView, dx: number, dy: number, width: number, height: number): MapView {
  const scale = baseScale(width, height) * view.zoom;
  return clampView({ zoom: view.zoom, centre: { lat: view.centre.lat + dy / scale, lng: view.centre.lng - dx / (KX * scale) } });
}

/** The closest view with every point in it (the whole region when there are none). */
export function fitView(points: Point[], width: number, height: number, pad = 56): MapView {
  if (points.length === 0) return { centre: MID, zoom: 1 };
  const lats = points.map((p) => p.lat);
  const lngs = points.map((p) => p.lng);
  const centre = { lat: (Math.min(...lats) + Math.max(...lats)) / 2, lng: (Math.min(...lngs) + Math.max(...lngs)) / 2 };
  const spanX = Math.max(0.02, (Math.max(...lngs) - Math.min(...lngs)) * KX);
  const spanY = Math.max(0.02, Math.max(...lats) - Math.min(...lats));
  const room = Math.min(Math.max(40, width - pad * 2) / spanX, Math.max(40, height - pad * 2) / spanY);
  return clampView({ centre, zoom: room / baseScale(width, height) });
}

/* --- Roads and areas ------------------------------------------------------ */

/**
 * Islamabad is a grid of 2 km sectors. This gives the position at a column
 * (the number: 12 in the west, 6 in the east) and row (0 = G, 1 = F, 2 = E,
 * -1 = H, -2 = I), measured from the middle of G-11.
 */
export const sector = (column: number, row: number): Point => ({
  lat: 33.669 + (11 - column) * 0.0098 + row * 0.01464,
  lng: 72.998 + (11 - column) * 0.0176 - row * 0.01178,
});

const at = (lat: number, lng: number): Point => ({ lat, lng });
const SADDAR = at(33.597, 73.048);
const FAIZABAD = at(33.665, 73.086);

export type Road = { name: string; main: boolean; points: Point[]; label?: string };
export const ROADS: Road[] = [
  {
    name: 'GT Road',
    label: 'GT Road',
    main: true,
    points: [at(33.82, 72.689), at(33.771, 72.751), at(33.745, 72.8), at(33.707, 72.855), at(33.65, 72.912), at(33.63, 72.96), at(33.612, 73.003), SADDAR, at(33.575, 73.075), at(33.545, 73.11)],
  },
  { name: 'Srinagar Highway', label: 'Srinagar Hwy', main: true, points: [at(33.604, 72.893), sector(14.4, -0.5), sector(7.5, -0.5), sector(5.4, -0.5)] },
  { name: 'Islamabad Expressway', label: 'Expressway', main: true, points: [sector(7.5, 2.1), sector(7.5, -0.5), FAIZABAD, at(33.63, 73.112), at(33.605, 73.132), at(33.545, 73.16)] },
  { name: 'Murree Road', label: 'Murree Rd', main: true, points: [SADDAR, at(33.611, 73.063), FAIZABAD, at(33.692, 73.112), at(33.738, 73.168), at(33.76, 73.21)] },
  { name: 'IJP Road', main: false, points: [FAIZABAD, sector(8.5, -2.5), sector(12.6, -2.5), at(33.612, 73.003)] },
  { name: 'Margalla Road', main: false, points: [sector(12.5, 1.5), sector(5.6, 1.5)] },
  { name: 'Jinnah Avenue', main: false, points: [sector(11.5, 0.5), sector(5.2, 0.5)] },
  { name: '7th Avenue', main: false, points: [sector(6.5, 1.5), sector(6.5, -0.5)] },
  { name: '9th Avenue', main: false, points: [sector(8.5, 1.5), sector(8.5, -2.5)] },
  { name: 'Park Road', main: false, points: [at(33.688, 73.108), at(33.668, 73.135), at(33.652, 73.157), at(33.632, 73.165)] },
  { name: 'Wah road', main: false, points: [at(33.771, 72.751), at(33.79, 72.735), at(33.805, 72.75)] },
];

/** The sector grid: short lines between numbers and letters. */
export const GRID: Point[][] = [
  ...[12.5, 11.5, 10.5, 9.5, 8.5, 7.5, 6.5, 5.5].map((column) => [sector(column, -2.5), sector(column, column < 7 ? 1.5 : 2.5)]),
  ...[-2.5, -1.5, -0.5, 0.5, 1.5].map((row) => [sector(12.5, row), sector(5.5, row)]),
  [sector(12.5, 2.5), sector(7.5, 2.5)],
];

export const HILLS: Point[] = [
  at(33.712, 72.925), at(33.718, 72.955), at(33.727, 72.985), at(33.742, 73.018), at(33.754, 73.055), at(33.764, 73.092), at(33.772, 73.13), at(33.79, 73.21), at(33.9, 73.21), at(33.9, 72.83), at(33.74, 72.86),
];
export const LAKE: Point[] = [at(33.712, 73.117), at(33.71, 73.13), at(33.7, 73.138), at(33.691, 73.131), at(33.692, 73.117), at(33.702, 73.112)];

/** Area names. Smaller ones show once there's room. */
export const AREAS: (Point & { name: string; big?: boolean })[] = [
  { name: 'Islamabad', ...sector(9, 0.2), big: true },
  { name: 'Rawalpindi', lat: 33.606, lng: 73.066, big: true },
  { name: 'Wah Cantt', lat: 33.778, lng: 72.738, big: true },
  { name: 'Taxila', lat: 33.742, lng: 72.812 },
  { name: 'Tarnol', lat: 33.648, lng: 72.906 },
  { name: 'Margalla Hills', lat: 33.765, lng: 73.03 },
  { name: 'Rawal Lake', lat: 33.7, lng: 73.125 },
];

/* --- Labels --------------------------------------------------------------- */

export type LabelSpot = 'below' | 'above' | 'right' | 'left';
export type Labelled = { key: string; x: number; y: number; width: number; height: number };
type Box = { x1: number; y1: number; x2: number; y2: number };

const GAP = 9;
/** The label's top-left corner for a spot beside its dot. */
export function labelCorner(item: Labelled, spot: LabelSpot): XY {
  if (spot === 'below') return { x: item.x - item.width / 2, y: item.y + GAP };
  if (spot === 'above') return { x: item.x - item.width / 2, y: item.y - GAP - item.height };
  if (spot === 'right') return { x: item.x + GAP, y: item.y - item.height / 2 };
  return { x: item.x - GAP - item.width, y: item.y - item.height / 2 };
}

const overlap = (a: Box, b: Box) => a.x1 < b.x2 && b.x1 < a.x2 && a.y1 < b.y2 && b.y1 < a.y2;

/**
 * Finds a free spot beside each dot, most important first. A label with no
 * free spot is left out, unless `must` says it always shows (then: below).
 */
export function placeLabels(items: Labelled[], width: number, height: number, must: (key: string) => boolean = () => false): Map<string, LabelSpot> {
  const taken: Box[] = items.map((item) => ({ x1: item.x - 5, y1: item.y - 5, x2: item.x + 5, y2: item.y + 5 }));
  const spots = new Map<string, LabelSpot>();
  items.forEach((item, index) => {
    const own = taken[index];
    const free = (['below', 'above', 'right', 'left'] as const).find((spot) => {
      const corner = labelCorner(item, spot);
      const box = { x1: corner.x, y1: corner.y, x2: corner.x + item.width, y2: corner.y + item.height };
      return box.x1 >= 2 && box.y1 >= 2 && box.x2 <= width - 2 && box.y2 <= height - 2 && !taken.some((other) => other !== own && overlap(box, other));
    });
    const spot = free ?? (must(item.key) ? 'below' : null);
    if (!spot) return;
    const corner = labelCorner(item, spot);
    taken.push({ x1: corner.x, y1: corner.y, x2: corner.x + item.width, y2: corner.y + item.height });
    spots.set(item.key, spot);
  });
  return spots;
}
