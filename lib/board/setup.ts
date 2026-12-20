import type { SupabaseClient } from '@supabase/supabase-js';
import type { TripLeg } from '@/lib/ops/trip-messages';
import { samePlace } from '@/lib/runs/plan';

/**
 * Setup › Sectors & shifts: where students study (sectors), where they are
 * picked up (home routes), and the arrival and departure times (shifts).
 * Home routes and sectors are separate lists; only a trip joins one of each.
 */

export type Sector = { id: string; name: string; sort_order: number; active: boolean };
export type Place = { id: string; name: string; price: number; sector_id: string | null };
export type HomeStop = { id: string; name: string; home_route_id: string; route_position: number | null; minutes_from_first: number | null; active?: boolean };
export type HomeRoute = { id: string; name: string; area_id: string | null; near: string[]; active: boolean; sort_order: number };
export type SectorLink = { home_route_id: string; sector_id: string; minutes: number };
export type Shift = { id: string; sector_id: string; leg: TripLeg; name: string; at_time: string; extra_minutes: number; weekdays: number[] | null; active: boolean };
export type ShiftTime = { shift_id: string; route_id: string; at_time: string };
export type OffRun = { id: string; home_route_id: string | null; shift_id: string | null; kept_off: boolean };

export type BoardSetup = {
  sectors: Sector[];
  places: Place[];
  homeRoutes: HomeRoute[];
  stops: HomeStop[];
  links: SectorLink[];
  shifts: Shift[];
  times: ShiftTime[];
  runs: OffRun[];
  areas: { id: string; name: string }[];
};

/** Everything on the screen, or null before the sector board's database update. */
export async function fetchSetup(supabase: SupabaseClient): Promise<{ setup: BoardSetup | null; error: string }> {
  const [sectors, places, homeRoutes, stops, links, shifts, times, runs, areas] = await Promise.all([
    supabase.from('sectors').select('id, name, sort_order, active').order('sort_order').order('name'),
    supabase.from('routes').select('id, name, price, sector_id').order('name'),
    supabase.from('home_routes').select('id, name, area_id, near, active, sort_order').order('sort_order').order('name'),
    supabase.from('pickup_points').select('id, name, home_route_id, route_position, minutes_from_first, active').not('home_route_id', 'is', null).order('route_position'),
    supabase.from('home_route_sectors').select('home_route_id, sector_id, minutes'),
    supabase.from('shifts').select('id, sector_id, leg, name, at_time, extra_minutes, weekdays, active').order('at_time'),
    supabase.from('shift_times').select('shift_id, route_id, at_time'),
    supabase.from('runs').select('id, home_route_id, shift_id, kept_off').eq('from_shift', true).limit(1000),
    supabase.from('pickup_zones').select('id, name').eq('active', true).order('sort_order'),
  ]);
  const failed = [sectors, places, homeRoutes, stops, links, shifts, times, runs].find((result) => result.error);
  if (failed?.error) return { setup: null, error: failed.error.message };
  return {
    error: '',
    setup: {
      sectors: (sectors.data ?? []) as Sector[],
      places: (places.data ?? []) as Place[],
      homeRoutes: ((homeRoutes.data ?? []) as HomeRoute[]).map((route) => ({ ...route, near: route.near ?? [] })),
      stops: (stops.data ?? []) as HomeStop[],
      links: (links.data ?? []) as SectorLink[],
      shifts: ((shifts.data ?? []) as Shift[]).map((shift) => ({ ...shift, at_time: shift.at_time.slice(0, 5) })),
      times: ((times.data ?? []) as ShiftTime[]).map((time) => ({ ...time, at_time: time.at_time.slice(0, 5) })),
      runs: (runs.data ?? []) as OffRun[],
      areas: (areas.data ?? []) as BoardSetup['areas'],
    },
  };
}

/* ---------- drafts ---------- */

export type StopDraft = { id: string | null; name: string; minutes: string };
export type RouteDraft = { id: string | null; name: string; areaId: string; active: boolean; near: string[]; stops: StopDraft[]; /** Sector → minutes from the first stop to its gates. */ sectors: Record<string, string> };
export type ShiftDraft = { id: string | null; sectorId: string; leg: TripLeg; name: string; time: string; extra: string; weekdays: number[] | null; active: boolean; /** Place → its own time. */ times: Record<string, string> };

