import type { TripLeg } from '@/lib/ops/trip-messages';
import { compareByProximity, standbyHint, standbyProximity, type GeoPoint, type StandbyPlace } from './standby';

/**
 * Which van takes whom on one shift. Pure, so the board, the nightly job and
 * the tests agree. The rules, as the office set them (2026-12-20):
 *
 *  - Each home route has its own van, the same every day.
 *  - A van goes to one sector only, on one shift at a time.
 *  - Too many students: a bigger vehicle, then a second van, then spare seats
 *    on a nearby home route's van. Whole stops move together.
 *  - Very few students: they join a nearby home route's van.
 *
 * Seats are given out here exactly as the database does it (place_rider).
 */

export type BoardRider = {
  id: string;
  name: string;
  photoPath?: string | null;
  stopId: string | null;
  campusId?: string | null;
  /** At the stop (morning) or the gate (return). */
  time?: string | null;
  /** The van they have a seat in, once the day is published. */
  vanId?: string | null;
};
export type ListStop = { id: string; name: string; time: string | null };
/** One home route on one shift: the students going, and the stops in road order. */
export type BoardList = {
  runId: string;
  shiftId: string;
  leg: TripLeg;
  sectorId: string;
  homeRouteId: string;
  /** "Wah Route A" */
  name: string;
  /** First stop (morning) or first gate (return). */
  start: string | null;
  /** The latest gate time: when a morning van is done. */
  gate: string | null;
  /** First stop to gate, in minutes. */
  minutes: number;
  /** Where this shift starts (first pickup stop in morning, campus gate in evening). */
  originPoint?: GeoPoint | null;
  stops: ListStop[];
  /** Everyone who needs a seat. */
  riders: BoardRider[];
};
/** `points` empty = everyone on that list. */
export type Load = { runId: string; points: string[] | null };
export type VanPlan = { vanId: string; driverId: string; runId: string; loads: Load[]; started?: boolean };
export type PoolVan = {
  id: string;
  number: string;
  seats: number;
  driverId: string | null;
  homeRouteId: string | null;
  sectorId: string | null;
  /** Version 3: where this van (or its usual driver) waits between shifts. */
  standby?: StandbyPlace | null;
};
/** A van tied up by something else that day. */
export type Busy = { vanId: string; driverId: string; from: number; to: number; list?: BoardList };

export type Fix = { kind: 'bigger' | 'second' | 'spare' | 'join' | 'other' | 'none'; runId: string; text: string };

/** Time to load, turn round and catch up, between two trips. */
export const TURNAROUND = 10;

const clock = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
const students = (count: number) => `${count} student${count === 1 ? '' : 's'}`;
const byRoom = (a: PoolVan, b: PoolVan) => a.seats - b.seats || a.number.localeCompare(b.number);
/** The database seats riders in this order. */
const byName = (a: BoardRider, b: BoardRider) => (a.name < b.name ? -1 : a.name > b.name ? 1 : a.id < b.id ? -1 : 1);

/* ---------- time ---------- */

/** When and where a van starts and ends this trip. */
function ends(list: Pick<BoardList, 'leg' | 'start' | 'gate' | 'minutes'>) {
  const start = clock(list.start ?? '00:00');
  return list.leg === 'morning'
    ? { start, from: 'home', end: Math.max(start, clock(list.gate ?? list.start ?? '00:00')), to: 'sector' }
    : { start, from: 'sector', end: clock(list.gate ?? list.start ?? '00:00') + list.minutes, to: 'home' };
}

/** When a van is ready to start `next` after `first`: it may have to drive back empty. */
export function readyFor(first: BoardList, next: BoardList): number {
  const [a, b] = [ends(first), ends(next)];
  return a.end + (a.to === b.from ? 0 : next.minutes) + TURNAROUND;
}

export function canDoBoth(a: BoardList, b: BoardList): boolean {
  const [first, next] = ends(a).start <= ends(b).start ? [a, b] : [b, a];
  return readyFor(first, next) <= ends(next).start;
}

const span = (list: BoardList): [number, number] => [ends(list).start, ends(list).end];
export const busyWith = (plan: Pick<VanPlan, 'vanId' | 'driverId'>, list: BoardList): Busy => ({ vanId: plan.vanId, driverId: plan.driverId, from: span(list)[0], to: span(list)[1], list });

