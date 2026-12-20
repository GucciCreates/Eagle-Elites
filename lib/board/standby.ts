import type { BoardList, Busy, PoolVan, Rules } from './plan';

export type GeoPoint = { lat: number; lng: number };

/** Where a van or driver waits between shifts. */
export type StandbyPlace = {
  homeRouteId?: string | null;
  sectorId?: string | null;
  label?: string | null;
  lat?: number | null;
  lng?: number | null;
};

export type StandbyProximity = {
  /** 0 = right at the start, 1 = nearby route, 2 = known km/min distance, 3 = standby elsewhere, 4 = none set. */
  tier: number;
  km: number | null;
  minutes: number | null;
  placeLabel: string | null;
  /** True when the van is there because of an earlier trip that day rather than parked standby. */
  fromTrip: boolean;
};

const toRad = (deg: number) => (deg * Math.PI) / 180;

/** Straight-line distance in kilometres between two GPS points. */
export function haversineKm(a: GeoPoint, b: GeoPoint): number {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h = sinLat * sinLat + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  return 6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(Math.max(0, 1 - h)));
}

export function pointOf(place: Pick<StandbyPlace, 'lat' | 'lng'> | null | undefined): GeoPoint | null {
  if (!place || typeof place.lat !== 'number' || typeof place.lng !== 'number') return null;
  if (!Number.isFinite(place.lat) || !Number.isFinite(place.lng)) return null;
  return { lat: place.lat, lng: place.lng };
}

export function hasStandby(place: StandbyPlace | null | undefined): boolean {
  if (!place) return false;
  return Boolean(place.homeRouteId || place.sectorId || place.label?.trim() || pointOf(place));
}

/**
 * Resolves a van's standby place: explicit van standby first, then its usual
 * driver's standby, then any fallback (e.g. its home route / sector).
 */
export function resolveStandby(
  van: StandbyPlace | null | undefined,
  driver?: StandbyPlace | null,
  fallback?: StandbyPlace | null,
): StandbyPlace | null {
  if (hasStandby(van)) return { ...van, label: van?.label?.trim() || null };
  if (hasStandby(driver)) return { ...driver, label: driver?.label?.trim() || null };
  if (hasStandby(fallback)) return { ...fallback, label: fallback?.label?.trim() || null };
  return null;
}

/** Human-readable name for a standby location (for Van cards, Drivers, and dropdowns). */
export function standbyText(
  place: StandbyPlace | null | undefined,
  names: { homeRoute?: (id: string) => string | undefined; sector?: (id: string) => string | undefined },
): string | null {
  if (!place) return null;
  const area =
    (place.homeRouteId ? names.homeRoute?.(place.homeRouteId) : undefined) ??
    (place.sectorId ? names.sector?.(place.sectorId) : undefined) ??
    null;
  const note = place.label?.trim() || null;
  if (area && note && area.toLowerCase() !== note.toLowerCase()) return `${area} · ${note}`;
  return area ?? note ?? (pointOf(place) ? 'Pinned standby spot' : null);
}

const clock = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

/** Where a van is right before `list`: end of its latest earlier trip today, or its standby spot. */
function positionBefore(van: PoolVan, list: BoardList, busy: Busy[]): { place: StandbyPlace | null; explicit: boolean; fromTrip: boolean } {
  const start = clock(list.start ?? '00:00');
  const earlier = busy
    .filter((item) => (item.vanId === van.id || (van.driverId && item.driverId === van.driverId)) && item.list && item.to <= start)
    .sort((a, b) => b.to - a.to)[0];

  if (earlier?.list) {
    const prev = earlier.list;
    const place: StandbyPlace =
      prev.leg === 'morning'
        ? { sectorId: prev.sectorId, homeRouteId: null }
        : { homeRouteId: prev.homeRouteId, sectorId: null };
    return { place, explicit: true, fromTrip: true };
  }

  if (hasStandby(van.standby)) return { place: van.standby!, explicit: true, fromTrip: false };
  const fallback: StandbyPlace = { homeRouteId: van.homeRouteId, sectorId: van.sectorId };
  return { place: hasStandby(fallback) ? fallback : null, explicit: false, fromTrip: false };
}

/**
 * How close a free van is to the start of `list`.
 * Morning shifts start on `list.homeRouteId`; evening shifts start at `list.sectorId`.
 */
