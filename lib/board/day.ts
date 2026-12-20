import type { Run } from '@/lib/runs/plan';
import { runStart, runWindow } from '@/lib/runs/plan';
import { campusOf } from '@/lib/map/places';
import type { TripLeg } from '@/lib/ops/trip-messages';
import { isoWeekday } from '@/lib/schedule-cutoffs';
import { planDay, seat, type BoardList, type BoardRider, type Busy, type Fix, type PoolVan, type VanPlan } from './plan';
import type { GeoPoint, StandbyPlace } from './standby';

/** The sector board for one day: each shift, who is going, and in which van. */

export type BoardInput = {
  sectors: { id: string; name: string }[];
  areas: { id: string; name: string }[];
  homeRoutes: { id: string; name: string; area_id: string | null; near: string[] | null }[];
  links: { home_route_id: string; sector_id: string; minutes: number }[];
  shifts: { id: string; sector_id: string; leg: TripLeg; name: string; at_time: string }[];
  plans: { shift_id: string; plan_date: string | null; weekday: number | null; vans: SavedVan[]; saved_by: string | null }[];
  loads: { trip_id: string; run_id: string; pickup_point_id: string | null }[];
  /** Fewer students than this: suggest sharing a neighbour's van. 0 = never. */
  small: number;
};
/** As kept in shift_plans and sent to publish_runs. */
export type SavedVan = { run_id: string; coaster_id: string; driver_id: string; loads: { run_id: string; points: string[] | null }[] };

export type BoardShift = {
  id: string;
  name: string;
  leg: TripLeg;
  sectorId: string;
  time: string;
  lists: BoardList[];
  vans: VanPlan[];
  fixes: Fix[];
  /** Students have been told these vans. */
  published: boolean;
  /** Who chose the vans: the office for this date, the office for every such weekday, the app at night, or nobody yet. */
  chosen: 'date' | 'weekday' | 'app' | null;
};
export type Board = {
  sectors: BoardInput['sectors'];
  areas: BoardInput['areas'];
  homeRoutes: { id: string; name: string; areaId: string | null }[];
  shifts: BoardShift[];
};

export const toSaved = (vans: VanPlan[]): SavedVan[] => vans.map((van) => ({ run_id: van.runId, coaster_id: van.vanId, driver_id: van.driverId, loads: van.loads.map((load) => ({ run_id: load.runId, points: load.points })) }));
const fromSaved = (vans: SavedVan[]): VanPlan[] => vans.map((van) => ({ vanId: van.coaster_id, driverId: van.driver_id, runId: van.run_id, loads: (van.loads ?? []).map((load) => ({ runId: load.run_id, points: load.points ?? null })) }));

export type DayTripOn = { id: string; runId: string; vanId: string | null; driverId: string | null; startedAt: string | null };