const clashes = (item: Busy, list: BoardList) => {
  if (item.list) return !canDoBoth(item.list, list);
  const [from, to] = span(list);
  return item.from < to + TURNAROUND && from < item.to + TURNAROUND;
};

/* ---------- seats ---------- */

/** As trip_rank in the database: 0 that stop, 1 that whole list, 2 that list but another stop. */
export function rank(van: VanPlan, runId: string, stopId: string | null): number | null {
  const loads = van.loads.filter((load) => load.runId === runId);
  if (!loads.length) return van.runId === runId ? 1 : null;
  if (stopId && loads.some((load) => load.points?.includes(stopId))) return 0;
  return loads.some((load) => !load.points) ? 1 : 2;
}

export type Seating = { vanOf: Map<string, string | null>; taken: Map<string, number>; short: Map<string, number> };

/** Who sits where. `seatsOf` is the van's size; riders past it wait. */
export function seat(vans: VanPlan[], lists: BoardList[], seatsOf: (vanId: string) => number): Seating {
  const vanOf = new Map<string, string | null>();
  const taken = new Map(vans.map((van) => [van.vanId, 0]));
  const short = new Map<string, number>();
  const everyone = lists.flatMap((list) => list.riders.map((rider) => ({ rider, list }))).sort((a, b) => byName(a.rider, b.rider));
  for (const { rider, list } of everyone) {
    const options = vans
      .map((van, order) => ({ van, order, fit: rank(van, list.runId, rider.stopId) }))
      .filter((item) => item.fit !== null && (taken.get(item.van.vanId) ?? 0) < seatsOf(item.van.vanId))
      .sort((a, b) => a.fit! - b.fit! || a.order - b.order);
    const van = options[0]?.van ?? null;
    vanOf.set(rider.id, van?.vanId ?? null);
    if (van) taken.set(van.vanId, taken.get(van.vanId)! + 1);
    else short.set(list.runId, (short.get(list.runId) ?? 0) + 1);
  }
  return { vanOf, taken, short };
}

/* ---------- stops ↔ vans ---------- */

const at = (list: BoardList, stopId: string) => list.riders.filter((rider) => rider.stopId === stopId).length;
const covers = (van: VanPlan, runId: string) => rank(van, runId, null) !== null;

/** Which vans call at each stop of a list. This is what the office edits. */
export function vansAtStops(vans: VanPlan[], list: BoardList): Map<string, string[]> {
  return new Map(list.stops.map((stop) => {
    const fits = vans.map((van) => ({ id: van.vanId, fit: rank(van, list.runId, stop.id) })).filter((item) => item.fit === 0 || item.fit === 1);
    const best = Math.min(...fits.map((item) => item.fit!));
    return [stop.id, fits.filter((item) => item.fit === best).map((item) => item.id)];
  }));
}

/**
 * Back from "this stop rides in that van" to vans with their loads. A van's own
 * list is its home route's if it takes any of it, otherwise the biggest one.
 */
export function vansFromStops(lists: BoardList[], choice: Map<string, Map<string, string[]>>, pool: PoolVan[], driverOf: (vanId: string) => string): VanPlan[] {
  const ids = [...new Set([...choice.values()].flatMap((stops) => [...stops.values()].flat()))];
  return ids.flatMap((vanId): VanPlan[] => {
    const van = pool.find((item) => item.id === vanId);
    const loads = lists.flatMap((list): Load[] => {
      const points = list.stops.filter((stop) => choice.get(list.runId)?.get(stop.id)?.includes(vanId)).map((stop) => stop.id);
      if (!points.length) return [];
      return [{ runId: list.runId, points: points.length === list.stops.length ? null : points }];
    });
    if (!loads.length) return [];
    const size = (load: Load) => {
      const list = lists.find((item) => item.runId === load.runId)!;
      return load.points ? load.points.reduce((sum, point) => sum + at(list, point), 0) : list.riders.length;
    };
    const own = loads.find((load) => van?.homeRouteId && lists.find((list) => list.runId === load.runId)?.homeRouteId === van.homeRouteId);
    const runId = (own ?? [...loads].sort((a, b) => size(b) - size(a))[0]).runId;
    return [{ vanId, driverId: driverOf(vanId), runId, loads }];
  });
}