export function standbyProximity(van: PoolVan, list: BoardList, busy: Busy[], rules: Rules): StandbyProximity {
  const { place, explicit, fromTrip } = positionBefore(van, list, busy);
  if (!place) return { tier: 4, km: null, minutes: null, placeLabel: null, fromTrip: false };

  const placeLabel =
    standbyText(place, {
      homeRoute: (id) => rules.homeRouteName?.(id),
      sector: (id) => rules.sectorName?.(id),
    }) ??
    place.label?.trim() ??
    null;

  const vanPoint = pointOf(place) ?? rules.pointOf?.(place) ?? null;
  const targetPoint = list.originPoint ?? rules.targetPointOf?.(list) ?? null;
  const km = vanPoint && targetPoint ? haversineKm(vanPoint, targetPoint) : null;
  const minutes =
    list.leg === 'evening' && place.homeRouteId ? (rules.minutesToSector?.(place.homeRouteId, list.sectorId) ?? null) : null;

  if (list.leg === 'morning') {
    if (place.homeRouteId && place.homeRouteId === list.homeRouteId) {
      return { tier: 0, km, minutes: 0, placeLabel, fromTrip };
    }
    if (place.homeRouteId && rules.near(place.homeRouteId, list.homeRouteId)) {
      return { tier: 1, km, minutes, placeLabel, fromTrip };
    }
    if (km !== null) return { tier: 2, km, minutes, placeLabel, fromTrip };
    if (explicit) return { tier: 3, km: null, minutes, placeLabel, fromTrip };
    return { tier: 4, km: null, minutes: null, placeLabel: null, fromTrip: false };
  }

  // Evening: shift starts at the campus sector gate.
  if (place.sectorId && place.sectorId === list.sectorId) {
    return { tier: 0, km, minutes: 0, placeLabel, fromTrip };
  }
  if (place.homeRouteId && (place.homeRouteId === list.homeRouteId || rules.near(place.homeRouteId, list.homeRouteId))) {
    return { tier: 1, km, minutes, placeLabel, fromTrip };
  }
  if (km !== null || minutes !== null) {
    return { tier: 2, km, minutes, placeLabel, fromTrip };
  }
  if (explicit) return { tier: 3, km: null, minutes: null, placeLabel, fromTrip };
  return { tier: 4, km: null, minutes: null, placeLabel: null, fromTrip: false };
}

/**
 * Sorts candidate free vans closest first, preferring spare vans over borrowing
 * another route's van on ties, then smallest fitting seat capacity.
 */
export function compareByProximity(
  a: PoolVan,
  b: PoolVan,
  proxA: StandbyProximity,
  proxB: StandbyProximity,
  preferSpare = true,
): number {
  if (proxA.tier !== proxB.tier) return proxA.tier - proxB.tier;
  if (proxA.km !== null && proxB.km !== null && Math.abs(proxA.km - proxB.km) >= 0.25) {
    return proxA.km - proxB.km;
  }
  if (proxA.minutes !== null && proxB.minutes !== null && proxA.minutes !== proxB.minutes) {
    return proxA.minutes - proxB.minutes;
  }
  if (preferSpare) {
    const spareDiff = Number(Boolean(a.homeRouteId)) - Number(Boolean(b.homeRouteId));
    if (spareDiff !== 0) return spareDiff;
  }
  return a.seats - b.seats || a.number.localeCompare(b.number);
}

/** Concise explanation for the Board's amber suggestion box when standby drove the choice. */
export function standbyHint(prox: StandbyProximity): string | null {
  if (prox.tier >= 4) return null;
  if (prox.fromTrip && prox.tier === 0) {
    return prox.placeLabel ? `already at ${prox.placeLabel}` : 'already nearby from earlier shift';
  }
  const dist =
    prox.km !== null && prox.km >= 0.5
      ? `~${Math.round(prox.km)} km`
      : prox.minutes !== null && prox.minutes > 0
        ? `~${prox.minutes} min`
        : null;
  if (prox.placeLabel && dist) return `standby: ${prox.placeLabel}, ${dist}`;
  if (prox.placeLabel) return `standby: ${prox.placeLabel}`;
  if (dist) return `${dist} away`;
  return null;
}
