/**
 * Live van location: distance, a rough arrival time and the "leave now" nudge.
 * Pure functions so they can be unit tested. The live map itself is in
 * components/map/google-map.tsx; the links here need no key and cost nothing.
 */

export type Point = { lat: number; lng: number };

/** Straight-line distance in km. */
export function distanceKm(a: Point, b: Point) {
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Roads are longer than a straight line; city traffic averages ~22 km/h. */
const ROAD_FACTOR = 1.35;
const CITY_KMH = 22;

/**
 * Rough minutes until the van reaches the stop. Uses the van's speed when it
 * is moving at a normal pace, otherwise the city average. Never below 1.
 */
export function etaMinutes(km: number, speedKmh?: number | null) {
  const speed = speedKmh && speedKmh >= 10 && speedKmh <= 90 ? (speedKmh + CITY_KMH) / 2 : CITY_KMH;
  return Math.max(1, Math.round(((km * ROAD_FACTOR) / speed) * 60));
}

/** About how far that is by road, e.g. "1.8 km" or "400 m". */
export function roadDistanceText(km: number) {
  const road = km * ROAD_FACTOR;
  return road < 1 ? `${Math.max(50, Math.round((road * 1000) / 50) * 50)} m` : `${road.toFixed(1)} km`;
}

export type LeaveAdvice = { tone: 'bad' | 'gold' | 'muted'; title: string; text: string; alert: boolean };

/**
 * Whether to leave for the stop yet, given the van's arrival estimate and
 * how long the student takes to walk there.
 */
export function leaveAdvice(eta: number, walkMinutes: number): LeaveAdvice {
  if (eta <= walkMinutes + 2) return { tone: 'bad', title: 'Leave now', text: `The van is about ${eta} min from your stop.`, alert: true };
  if (eta <= walkMinutes + 8) return { tone: 'gold', title: 'Get ready', text: `About ${eta} min away. Leave in ${eta - walkMinutes - 2} min.`, alert: false };
  return { tone: 'muted', title: 'Van on the way', text: `About ${eta} min from your stop.`, alert: false };
}

/** Seconds since the van's last update; "stale" after 3 minutes. */
export function freshness(updatedAt: string, nowMs: number) {
  const seconds = Math.max(0, Math.round((nowMs - Date.parse(updatedAt)) / 1000));
  return { seconds, stale: seconds > 180, label: seconds < 60 ? 'just now' : `${Math.round(seconds / 60)} min ago` };
}

const fixed = (value: number) => value.toFixed(5);

/** Opens Google Maps at a point: the app on a phone, the site on a computer. Free, no key. */
export function googleLink(point: Point) {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${fixed(point.lat)},${fixed(point.lng)}`)}`;
}

/** OpenStreetMap embed showing the van (marker) and, if known, the stop in view. */
export function osmEmbed(van: Point, stop?: Point | null) {
  const pad = 0.004;
  const lats = [van.lat, ...(stop ? [stop.lat] : [])];
  const lngs = [van.lng, ...(stop ? [stop.lng] : [])];
  const bbox = [Math.min(...lngs) - pad, Math.min(...lats) - pad, Math.max(...lngs) + pad, Math.max(...lats) + pad].map(fixed).join(',');
  return `https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${fixed(van.lat)},${fixed(van.lng)}`;
}

/**
 * Reads coordinates typed or pasted by staff: "33.6844, 73.0479", or a
 * Google Maps / OpenStreetMap link that contains them. Null if it can't.
 */
export function parseCoordinates(text: string): Point | null {
  const value = text.trim();
  if (!value) return null;
  const patterns = [
    /@(-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)/, // google .../@33.68,73.04,15z
    /[?&](?:q|query|ll)=(-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)/, // ?q=33.68,73.04
    /mlat=(-?\d{1,2}\.\d+)&mlon=(-?\d{1,3}\.\d+)/, // openstreetmap
    /^(-?\d{1,2}(?:\.\d+)?)\s*[,\s]\s*(-?\d{1,3}(?:\.\d+)?)$/, // 33.68, 73.04
  ];
  for (const pattern of patterns) {
    const match = pattern.exec(value);
    if (!match) continue;
    const lat = Number(match[1]);
    const lng = Number(match[2]);
    if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) return { lat, lng };
  }
  return null;
}

/** Driver side: send a new position only when it moved or time has passed. */
export function shouldSend(last: { point: Point; at: number } | null, next: Point, nowMs: number) {
  if (!last) return true;
  const movedKm = distanceKm(last.point, next);
  const elapsed = nowMs - last.at;
  return (movedKm >= 0.05 && elapsed >= 8_000) || elapsed >= 30_000;
}

/** A position a map can draw. A blank or broken one makes map services throw. */
export const isPlace = (point: Point | null | undefined): point is Point =>
  Boolean(point && Number.isFinite(point.lat) && Number.isFinite(point.lng) && Math.abs(point.lat) <= 90 && Math.abs(point.lng) <= 180 && (point.lat !== 0 || point.lng !== 0));

/** A phone that can't see the sky guesses from cell towers, sometimes a kilometre out. */
const GOOD_METRES = 150;
const ROUGH_METRES = 1000;
const ROUGH_AFTER_MS = 60_000;

export const goodReading = (accuracy: number | null) => accuracy === null || accuracy <= GOOD_METRES;

/** Whether riders should see this reading: a rough one only after a minute without a good one, a wild guess never. */
export function worthSharing(accuracy: number | null, lastGoodAt: number | null, nowMs: number) {
  if (goodReading(accuracy)) return true;
  return accuracy! <= ROUGH_METRES && (lastGoodAt === null || nowMs - lastGoodAt >= ROUGH_AFTER_MS);
}