export function buildBoard({ date, input, runs, riders, trips, pool, working, stopCoords, campusNames }: {
  date: string;
  input: BoardInput;
  runs: Run[];
  /** Everyone who needs a seat, by run. */
  riders: Map<string, BoardRider[]>;
  trips: DayTripOn[];
  pool: PoolVan[];
  /** Vans in service and drivers working that day. */
  working: Set<string>;
  /** Optional pickup-stop coordinates for GPS standby distance. */
  stopCoords?: Map<string, GeoPoint>;
  /** Optional campus names by route_id for sector gate coordinates. */
  campusNames?: Map<string, string>;
}): Board {
  const weekday = isoWeekday(date);
  const homeRoute = new Map(input.homeRoutes.map((route) => [route.id, route]));
  const sectorMap = new Map(input.sectors.map((sector) => [sector.id, sector]));
  const minutesOf = (homeRouteId: string, sectorId: string) => input.links.find((link) => link.home_route_id === homeRouteId && link.sector_id === sectorId)?.minutes;

  // Approximate anchor points for home routes (from their stops) and sectors (from their campuses).
  const homeRoutePoints = new Map<string, GeoPoint>();
  const sectorPoints = new Map<string, GeoPoint>();
  for (const run of runs) {
    const from = run.fromShift;
    if (!from?.homeRouteId || !from.sectorId) continue;
    if (!homeRoutePoints.has(from.homeRouteId) && stopCoords) {
      const stopPoint = run.stops.filter((stop) => stop.kind === 'stop').map((stop) => stopCoords.get(stop.placeId)).find(Boolean);
      if (stopPoint) homeRoutePoints.set(from.homeRouteId, stopPoint);
    }
    if (!sectorPoints.has(from.sectorId)) {
      const campusPoint = run.stops
        .filter((stop) => stop.kind === 'campus')
        .map((stop) => campusOf(campusNames?.get(stop.placeId) ?? stop.name))
        .find(Boolean);
      if (campusPoint) sectorPoints.set(from.sectorId, { lat: campusPoint.lat, lng: campusPoint.lng });
    }
  }

  const listOf = (run: Run): BoardList | null => {
    const from = run.fromShift;
    if (!from?.homeRouteId || !from.sectorId || !from.shiftId) return null;
    const window = runWindow(run);
    const gates = run.stops.flatMap((stop) => (stop.kind === 'campus' && stop.time ? [stop.time] : [])).sort();
    const stops = run.stops.filter((stop) => stop.kind === 'stop').map((stop) => ({ id: stop.placeId, name: stop.name, time: stop.time }));
    const originPoint =
      run.leg === 'morning'
        ? (stops.map((stop) => stopCoords?.get(stop.id)).find(Boolean) ?? homeRoutePoints.get(from.homeRouteId) ?? null)
        : (sectorPoints.get(from.sectorId) ?? null);
    return {
      runId: run.id, shiftId: from.shiftId, leg: run.leg, sectorId: from.sectorId, homeRouteId: from.homeRouteId,
      name: homeRoute.get(from.homeRouteId)?.name ?? run.name,
      start: runStart(run), gate: gates[gates.length - 1] ?? null,
      minutes: minutesOf(from.homeRouteId, from.sectorId) ?? (window ? Math.max(30, window[1] - window[0] - 30) : 60),
      originPoint,
      stops,
      riders: riders.get(run.id) ?? [],
    };
  };

  const shifts = input.shifts
    .map((shift) => ({ ...shift, at_time: shift.at_time.slice(0, 5), lists: runs.flatMap((run) => (run.fromShift?.shiftId === shift.id ? (listOf(run) ?? []) : [])).sort((a, b) => a.name.localeCompare(b.name)) }))
    .filter((shift) => shift.lists.length > 0);

  const published = new Map<string, VanPlan[]>();
  const decided = new Map<string, VanPlan[]>();
  const chosen = new Map<string, BoardShift['chosen']>();
  for (const shift of shifts) {
    const mine = trips.filter((trip) => trip.vanId && trip.driverId && shift.lists.some((list) => list.runId === trip.runId));
    const out = mine.map((trip): VanPlan => {
      const rows = input.loads.filter((load) => load.trip_id === trip.id);
      const runIds = [...new Set(rows.map((row) => row.run_id))];
      return {
        vanId: trip.vanId!, driverId: trip.driverId!, runId: trip.runId, started: Boolean(trip.startedAt),
        loads: runIds.length ? runIds.map((runId) => {
          const own = rows.filter((row) => row.run_id === runId);
          return { runId, points: own.some((row) => !row.pickup_point_id) ? null : own.map((row) => row.pickup_point_id!) };
        }) : [{ runId: trip.runId, points: null }],
      };
    });
    const kept = input.plans.find((plan) => plan.shift_id === shift.id && plan.plan_date === date) ?? input.plans.find((plan) => plan.shift_id === shift.id && plan.weekday === weekday);
    if (kept) chosen.set(shift.id, kept.plan_date ? (kept.saved_by ? 'date' : 'app') : 'weekday');
    if (out.length) {
      published.set(shift.id, out);
      decided.set(shift.id, out);
      continue;
    }
    if (!kept) continue;
    // Only what still holds today: the van runs, its driver works, and someone is going.
    const usable = fromSaved(kept.vans).flatMap((van): VanPlan[] => {
      const runOk = (runId: string) => shift.lists.some((list) => list.runId === runId);
      const loads = van.loads.filter((load) => runOk(load.runId));
      const going = loads.some((load) => shift.lists.some((list) => list.runId === load.runId && list.riders.some((rider) => !load.points || load.points.includes(rider.stopId ?? ''))));
      if (!working.has(van.vanId) || !working.has(van.driverId) || !going) return [];
      return [{ ...van, loads, runId: runOk(van.runId) ? van.runId : loads[0].runId }];
    });
    if (usable.length) decided.set(shift.id, usable);
    else chosen.delete(shift.id);
  }

  // Runs the office made by hand keep their vans busy too.
  const shiftRuns = new Set(shifts.flatMap((shift) => shift.lists.map((list) => list.runId)));
  const busy: Busy[] = trips.flatMap((trip) => {
    const run = runs.find((item) => item.id === trip.runId);
    const window = run && !shiftRuns.has(run.id) ? runWindow(run) : null;
    return window ? [{ vanId: trip.vanId ?? '', driverId: trip.driverId ?? '', from: window[0], to: window[1] }] : [];
  });
  const near = (a: string, b: string) => Boolean(homeRoute.get(a)?.near?.includes(b) || homeRoute.get(b)?.near?.includes(a));
  const placePoint = (place: StandbyPlace): GeoPoint | null =>
    (place.homeRouteId ? homeRoutePoints.get(place.homeRouteId) : undefined) ??
    (place.sectorId ? sectorPoints.get(place.sectorId) : undefined) ??
    null;
  const plans = planDay({
    shifts,
    pool,
    busy,
    decided,
    rules: {
      small: input.small,
      near,
      minutesToSector: minutesOf,
      homeRouteName: (id) => homeRoute.get(id)?.name,
      sectorName: (id) => sectorMap.get(id)?.name,
      pointOf: placePoint,
    },
  });

  return {
    sectors: input.sectors,
    areas: input.areas,
    homeRoutes: input.homeRoutes.map((route) => ({ id: route.id, name: route.name, areaId: route.area_id })),
    shifts: shifts
      .map((shift) => ({ id: shift.id, name: shift.name, leg: shift.leg, sectorId: shift.sector_id, time: shift.at_time, lists: shift.lists, vans: plans.get(shift.id)?.vans ?? [], fixes: plans.get(shift.id)?.fixes ?? [], published: published.has(shift.id), chosen: chosen.get(shift.id) ?? null }))
      .sort((a, b) => a.time.localeCompare(b.time) || a.name.localeCompare(b.name)),
  };
}

