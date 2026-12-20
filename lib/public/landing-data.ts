import 'server-only';

import { cacheLife } from 'next/cache';
import { pickupTimesByRoute, type PickupTimes, type TimeOptionRow } from './pickup-times';
import { linksOf, servesCampus } from '@/lib/sectors';
import { shownStop } from '@/lib/stops';

export type LiveRoute = {
  id: string;
  name: string;
  price: number;
  /** null = capacity not tracked for this route. */
  seatsLeft: number | null;
  /** The office's pickup and return times for this route; null until the office sets them. */
  times?: PickupTimes | null;
};

/** A named stop on a route (public pickup_points table). */
export type PickupStop = { name: string; routeId: string };

export type LandingData = {
  routes: LiveRoute[];
  routesAvailable: boolean;
  pickupZones: string[];
  /** Stops per route; empty when the table is unavailable. */
  pickupStops: PickupStop[];
  institutions: string[];
};

// Shown when the database is unreachable or a table is still empty.
const FALLBACK_PICKUP_ZONES = [
  'Hassan Abdal',
  'Wah Cantt (Br 1–3)',
  'Gudwal / 26 Area',
  'Kohistan Enclave',
  'Wah Model Town',
  'New City Phase II',
  'GT Road / Taxila',
  'B-17 MultiGardens',
  'D-17 Society',
  'E-16 / Tarnol / G-15',
];

const FALLBACK_INSTITUTIONS = [
  'Air University',
  'Bahria University',
  'NUST',
  'FAST-NUCES',
  'National Defence University',
];

async function rest<T>(path: string, init?: RequestInit): Promise<T | null> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  try {
    const res = await fetch(`${url}/rest/v1/${path}`, {
      ...init,
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
        ...init?.headers,
      },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

/** Public, aggregate-only data for the landing page. Never personal data. */
export async function getLandingData(): Promise<LandingData> {
  'use cache';
  cacheLife('minutes');

  const [routes, availability, zones, groups, points, timeOptions, places, sectorLinks, homeRoutes] = await Promise.all([
    rest<{ id: string; name: string; price: number }[]>(
      'routes?select=id,name,price&order=price.asc,name.asc',
    ),
    rest<{ route_id: string; seats_left: number | null }[]>(
      'rpc/route_availability',
      { method: 'POST', body: '{}' },
    ),
    rest<{ name: string }[]>(
      'pickup_zones?select=name&active=eq.true&order=sort_order.asc,name.asc',
    ),
    rest<{ id: string; university: string }[]>(
      'departure_groups?select=id,university&active=eq.true&order=university.asc',
    ),
    rest<{ name: string; route_id: string | null; home_route_id?: string | null; active?: boolean }[]>(
      'pickup_points?select=*&order=name.asc',
    ),
    // The office's time list (public: the same list riders pick from).
    rest<TimeOptionRow[]>(
      'time_options?select=kind,time_value,group_id&active=eq.true&order=time_value.asc',
    ),
    // Home routes and the sectors they go to; nothing before that update.
    rest<{ id: string; sector_id: string | null }[]>('routes?select=id,sector_id&sector_id=not.is.null'),
    rest<{ home_route_id: string; sector_id: string }[]>('home_route_sectors?select=home_route_id,sector_id'),
    rest<{ id: string; name: string }[]>('home_routes?select=id,name&active=eq.true'),
  ]);
  const routeRows = Array.isArray(routes) ? routes : [];
  const list = <T,>(rows: T[] | null) => (Array.isArray(rows) ? rows : []);
  const links = linksOf(list(places), list(sectorLinks), list(homeRoutes));
  const timesByRoute = pickupTimesByRoute(
    routeRows,
    Array.isArray(timeOptions) ? timeOptions : [],
    Array.isArray(groups) ? groups : [],
  );

  const seatsByRoute = new Map(
    (Array.isArray(availability) ? availability : []).map((row) => [
      row.route_id,
      row.seats_left,
    ]),
  );

  const institutions = Array.isArray(groups)
    ? [...new Set(groups.map((g) => g.university.trim()).filter(Boolean))]
    : [];
  const pickupZones = Array.isArray(zones)
    ? zones.map((z) => z.name.trim()).filter(Boolean)
    : [];

  return {
    routesAvailable: Array.isArray(routes),
    routes: routeRows.map((route) => ({
      id: route.id,
      name: route.name,
      price: Number(route.price) || 0,
      seatsLeft: seatsByRoute.get(route.id) ?? null,
      times: timesByRoute[route.id] ?? null,
    })),
    pickupZones: pickupZones.length ? pickupZones : FALLBACK_PICKUP_ZONES,
    pickupStops: (Array.isArray(points) ? points : [])
      .filter((p) => Boolean(p.name?.trim() && shownStop(p)))
      .flatMap((p) => routeRows.filter((route) => servesCampus(p, route.id, links)).map((route) => ({ name: p.name.trim(), routeId: route.id }))),
    institutions: institutions.length ? institutions : FALLBACK_INSTITUTIONS,
  };
}
