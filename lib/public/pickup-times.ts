import { normalizePlace } from './coverage';

/** The office's daily time list, as riders pick from it. "HH:MM", sorted. */
export type PickupTimes = { pickup: string[]; back: string[] };

/** A time_options row: kind 'arrival' = morning pickup, 'departure' = return. Null group = everyone. */
export type TimeOptionRow = { kind: string; time_value: string; group_id: string | null };
export type GroupRow = { id: string; university: string };

const hhmm = (value: string) => value.slice(0, 5);
const sorted = (values: Iterable<string>) => [...new Set(values)].sort();

/**
 * Which institution a route goes to, from its name: the longest institution
 * name found in it ("Air University South (H-11 Campus)" → "Air University").
 * Dashes and spaces are ignored, so "FAST NUCES" matches "FAST-NUCES".
 */
export function institutionForRoute(routeName: string, institutions: string[]) {
  const route = normalizePlace(routeName);
  return (
    institutions
      .filter((name) => normalizePlace(name) && route.includes(normalizePlace(name)))
      .sort((a, b) => normalizePlace(b).length - normalizePlace(a).length)[0] ?? null
  );
}

/**
 * The times each route's riders can pick: the office's general times plus
 * those set for the route's institution. Routes with no times at all are left
 * out, so the page shows nothing rather than an empty list.
 */
export function pickupTimesByRoute(
  routes: { id: string; name: string }[],
  options: TimeOptionRow[],
  groups: GroupRow[],
): Record<string, PickupTimes> {
  const universityOf = new Map(groups.map((g) => [g.id, g.university.trim()]));
  const institutions = [...new Set(universityOf.values())];
  const result: Record<string, PickupTimes> = {};

  for (const route of routes) {
    const institution = institutionForRoute(route.name, institutions);
    const applies = options.filter((o) => o.group_id === null || (institution !== null && universityOf.get(o.group_id) === institution));
    const pickup = sorted(applies.filter((o) => o.kind === 'arrival').map((o) => hhmm(o.time_value)));
    const back = sorted(applies.filter((o) => o.kind === 'departure').map((o) => hhmm(o.time_value)));
    if (pickup.length || back.length) result[route.id] = { pickup, back };
  }
  return result;
}