/**
 * Splits a list's stops between two vans: whole stops, and as few changes of
 * van along the road as possible. Null when no such split fits.
 */
export function splitStops(list: BoardList, first: number, second: number): { first: string[]; second: string[] } | null {
  const counts = list.stops.map((stop) => at(list, stop.id));
  const all = counts.reduce((sum, count) => sum + count, 0);
  if (list.stops.length > 16) return null;
  let best: { mask: number; turns: number; kept: number } | null = null;
  for (let mask = 0; mask < 1 << counts.length; mask += 1) {
    let kept = 0;
    let turns = 0;
    for (let index = 0; index < counts.length; index += 1) {
      const here = (mask >> index) & 1;
      if (here) kept += counts[index];
      if (index && here !== ((mask >> (index - 1)) & 1)) turns += 1;
    }
    if (kept === 0 || all - kept === 0 || kept > first || all - kept > second) continue;
    if (!best || turns < best.turns || (turns === best.turns && kept > best.kept)) best = { mask, turns, kept };
  }
  if (!best) return null;
  const inFirst = (index: number) => Boolean((best!.mask >> index) & 1);
  const firstStops = list.stops.filter((_, index) => inFirst(index)).map((stop) => stop.id);
  const secondStops = list.stops.filter((_, index) => !inFirst(index)).map((stop) => stop.id);
  if (!firstStops.length || !secondStops.length) return null;
  return { first: firstStops, second: secondStops };
}

/** The fewest whole stops that free at least `need` seats and fit in `room`. */
function stopsToMove(list: BoardList, need: number, room: number): string[] | null {
  const split = [...Array(Math.max(0, room - need + 1)).keys()]
    .map((extra) => splitStops(list, list.riders.length - need - extra, need + extra))
    .find((item) => item && item.second.reduce((sum, stop) => sum + at(list, stop), 0) >= need);
  return split ? split.second.filter((stop) => at(list, stop) > 0) : null;
}

/* ---------- the suggestion ---------- */

export type Rules = {
  /** Fewer students than this join a nearby home route, if its van has room. */
  small: number;
  near: (homeRouteA: string, homeRouteB: string) => boolean;
  /** Version 3: optional standby lookups for distance & plain-English labels. */
  minutesToSector?: (homeRouteId: string, sectorId: string) => number | undefined;
  homeRouteName?: (homeRouteId: string) => string | undefined;
  sectorName?: (sectorId: string) => string | undefined;
  pointOf?: (place: StandbyPlace) => GeoPoint | null;
  targetPointOf?: (list: BoardList) => GeoPoint | null;
};

export type ShiftPlan = { vans: VanPlan[]; fixes: Fix[] };

/**
 * Each home route's own van for its lists, busiest list first: a van that
 * always goes to that sector before one that goes anywhere. Fills `busy`.
 */
export function pickOwn(lists: BoardList[], pool: PoolVan[], busy: Busy[]): Map<string, VanPlan> {
  const picks = new Map<string, VanPlan>();
  for (const list of [...lists].sort((a, b) => b.riders.length - a.riders.length || a.name.localeCompare(b.name))) {
    if (!list.riders.length) continue;
    const own = pool
      .filter((item) => item.homeRouteId === list.homeRouteId && item.driverId && item.seats > 0 && (!item.sectorId || item.sectorId === list.sectorId))
      .filter((item) => !busy.some((other) => (other.vanId === item.id || other.driverId === item.driverId) && clashes(other, list)))
      .sort((a, b) => Number(Boolean(b.sectorId)) - Number(Boolean(a.sectorId)) || byRoom(a, b));
    const pick = own.find((item) => item.seats >= list.riders.length) ?? own[own.length - 1];
    if (!pick) continue;
    const van: VanPlan = { vanId: pick.id, driverId: pick.driverId!, runId: list.runId, loads: [{ runId: list.runId, points: null }] };
    picks.set(list.runId, van);
    busy.push(busyWith(van, list));
  }
  return picks;
}

/**
 * Vans for one shift. `base` is what is already decided (published, or kept by
 * the office): it stays, and only students left without a seat are dealt with.
 * Every fix is said in words for the office to approve.
 */
