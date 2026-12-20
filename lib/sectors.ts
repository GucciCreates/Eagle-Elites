import type { SupabaseClient } from '@supabase/supabase-js';
import { shownStop } from './stops';

/**
 * Which stops a campus's students can use: its own list, and every stop of the
 * home routes whose vans go to the campus's sector.
 */
export type StopLike = { route_id?: string | null; home_route_id?: string | null; active?: boolean | null };
export type SectorLinks = { sectorOf: Map<string, string | null>; routesTo: Map<string, Set<string>>; /** Home route → its name, to group stops in a list. */ names: Map<string, string> };

export const NO_LINKS: SectorLinks = { sectorOf: new Map(), routesTo: new Map(), names: new Map() };

/** Empty (so every campus keeps just its own stops) before the sector board's update. */
export async function fetchSectorLinks(supabase: SupabaseClient): Promise<SectorLinks> {
  const [places, links, homeRoutes] = await Promise.all([
    supabase.from('routes').select('id, sector_id').not('sector_id', 'is', null),
    supabase.from('home_route_sectors').select('home_route_id, sector_id'),
    supabase.from('home_routes').select('id, name').eq('active', true),
  ]);
  if (places.error || links.error || homeRoutes.error) return NO_LINKS;
  return linksOf((places.data ?? []) as Parameters<typeof linksOf>[0], (links.data ?? []) as Parameters<typeof linksOf>[1], (homeRoutes.data ?? []) as Parameters<typeof linksOf>[2]);
}

export function linksOf(places: { id: string; sector_id: string | null }[], links: { home_route_id: string; sector_id: string }[], homeRoutes: { id: string; name: string }[]): SectorLinks {
  const names = new Map(homeRoutes.map((route) => [route.id, route.name]));
  const routesTo = new Map<string, Set<string>>();
  for (const link of links) {
    if (names.has(link.home_route_id)) routesTo.set(link.sector_id, (routesTo.get(link.sector_id) ?? new Set()).add(link.home_route_id));
  }
  return { sectorOf: new Map(places.map((place) => [place.id, place.sector_id])), routesTo, names };
}

export function servesCampus(stop: StopLike, campusId: string | null | undefined, links: SectorLinks): boolean {
  if (!campusId) return false;
  if (stop.route_id === campusId) return true;
  const sector = links.sectorOf.get(campusId);
  return Boolean(stop.home_route_id && sector && links.routesTo.get(sector)?.has(stop.home_route_id));
}

/** The stops to offer at this campus; hidden ones are left out. */
export const stopsFor = <T extends StopLike>(campusId: string | null | undefined, stops: T[], links: SectorLinks): T[] => stops.filter((stop) => shownStop(stop) && servesCampus(stop, campusId, links));

/**
 * Stops in groups for a select: a home route's in road order under its name,
 * then the campus's own. One group without a title when there is only one kind.
 */
export function stopGroups<T extends StopLike & { name: string; home_route?: string | null; route_position?: number | null }>(stops: T[]): { title: string; stops: T[] }[] {
  const titles = [...new Set(stops.map((stop) => stop.home_route ?? ''))].sort((a, b) => Number(!a) - Number(!b) || a.localeCompare(b));
  return titles.map((title) => ({
    title: title || (titles.length > 1 ? 'Other stops' : ''),
    stops: stops.filter((stop) => (stop.home_route ?? '') === title).sort((a, b) => (title ? (a.route_position ?? 0) - (b.route_position ?? 0) : 0) || a.name.localeCompare(b.name)),
  }));
}

/** This campus's stops for a signed-in student, hidden ones included (they may still use one). */
export async function fetchCampusStops<T extends StopLike>(supabase: SupabaseClient, campusId: string | null): Promise<{ data: (T & { home_route: string | null })[] | null }> {
  const [stops, links] = await Promise.all([supabase.from('pickup_points').select('*').order('name'), campusId ? fetchSectorLinks(supabase) : NO_LINKS]);
  if (!stops.data) return { data: null };
  return { data: (stops.data as T[]).filter((stop) => !campusId || servesCampus(stop, campusId, links)).map((stop) => ({ ...stop, home_route: links.names.get(stop.home_route_id ?? '') ?? null })) };
}
