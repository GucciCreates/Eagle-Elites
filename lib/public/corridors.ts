import { routesToCampus } from './campus-routes';
import { normalizePlace, routeEnds } from './coverage';
import { institutionShortName } from './institutions';
import type { LiveRoute, PickupStop } from './landing-data';

/**
 * The corridors drawn on the home page's map. The drawing is fixed; whether we
 * really stop at each place, when, and with how many seats always comes from
 * the office's own stops and routes (`stopAnswer`), never from here.
 */
export type CorridorStop = {
  id: string;
  label: string;
  /** How the office's lists may write it, normalised (see normalizePlace). */
  match: string[];
};
export type Corridor = { id: 'a' | 'b' | 'c'; title: string; stops: CorridorStop[] };

export const CORRIDORS: Corridor[] = [
  {
    id: 'a',
    title: 'Wah Cantt & Taxila',
    stops: [
      { id: 'wah-cantt', label: 'Wah Cantt', match: ['wahcantt'] },
      { id: 'barrier-3', label: 'Barrier 3', match: ['barrier3', 'br3', 'br13'] },
      { id: 'taxila', label: 'Taxila', match: ['taxila'] },
      { id: 'b-17', label: 'B-17 Multi Gardens', match: ['b17'] },
    ],
  },
  {
    id: 'b',
    title: 'Islamabad sectors',
    stops: [
      { id: 'g-13', label: 'G-13', match: ['g13'] },
      { id: 'g-11', label: 'G-11 Markaz', match: ['g11'] },
      { id: 'f-11', label: 'F-11', match: ['f11'] },
      { id: 'e-11', label: 'E-11', match: ['e11'] },
    ],
  },
  {
    id: 'c',
    title: 'Rawalpindi / Bahria / DHA',
    stops: [
      { id: 'bahria-7', label: 'Bahria Ph 7', match: ['bahriatown', 'bahriaph'] },
      { id: 'dha-2', label: 'DHA 2', match: ['dha'] },
      { id: 'saddar', label: 'Saddar Rwp', match: ['saddar'] },
      { id: 'chaklala', label: 'Chaklala', match: ['chaklala'] },
    ],
  },
];

export const CORRIDOR_FILTERS: { id: string; label: string; stops: string[] | null }[] = [
  { id: 'all', label: 'All corridors', stops: null },
  { id: 'wah', label: 'Wah Cantt & Taxila', stops: ['wah-cantt', 'barrier-3', 'taxila'] },
  { id: 'b17', label: 'B-17 & GT Road', stops: ['taxila', 'b-17'] },
  { id: 'sectors', label: 'Islamabad sectors', stops: ['g-13', 'g-11', 'f-11', 'e-11'] },
  { id: 'pindi', label: 'Rawalpindi / Bahria / DHA', stops: ['bahria-7', 'dha-2', 'saddar', 'chaklala'] },
];

export type CampusHub = { name: string; label: string; area: string | null; route: LiveRoute | null };

const HUB_ORDER = ['NUST', 'FAST-NUCES', 'Air University', 'COMSATS', 'Bahria University'];
export const MAX_HUBS = 5;

/** The campuses we drive to, the map's five first, each with its first route. */
export function campusHubs(institutions: string[], routes: LiveRoute[]): CampusHub[] {
  const rank = (name: string) => {
    const at = HUB_ORDER.indexOf(institutionShortName(name));
    return at === -1 ? HUB_ORDER.length : at;
  };
  return [...institutions]
    .sort((a, b) => rank(a) - rank(b))
    .slice(0, MAX_HUBS)
    .map((name) => {
      const route = routesToCampus(name, routes)[0] ?? null;
      // "NUST University (H-12)" → "H-12"; "Air University (E-9 Campus)" → "E-9".
      const ends = route ? routeEnds(route.name) : null;
      const area = (ends?.to ?? ends?.from ?? '').match(/\(([^)]+)\)\s*$/)?.[1]?.replace(/\s*campus$/i, '') ?? null;
      return { name, label: institutionShortName(name), area, route };
    });
}

const hits = (stop: CorridorStop, name: string) => {
  const place = normalizePlace(name);
  return stop.match.some((text) => place.includes(text));
};

export type StopAnswer =
  /** We stop here on the way to this campus. `place` is the office's own name for the stop. */
  | { kind: 'covered'; hub: CampusHub; route: LiveRoute; place: string }
  /** Not on this campus's list. `other` is a campus we do reach from here. */
  | { kind: 'ask'; hub: CampusHub | null; other: CampusHub | null };

type Served = { zones: string[]; stops: PickupStop[]; hubs: CampusHub[] };

/** The office's name for this stop on a route: one of the route's own stops, or a pickup area all routes share. */
function servedAs(stop: CorridorStop, route: LiveRoute, { zones, stops }: Served) {
  return stops.find((point) => point.routeId === route.id && hits(stop, point.name))?.name ?? zones.find((zone) => hits(stop, zone)) ?? null;
}

/** What to say about a stop for the chosen campus, or the first campus it's served for when none is chosen. */
export function stopAnswer(stop: CorridorStop, chosen: CampusHub | null, served: Served): StopAnswer {
  const answers = served.hubs.flatMap((hub) => {
    const place = hub.route ? servedAs(stop, hub.route, served) : null;
    return hub.route && place ? [{ kind: 'covered' as const, hub, route: hub.route, place }] : [];
  });
  if (!chosen) return answers[0] ?? { kind: 'ask', hub: null, other: null };
  return answers.find((answer) => answer.hub.name === chosen.name) ?? { kind: 'ask', hub: chosen, other: answers[0]?.hub ?? null };
}