/* ---------- what the screen says ---------- */

export type ShiftState = 'empty' | 'published' | 'approved' | 'ready' | 'look' | 'short';

/** `short`: someone has no van. `look`: the app suggests a change the office hasn't approved. */
export function shiftState(shift: BoardShift): ShiftState {
  if (!shift.lists.some((list) => list.riders.length)) return 'empty';
  if (shift.fixes.some((fix) => fix.kind === 'none')) return 'short';
  if (shift.fixes.length) return 'look';
  if (shift.published) return 'published';
  return shift.chosen ? 'approved' : 'ready';
}

export type VanLoad = { van: VanPlan; riders: (BoardRider & { list: BoardList })[] };

/**
 * Who sits in each van, and who has none. Once students have been told, it is
 * their real van; before that, where they will sit.
 */
export function vanLoads(shift: Pick<BoardShift, 'lists' | 'vans' | 'published'>, seatsOf: (vanId: string) => number, real = shift.published): { vans: VanLoad[]; waiting: VanLoad['riders'] } {
  const seating = seat(shift.vans, shift.lists, seatsOf);
  const everyone = shift.lists.flatMap((list) => list.riders.map((rider) => ({ ...rider, list })));
  const vanOf = (rider: BoardRider) => (real && rider.vanId && shift.vans.some((van) => van.vanId === rider.vanId) ? rider.vanId : (seating.vanOf.get(rider.id) ?? null));
  const order = (a: VanLoad['riders'][number], b: VanLoad['riders'][number]) =>
    (a.time ?? '99').localeCompare(b.time ?? '99') || a.list.name.localeCompare(b.list.name) || stopIndex(a) - stopIndex(b) || a.name.localeCompare(b.name);
  return {
    vans: shift.vans.map((van) => ({ van, riders: everyone.filter((rider) => vanOf(rider) === van.vanId).sort(order) })),
    waiting: everyone.filter((rider) => !vanOf(rider)).sort(order),
  };
}
const stopIndex = (rider: VanLoad['riders'][number]) => rider.list.stops.findIndex((stop) => stop.id === rider.stopId);

export const stopNameOf = (rider: VanLoad['riders'][number]) => rider.list.stops.find((stop) => stop.id === rider.stopId)?.name ?? 'Stop not set';

/** The list a driver gets on WhatsApp. Names only: no phone numbers. */
export function copyText({ day, shift, sector, van, driver, riders, campusName, clock, copiedAt }: {
  day: string;
  shift: Pick<BoardShift, 'name' | 'leg' | 'time'>;
  sector: string;
  van: string | null;
  driver: string | null;
  riders: VanLoad['riders'];
  campusName: (id: string | null | undefined) => string;
  clock: (time: string) => string;
  copiedAt: string;
}): string {
  const lists = [...new Set(riders.map((rider) => rider.list.name))];
  const route = shift.leg === 'morning' ? `${lists.join(' + ')} → ${sector}` : `${sector} → ${lists.join(' + ')}`;
  const heads = [van ? `*${[van, driver].filter(Boolean).join(' · ')}*` : '*No van yet*', `${day}`, `${shift.name} (${clock(shift.time)}): ${route}`, `${riders.length} student${riders.length === 1 ? '' : 's'}`];
  // Morning: by stop. Going home: by gate, with where each one gets off.
  const groups: { title: string; names: string[] }[] = [];
  for (const rider of riders) {
    const place = shift.leg === 'morning' ? stopNameOf(rider) : campusName(rider.campusId);
    const title = `${rider.time ? `${clock(rider.time)} ` : ''}${place}`;
    const group = groups.find((item) => item.title === title) ?? groups[groups.push({ title, names: [] }) - 1];
    group.names.push(shift.leg === 'morning' ? `${rider.name} (${campusName(rider.campusId)})` : `${rider.name} (${stopNameOf(rider)})`);
  }
  let number = 0;
  const body = groups.map((group) => `*${group.title}* (${group.names.length})\n${group.names.map((name) => `${(number += 1)}. ${name}`).join('\n')}`);
  return [heads.join('\n'), ...body, `List copied at ${copiedAt}. Check the app for changes.`].join('\n\n');
}
