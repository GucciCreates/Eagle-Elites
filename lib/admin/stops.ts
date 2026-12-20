import { samePlace } from '@/lib/runs/plan';

/** A pickup point as Setup › Stops sees it. `active` is missing until the stop update is applied. */
export type StopRow = { id: string; name: string; route_id: string | null; latitude: number | null; longitude: number | null; active?: boolean; /** On a home route: it serves every campus there, so it has no single one. */ home_route_id?: string | null };
/** A sign-up area (pickup_zones). */
export type AreaRow = { id: string; name: string; sort_order: number; active: boolean };
export type StopUse = { riders: number; runs: number };

export const NAME_MAX = 80;

/** Why a stop can't be saved as typed, or '' when it can. */
export function stopProblem(draft: { id: string | null; name: string; routeId: string; homeRouteId?: string | null }, stops: StopRow[]): string {
  const name = draft.name.trim();
  if (!name) return 'Give the stop a name.';
  if (name.length > NAME_MAX) return `Keep the name under ${NAME_MAX} letters.`;
  if (!draft.routeId && !draft.homeRouteId) return 'Choose the campus this stop serves.';
  const twin = stops.find((stop) => stop.id !== draft.id && (draft.homeRouteId ? stop.home_route_id === draft.homeRouteId : stop.route_id === draft.routeId) && samePlace(stop.name, name));
  if (twin) return `This ${draft.homeRouteId ? 'home route' : 'campus'} already has “${twin.name.trim()}”.`;
  return '';
}

/** Why an area can't be saved as typed, or '' when it can. */
export function areaProblem(draft: { id: string | null; name: string }, areas: AreaRow[]): string {
  const name = draft.name.trim();
  if (!name) return 'Give the area a name.';
  if (name.length > NAME_MAX) return `Keep the name under ${NAME_MAX} letters.`;
  if (areas.some((area) => area.id !== draft.id && samePlace(area.name, name))) return 'That area is already on the list.';
  return '';
}

/**
 * Who uses each stop: riders (by their sign-up stop or a booked week from now
 * on, each counted once) and runs.
 */
export function stopUsage(
  profiles: { id: string; pickup_point_id: string | null }[],
  weeks: { student_id: string; pickup_point_id: string | null }[],
  runStops: { run_id: string; pickup_point_id: string | null }[],
): Map<string, StopUse> {
  const riders = new Map<string, Set<string>>();
  const runs = new Map<string, Set<string>>();
  const add = (map: Map<string, Set<string>>, stop: string | null, who: string) => {
    if (!stop) return;
    map.set(stop, (map.get(stop) ?? new Set()).add(who));
  };
  profiles.forEach((row) => add(riders, row.pickup_point_id, row.id));
  weeks.forEach((row) => add(riders, row.pickup_point_id, row.student_id));
  runStops.forEach((row) => add(runs, row.pickup_point_id, row.run_id));
  const usage = new Map<string, StopUse>();
  for (const id of new Set([...riders.keys(), ...runs.keys()])) usage.set(id, { riders: riders.get(id)?.size ?? 0, runs: runs.get(id)?.size ?? 0 });
  return usage;
}

export function usageLabel(use: StopUse | undefined): string {
  if (!use || (use.riders === 0 && use.runs === 0)) return 'Not used yet';
  const parts = [use.riders && `${use.riders} ${use.riders === 1 ? 'rider' : 'riders'}`, use.runs && `${use.runs} ${use.runs === 1 ? 'run' : 'runs'}`];
  return parts.filter(Boolean).join(' · ');
}

/** Areas in the order students see them. */
export const byOrder = (areas: AreaRow[]) => [...areas].sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name));

/**
 * Moves one area up or down. Returns the new numbers (10, 20, 30…) for only
 * the areas whose number changes, or [] when it can't move.
 */
export function moveArea(areas: AreaRow[], id: string, step: -1 | 1): { id: string; sort_order: number }[] {
  const list = byOrder(areas);
  const from = list.findIndex((area) => area.id === id);
  const to = from + step;
  if (from < 0 || to < 0 || to >= list.length) return [];
  [list[from], list[to]] = [list[to], list[from]];
  return list.map((area, index) => ({ id: area.id, sort_order: (index + 1) * 10 })).filter((next) => areas.find((area) => area.id === next.id)?.sort_order !== next.sort_order);
}

/** Plain words for a database refusal when deleting a stop. */
export function deleteStopError(message: string): string {
  if (/hide it instead/i.test(message)) return 'Riders use this stop, so it can’t be deleted. Hide it instead.';
  if (/foreign key|violates|restrict/i.test(message)) return 'A run uses this stop. Take it off the run first, or hide it.';
  if (/fetch|network/i.test(message)) return 'No connection. Try again.';
  return 'Couldn’t delete the stop. Try again.';
}