export const shownStops = (setup: BoardSetup, routeId: string) => setup.stops.filter((stop) => stop.home_route_id === routeId && stop.active !== false);

export function routeDraft(setup: BoardSetup, route: HomeRoute | null): RouteDraft {
  if (!route) return { id: null, name: '', areaId: '', active: true, near: [], stops: [{ id: null, name: '', minutes: '0' }, { id: null, name: '', minutes: '' }], sectors: {} };
  return {
    id: route.id,
    name: route.name,
    areaId: route.area_id ?? '',
    active: route.active,
    near: route.near,
    stops: shownStops(setup, route.id).map((stop) => ({ id: stop.id, name: stop.name, minutes: String(stop.minutes_from_first ?? '') })),
    sectors: Object.fromEntries(setup.links.filter((link) => link.home_route_id === route.id).map((link) => [link.sector_id, String(link.minutes)])),
  };
}

const ORDER = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th', '10th'];

export function shiftDraft(setup: BoardSetup, sectorId: string, leg: TripLeg, shift: Shift | null): ShiftDraft {
  if (shift) {
    return {
      id: shift.id, sectorId: shift.sector_id, leg: shift.leg, name: shift.name, time: shift.at_time, extra: String(shift.extra_minutes || ''), weekdays: shift.weekdays, active: shift.active,
      times: Object.fromEntries(setup.times.filter((time) => time.shift_id === shift.id).map((time) => [time.route_id, time.at_time])),
    };
  }
  const used = setup.shifts.filter((item) => item.sector_id === sectorId && item.leg === leg).map((item) => item.name);
  const word = leg === 'morning' ? 'shift' : 'departure';
  const name = ORDER.map((order) => `${order} ${word}`).find((option) => !used.some((item) => samePlace(item, option))) ?? '';
  return { id: null, sectorId, leg, name, time: '', extra: '', weekdays: [1, 2, 3, 4, 5], active: true, times: {} };
}

const whole = (value: string, min: number, max: number) => {
  const number = Number(value);
  return value.trim() !== '' && Number.isInteger(number) && number >= min && number <= max ? number : null;
};

/** Why a home route can't be saved as typed, or '' when it can. */
export function routeProblem(draft: RouteDraft, setup: BoardSetup): string {
  const name = draft.name.trim();
  if (!name) return 'Give the home route a name.';
  if (name.length > 30) return 'Keep the name under 30 letters.';
  if (setup.homeRoutes.some((route) => route.id !== draft.id && samePlace(route.name, name))) return `There is already a home route called “${name}”.`;
  if (!draft.stops.length) return 'Add at least one stop.';
  let last = -1;
  for (const [index, stop] of draft.stops.entries()) {
    if (!stop.name.trim()) return `Name stop ${index + 1}, or take it off.`;
    if (stop.name.trim().length > 80) return `Keep the name of stop ${index + 1} under 80 letters.`;
    if (draft.stops.findIndex((other) => samePlace(other.name, stop.name)) !== index) return `“${stop.name.trim()}” is on the list twice.`;
    const at = index === 0 ? 0 : whole(stop.minutes, 1, 240);
    if (at === null) return `Say how many minutes after the first stop the van reaches ${stop.name.trim()}.`;
    if (at <= last) return `${stop.name.trim()} comes after ${draft.stops[index - 1].name.trim()}, so its minutes must be more.`;
    last = at;
  }
  for (const [id, value] of Object.entries(draft.sectors)) {
    const sector = setup.sectors.find((item) => item.id === id)?.name ?? 'the sector';
    const trip = whole(value, 5, 300);
    if (trip === null) return `Say how many minutes the trip to ${sector} takes.`;
    if (trip <= last) return `The trip to ${sector} must be longer than the ${last} minutes to the last stop.`;
  }
  return '';
}

