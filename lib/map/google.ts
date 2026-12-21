import type { Point } from '@/lib/live-van';

/**
 * Loads Google Maps once, and only when a live map is about to be shown.
 * Every way it can fail (no key, no signal, a refused key, the monthly limit)
 * ends in a rejected promise or `onRefused`, so the page can keep its own
 * drawing. Google is never allowed to take a page down with it.
 *
 * Only what this app uses is typed here, to avoid a dependency.
 */

type LatLngBox = { north: number; south: number; east: number; west: number };
export type GListener = { remove(): void };
export type GMap = {
  fitBounds(box: LatLngBox, padding?: number): void;
  panTo(point: Point): void;
  getZoom(): number | undefined;
  setZoom(zoom: number): void;
  setOptions(options: Record<string, unknown>): void;
  addListener(name: string, run: () => void): GListener;
};
export type GOverlay = {
  setMap(map: GMap | null): void;
  getPanes(): { overlayMouseTarget: HTMLElement } | null;
  getProjection(): { fromLatLngToDivPixel(at: unknown): { x: number; y: number } | null } | null;
};
export type GoogleMaps = {
  Map: new (element: HTMLElement, options: Record<string, unknown>) => GMap;
  TrafficLayer: new () => { setMap(map: GMap | null): void };
  OverlayView: new () => GOverlay;
  LatLng: new (lat: number, lng: number) => unknown;
};

type GoogleWindow = Window & {
  google?: { maps?: { importLibrary?: (name: string) => Promise<Record<string, unknown>> } };
  __eeMapsReady?: () => void;
  gm_authFailure?: () => void;
};

const KEY = (process.env.NEXT_PUBLIC_GOOGLE_MAPS_KEY ?? '').trim();
/** Off until the office adds its key (README, "Google Maps"). */
export const hasGoogleKey = KEY !== '';

const WAIT_MS = 15_000;
let loading: Promise<GoogleMaps> | null = null;
let refused = false;
const listeners = new Set<() => void>();

/** Google refused the key or the limit is used up: asking again on this page won't help. */
export const isRefused = () => refused;
export function markRefused() {
  if (refused) return;
  refused = true;
  for (const run of [...listeners]) run();
}
export function onRefused(run: () => void) {
  listeners.add(run);
  return () => {
    listeners.delete(run);
  };
}

export function loadGoogleMaps(): Promise<GoogleMaps> {
  if (!hasGoogleKey || refused) return Promise.reject(new Error('Google Maps is off'));
  loading ??= fetchMaps().catch((error) => {
    loading = null; // a weak signal: the next try starts afresh
    throw error;
  });
  return loading;
}

function fetchMaps() {
  const page = window as unknown as GoogleWindow;
  // Google calls this by name when it refuses the key.
  page.gm_authFailure = markRefused;
  const library = async () => {
    const bring = page.google?.maps?.importLibrary;
    if (!bring) throw new Error('Google Maps did not start');
    const [core, maps] = await Promise.all([bring('core'), bring('maps')]);
    return { ...core, ...maps } as unknown as GoogleMaps;
  };
  // Another try after the script itself had arrived.
  if (page.google?.maps?.importLibrary) return inTime(library());

  const script = document.createElement('script');
  const arrived = new Promise<void>((resolve, reject) => {
    page.__eeMapsReady = resolve;
    script.onerror = () => reject(new Error('Google Maps could not be reached'));
  });
  script.async = true;
  script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(KEY)}&v=quarterly&loading=async&language=en&region=PK&callback=__eeMapsReady`;
  document.head.append(script);
  return inTime(arrived.then(library)).catch((error) => {
    script.remove();
    throw error;
  });
}

function inTime<T>(work: Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error('Google Maps took too long')), WAIT_MS);
    work.then(resolve, reject).finally(() => window.clearTimeout(timer));
  });
}

/** Smallest area a map opens on (about 700 m), so one parked van isn't a grey close-up. */
const MIN_SPAN = 0.007;

/** The box around some places, never smaller than a few streets. */
export function boxAround(points: Point[]): LatLngBox | null {
  if (!points.length) return null;
  const grow = (values: number[]) => {
    const [low, high] = [Math.min(...values), Math.max(...values)];
    const extra = Math.max(0, MIN_SPAN - (high - low)) / 2;
    return [low - extra, high + extra];
  };
  const [south, north] = grow(points.map((point) => point.lat));
  const [west, east] = grow(points.map((point) => point.lng));
  return { south, north, west, east };
}

/** Google's own colours are for daylight; these are for the dark screens. */
export const NIGHT = [
  { elementType: 'geometry', stylers: [{ color: '#1b2229' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#a9b4be' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#151b21' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#333d47' }] },
  { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#4a5662' }] },
  { featureType: 'poi', elementType: 'labels.icon', stylers: [{ visibility: 'off' }] },
  { featureType: 'poi.park', elementType: 'geometry', stylers: [{ color: '#1c2f28' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#12283a' }] },
];