export function suggestShift({ lists: every, pool, busy, base, rules, own }: { lists: BoardList[]; pool: PoolVan[]; busy: Busy[]; base: VanPlan[] | null; rules: Rules; /** Own vans already chosen across the whole day. */ own?: Map<string, VanPlan> }): ShiftPlan {
  const lists = every.filter((list) => list.riders.length > 0);
  const van = new Map(pool.map((item) => [item.id, item]));
  const seatsOf = (id: string) => van.get(id)?.seats ?? 0;
  const num = (id: string) => van.get(id)?.number ?? 'A van';
  const vans: VanPlan[] = (base ?? []).map((item) => ({ ...item, loads: item.loads.map((load) => ({ ...load })) }));
  const fixes: Fix[] = [];
  const say = (kind: Fix['kind'], list: BoardList, text: string) => fixes.push({ kind, runId: list.runId, text });

  const free = (list: BoardList) =>
    pool.filter(
      (item) =>
        item.driverId && item.seats > 0 && (!item.sectorId || item.sectorId === list.sectorId) &&
        !vans.some((used) => used.vanId === item.id || used.driverId === item.driverId) &&
        !busy.some((other) => (other.vanId === item.id || other.driverId === item.driverId) && clashes(other, list)),
    );
  const rankedFree = (list: BoardList, preferSpare = true) => {
    const withProx = free(list).map((item) => ({ item, prox: standbyProximity(item, list, busy, rules) }));
    withProx.sort((a, b) => compareByProximity(a.item, b.item, a.prox, b.prox, preferSpare));
    return withProx;
  };
  const closestFit = (list: BoardList, needSeats: number, preferSpare = true) => {
    const ranked = rankedFree(list, preferSpare);
    const fits = ranked.find(({ item }) => item.seats >= needSeats);
    if (fits) return fits;
    // None fits all seats alone: pick the largest, breaking ties by closest standby.
    return [...ranked].sort((a, b) => b.item.seats - a.item.seats || compareByProximity(a.item, b.item, a.prox, b.prox, preferSpare))[0] ?? null;
  };
  const withHint = (baseText: string, prox: ReturnType<typeof standbyProximity>) => {
    const hint = standbyHint(prox);
    return hint ? `${baseText} (${hint})` : baseText;
  };
  const add = (item: PoolVan, list: BoardList, points: string[] | null = null) => vans.push({ vanId: item.id, driverId: item.driverId!, runId: list.runId, loads: [{ runId: list.runId, points }] });
  const spare = (item: VanPlan) => seatsOf(item.vanId) - (seat(vans, lists, seatsOf).taken.get(item.vanId) ?? 0);
  const shortOf = (list: BoardList) => seat(vans, lists, seatsOf).short.get(list.runId) ?? 0;
  const neighbours = (list: BoardList) =>
    vans
      .filter((item) => !item.started && !covers(item, list.runId) && lists.some((other) => covers(item, other.runId) && rules.near(list.homeRouteId, other.homeRouteId)))
      .map((item) => ({ item, room: spare(item) }))
      .sort((a, b) => b.room - a.room);
  const routeOf = (item: VanPlan) => lists.find((list) => list.runId === item.runId)?.name ?? every.find((list) => list.runId === item.runId)?.name ?? 'the other route';

  // Each home route's own van first, for lists nobody has decided about yet.
  const bySize = [...lists].sort((a, b) => b.riders.length - a.riders.length || a.name.localeCompare(b.name));
  const open = bySize.filter((list) => !vans.some((item) => covers(item, list.runId)));
  const chosen = own ?? pickOwn(open, pool, [...busy, ...vans.flatMap((item) => every.filter((list) => list.runId === item.runId).map((list) => busyWith(item, list)))]);
  for (const list of open) {
    const pick = chosen.get(list.runId);
    if (pick) vans.push({ ...pick, loads: pick.loads.map((load) => ({ ...load })) });
  }

  // Nearly empty: ride with a neighbour, and the van stays home.
  for (const list of [...open].reverse()) {
    if (list.riders.length >= rules.small) continue;
    const mine = vans.filter((item) => covers(item, list.runId));
    if (mine.some((item) => item.loads.some((load) => load.runId !== list.runId))) continue;
    const host = neighbours(list).find(({ room }) => room >= list.riders.length);
    if (!host) continue;
    mine.forEach((item) => vans.splice(vans.indexOf(item), 1));
    host.item.loads = [...(host.item.loads.some((load) => load.runId === host.item.runId) ? [] : [{ runId: host.item.runId, points: null }]), ...host.item.loads, { runId: list.runId, points: null }];
    say('join', list, `Only ${students(list.riders.length)} on ${list.name}. They can ride with ${routeOf(host.item)} in ${num(host.item.vanId)}.`);
  }

  for (const list of bySize) {
    const total = list.riders.length;
    // No van of its own free: pick closest free van with enough seats.
    if (!vans.some((item) => covers(item, list.runId))) {
      const ranked = rankedFree(list, true);
      const host = neighbours(list).find(({ room }) => room >= total);
      const fitting = ranked.find(({ item }) => item.seats >= total);
      const pick = fitting ?? (host ? undefined : [...ranked].sort((a, b) => b.item.seats - a.item.seats || compareByProximity(a.item, b.item, a.prox, b.prox, true))[0]);
      if (pick) {
        add(pick.item, list);
        const hint = standbyHint(pick.prox);
        say('other', list, `${list.name} has no van of its own free. ${num(pick.item.id)} (${pick.item.seats} seats${hint ? `, ${hint}` : ''}) is.`);
      } else if (host) {
        host.item.loads = [...(host.item.loads.some((load) => load.runId === host.item.runId) ? [] : [{ runId: host.item.runId, points: null }]), ...host.item.loads, { runId: list.runId, points: null }];
        say('join', list, `No van is free for ${list.name}. ${num(host.item.vanId)} from ${routeOf(host.item)} has room for all ${total}.`);
      } else {
        say('none', list, `No van is free for ${list.name}: ${students(total)} waiting.`);
        continue;
      }
    }

    for (let tries = 0; tries < 6; tries += 1) {
      const short = shortOf(list);
      if (!short) break;
      const mine = vans.filter((item) => covers(item, list.runId));
      const only = mine.length === 1 && !mine[0].started && mine[0].loads.every((load) => load.runId === list.runId) ? mine[0] : null;

      const bigger = only ? rankedFree(list, true).find(({ item }) => item.seats >= total) ?? null : null;
      if (only && bigger) {
        vans.splice(vans.indexOf(only), 1);
        add(bigger.item, list);
        const hint = standbyHint(bigger.prox);
        say('bigger', list, `${students(total)} on ${list.name}, and ${num(only.vanId)} has ${seatsOf(only.vanId)} seats. Use ${bigger.item.number} (${bigger.item.seats} seats${hint ? `, ${hint}` : ''}) instead.`);
        continue;
      }

      const second = closestFit(list, short, false);
      if (second) {
        const split = only ? splitStops(list, seatsOf(only.vanId), second.item.seats) : null;
        if (split && only) {
          only.loads = [{ runId: list.runId, points: split.first }];
          add(second.item, list, split.second);
          const names = list.stops.filter((stop) => split.second.includes(stop.id) && at(list, stop.id) > 0).map((stop) => stop.name);
          say('second', list, `${students(total)} on ${list.name}, and ${num(only.vanId)} has ${seatsOf(only.vanId)} seats. Add ${withHint(second.item.number, second.prox)} for ${names.join(', ')}.`);
        } else {
          add(second.item, list);
          const hint = standbyHint(second.prox);
          say('second', list, `${students(short)} on ${list.name} ${short === 1 ? 'has' : 'have'} no seat. Add ${second.item.number} (${second.item.seats} seats${hint ? `, ${hint}` : ''}).`);
        }
        continue;
      }

      const host = neighbours(list).map((option) => ({ ...option, points: stopsToMove(list, short, option.room) })).find((option) => option.points?.length);
      if (host?.points) {
        host.item.loads = [...(host.item.loads.some((load) => load.runId === host.item.runId) ? [] : [{ runId: host.item.runId, points: null }]), ...host.item.loads, { runId: list.runId, points: host.points }];
        const moved = new Set(host.points);
        for (const item of mine) {
          if (item.started) continue;
          item.loads = item.loads
            .map((load) => (load.runId === list.runId ? { runId: load.runId, points: (load.points ?? list.stops.map((stop) => stop.id)).filter((stop) => !moved.has(stop)) } : load))
            .filter((load) => !load.points || load.points.length > 0);
        }
        for (let i = vans.length - 1; i >= 0; i -= 1) {
          if (vans[i].loads.length === 0) vans.splice(i, 1);
        }
        const count = host.points.reduce((sum, stop) => sum + at(list, stop), 0);
        say('spare', list, `${list.name} is full. ${students(count)} from ${list.stops.filter((stop) => moved.has(stop.id)).map((stop) => stop.name).join(', ')} can ride in ${num(host.item.vanId)} with ${routeOf(host.item)}.`);
        continue;
      }
      say('none', list, `${students(short)} on ${list.name} ${short === 1 ? 'has' : 'have'} no seat, and no van is free.`);
      break;
    }
  }
  return { vans, fixes };
}