export const routePayload = (draft: RouteDraft) => ({
  name: draft.name.trim(),
  area_id: draft.areaId || null,
  active: draft.active,
  near: draft.near,
  stops: draft.stops.map((stop, index) => ({ ...(stop.id ? { id: stop.id } : {}), name: stop.name.trim(), minutes: index === 0 ? 0 : Number(stop.minutes) })),
  sectors: Object.entries(draft.sectors).map(([id, minutes]) => ({ id, minutes: Number(minutes) })),
});

const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;
const sharedDay = (a: number[] | null, b: number[] | null) => !a?.length || !b?.length || a.some((day) => b.includes(day));

/** Why a shift can't be saved as typed, or '' when it can. */
export function shiftProblem(draft: ShiftDraft, setup: BoardSetup): string {
  const name = draft.name.trim();
  if (!name) return 'Give it a name.';
  if (name.length > 20) return 'Keep the name under 20 letters.';
  if (!CLOCK.test(draft.time)) return draft.leg === 'morning' ? 'Set the time students must be at the gate.' : 'Set the time the van leaves the gate.';
  if (draft.weekdays && !draft.weekdays.length) return 'Choose at least one day.';
  if (draft.extra.trim() && whole(draft.extra, 0, 120) === null) return 'Extra minutes for traffic must be between 0 and 120.';
  for (const [id, time] of Object.entries(draft.times)) if (!CLOCK.test(time)) return `Set the time for ${setup.places.find((place) => place.id === id)?.name ?? 'each place'}.`;
  const twin = setup.shifts.find((shift) => shift.id !== draft.id && shift.active && draft.active && shift.sector_id === draft.sectorId && shift.leg === draft.leg && sharedDay(shift.weekdays, draft.weekdays) && (samePlace(shift.name, name) || shift.at_time === draft.time));
  if (twin) return samePlace(twin.name, name) ? `There is already a “${twin.name}” on some of these days.` : `“${twin.name}” is already at that time on some of these days.`;
  return '';
}

export const shiftPayload = (draft: ShiftDraft) => ({
  sector_id: draft.sectorId,
  leg: draft.leg,
  name: draft.name.trim(),
  time: draft.time,
  extra_minutes: draft.leg === 'morning' ? Number(draft.extra || 0) : 0,
  weekdays: draft.weekdays?.length === 7 ? null : draft.weekdays,
  active: draft.active,
  // Its own time only where it differs.
  times: Object.entries(draft.times).filter(([, time]) => time !== draft.time).map(([route_id, time]) => ({ route_id, time })),
});

/** "07:05": when the van is at a home route's first stop for this shift. */
export function firstPickup(shift: { leg: TripLeg; time: string; extra: number; times: string[] }, minutes: number): string | null {
  if (shift.leg !== 'morning' || !CLOCK.test(shift.time)) return null;
  const earliest = [shift.time, ...shift.times.filter((time) => CLOCK.test(time))].sort()[0];
  const at = Number(earliest.slice(0, 2)) * 60 + Number(earliest.slice(3)) - minutes - shift.extra;
  return at < 0 ? null : `${String(Math.floor(at / 60)).padStart(2, '0')}:${String(at % 60).padStart(2, '0')}`;
}

/** What is still missing before students see any of this, in the order to do it. */
export function setupSteps(setup: BoardSetup): { done: boolean; text: string; view: 'sectors' | 'routes' | 'shifts' }[] {
  const linked = setup.homeRoutes.some((route) => setup.links.some((link) => link.home_route_id === route.id) && shownStops(setup, route.id).length);
  return [
    { done: setup.sectors.length > 0 && setup.places.some((place) => place.sector_id), text: 'Add the sectors, and put each place of study in one', view: 'sectors' },
    { done: linked, text: 'Add the home routes with their stops, and the sectors each one goes to', view: 'routes' },
    { done: setup.shifts.length > 0, text: 'Add each sector’s arrival and departure times', view: 'shifts' },
  ];
}

/** Plain words for a refused save. */
export function saveError(message: string): string {
  if (/fetch|network/i.test(message)) return 'No connection. Try again.';
  if (/sectors_name_once|home_routes_name_once|duplicate key/i.test(message)) return 'That name is already on the list.';
  if (/violates|constraint|invalid input|syntax/i.test(message)) return 'Couldn’t save that. Check the names and times, and try again.';
  return message;
}