/* ---------- the whole day ---------- */

/**
 * Every shift of the day together, so no van or driver is promised twice.
 * `decided` are the shifts' vans already published or kept by the office.
 */
export function planDay({ shifts, pool, busy, decided, rules }: { shifts: { id: string; lists: BoardList[] }[]; pool: PoolVan[]; busy: Busy[]; decided: Map<string, VanPlan[]>; rules: Rules }): Map<string, ShiftPlan> {
  const everyList = shifts.flatMap((shift) => shift.lists);
  const listOf = new Map(everyList.map((list) => [list.runId, list]));
  const asBusy = (vans: VanPlan[]) => vans.flatMap((van) => (listOf.has(van.runId) ? [busyWith(van, listOf.get(van.runId)!)] : []));
  const fixed = [...decided.values()].flat();
  const open = everyList.filter((list) => !fixed.some((van) => covers(van, list.runId)));
  const own = pickOwn(open, pool, [...busy, ...asBusy(fixed)]);

  const result = new Map<string, ShiftPlan>();
  const riders = (shift: { lists: BoardList[] }) => shift.lists.reduce((sum, list) => sum + list.riders.length, 0);
  const seats = new Map(pool.map((van) => [van.id, van.seats]));
  // Spare vans go first to the shift that would leave the most students standing, not simply the busiest one.
  const standing = (shift: { id: string; lists: BoardList[] }) =>
    shift.lists.filter((list) => !(decided.get(shift.id) ?? []).some((van) => covers(van, list.runId))).reduce((sum, list) => {
      const room = seats.get(own.get(list.runId)?.vanId ?? '') ?? 0;
      return sum + Math.max(0, list.riders.length - room);
    }, 0);
  for (const shift of [...shifts].sort((a, b) => standing(b) - standing(a) || riders(b) - riders(a))) {
    const others = shifts.filter((other) => other.id !== shift.id).flatMap((other) =>
      asBusy(result.get(other.id)?.vans ?? [...(decided.get(other.id) ?? []), ...other.lists.flatMap((list) => own.get(list.runId) ?? [])]),
    );
    result.set(shift.id, suggestShift({ lists: shift.lists, pool, busy: [...busy, ...others], base: decided.get(shift.id) ?? null, rules, own }));
  }
  return result;
}

/** Vans or drivers who can't get from one trip to the next in time, in words. */
export function lateVans(trips: { van: VanPlan; list: BoardList; number: string; driver: string }[]): { runIds: string[]; text: string }[] {
  const found: { runIds: string[]; text: string }[] = [];
  trips.forEach((a, index) => {
    for (const b of trips.slice(index + 1)) {
      const sameVan = a.van.vanId === b.van.vanId;
      if (!sameVan && a.van.driverId !== b.van.driverId) continue;
      if (canDoBoth(a.list, b.list)) continue;
      const [first, next] = ends(a.list).start <= ends(b.list).start ? [a, b] : [b, a];
      const who = sameVan ? first.number : first.driver;
      found.push({ runIds: [first.list.runId, next.list.runId], text: `${who} can’t do both: ready again at about ${said(readyFor(first.list, next.list))}, but the next trip, for ${next.list.name}, starts at ${said(ends(next.list).start)}.` });
    }
  });
  return found;
}
const said = (minutes: number) => `${((Math.floor(minutes / 60) + 11) % 12) + 1}:${String(minutes % 60).padStart(2, '0')} ${minutes % 1440 < 720 ? 'AM' : 'PM'}`;
