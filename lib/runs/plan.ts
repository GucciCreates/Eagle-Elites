import type { TripLeg } from '@/lib/ops/trip-messages';

/**
 * Planning a day of runs: how many riders picked each run, which vans fit,
 * and what is wrong with a timetable. Pure functions for the office screens.
 * The database (20261214000000_runs.sql) has the last word when publishing.
 */

export type RunStop = {
  kind: 'stop' | 'campus';
  /** pickup_point_id for a stop, route_id for a campus. */
  placeId: string;
  name: string;
  position: number;
  /** "07:10"; empty for drop-offs and morning campuses without a time. */
  time: string | null;
};

export type Run = {
  id: string;
  name: string;
  leg: TripLeg;
  weekdays: number[] | null;
  active: boolean;
  stops: RunStop[];
  /** Made by the app from a shift and a home route (the sector board), not by hand. Parts are null once the office deletes them. */
  fromShift?: { homeRouteId: string | null; sectorId: string | null; shiftId: string | null; keptOff: boolean } | null;
};

/** A student's pick for one run on one day. */
export type RunChoice = { studentId: string; runId: string; stopId: string | null; campusId: string | null };

export type Van = { id: string; number: string; seats: number; driverId: string; driverName: string };

const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
const byPosition = (a: RunStop, b: RunStop) => a.position - b.position;

/**
 * Each campus keeps its own list of stops, so a run shared by two campuses has
 * "G-11" twice: once for each. To the van, and on screen, it is one stop.
 */
export const samePlace = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Does this run go on that weekday (1 = Monday … 7 = Sunday)? */
export const runsOn = (run: Pick<Run, 'active' | 'weekdays'>, isoWeekday: number) =>
  run.active && (!run.weekdays?.length || run.weekdays.includes(isoWeekday));

/** When riders first have to be there: first stop (morning) or first gate (return). */
export function runStart(run: Pick<Run, 'leg' | 'stops'>): string | null {
  const kind = run.leg === 'morning' ? 'stop' : 'campus';
  const times = run.stops.flatMap((stop) => (stop.kind === kind && stop.time ? [stop.time] : [])).sort();
  return times[0] ?? null;
}

/** What the office still has to fix before students can pick this run. */
export function runProblems(run: Pick<Run, 'leg' | 'stops'>): string[] {
  const stops = run.stops.filter((stop) => stop.kind === 'stop').sort(byPosition);
  const campuses = run.stops.filter((stop) => stop.kind === 'campus').sort(byPosition);
  const timed = run.leg === 'morning' ? stops : campuses;
  const problems: string[] = [];
  if (!stops.length) problems.push('Add at least one stop.');
  if (!campuses.length) problems.push('Add at least one campus.');
  for (const stop of timed) if (!stop.time) problems.push(`Set a time for ${stop.name}.`);
  const withTimes = timed.filter((stop) => stop.time);
  withTimes.forEach((stop, index) => {
    const before = withTimes[index - 1];
    // Gates side by side can share a time; two stops on the road can't.
    const late = run.leg === 'evening' ? stop.time! < (before?.time ?? '') : stop.time! <= (before?.time ?? '');
    if (before && !samePlace(before.name, stop.name) && late) problems.push(`${stop.name} comes after ${before.name}, so its time must be later.`);
  });
  return problems;
}

export type Demand = {
  riders: number;
  /** Riders at each stop, in route order. Empty stops stay in, with 0. */
  stops: { id: string; name: string; time: string | null; riders: number }[];
  /** Picked this run, but their stop or campus has since been taken off it. */
  strays: string[];
};

export function runDemand(run: Run, choices: RunChoice[]): Demand {
  const mine = choices.filter((choice) => choice.runId === run.id);
  const places = new Set(run.stops.map((stop) => `${stop.kind}:${stop.placeId}`));
  const stops: Demand['stops'] = [];
  for (const stop of run.stops.filter((item) => item.kind === 'stop').sort(byPosition)) {
    const riders = mine.filter((choice) => choice.stopId === stop.placeId).length;
    const same = stops.find((item) => samePlace(item.name, stop.name));
    if (same) same.riders += riders;
    else stops.push({ id: stop.placeId, name: stop.name, time: stop.time, riders });
  }
  return {
    riders: mine.length,
    stops,
    strays: mine.filter((choice) => !places.has(`stop:${choice.stopId}`) || !places.has(`campus:${choice.campusId}`)).map((choice) => choice.studentId),
  };
}

/** Minutes a van is assumed busy after its last known time, to finish and get back. */
export const BUSY_AFTER = { morning: 60, evening: 90 } as const;

/** When the van is tied up by this run, in minutes of the day. */
export function runWindow(run: Pick<Run, 'leg' | 'stops'>): [number, number] | null {
  const times = run.stops.flatMap((stop) => (stop.time ? [minutes(stop.time)] : []));
  return times.length ? [Math.min(...times), Math.max(...times) + BUSY_AFTER[run.leg]] : null;
}

export function runsOverlap(a: Pick<Run, 'leg' | 'stops'>, b: Pick<Run, 'leg' | 'stops'>) {
  const [x, y] = [runWindow(a), runWindow(b)];
  return Boolean(x && y && x[0] < y[1] && y[0] < x[1]);
}

export type VanPick = { runId: string; vans: Van[]; seats: number; riders: number; short: number };

/**
 * A starting point for the office: for each run, the smallest free van that
 * holds everyone, or the biggest ones together when no single van does.
 * Busiest runs choose first. A van or driver is never on two runs at once.
 * `taken` are vans the office has already put on a run: they stay, and more
 * are only added where seats are still missing. `others` are runs planned
 * elsewhere (the sector board): `taken` may name them, they get no vans here.
 */
export function suggestVans(runs: Run[], riders: Map<string, number>, vans: Van[], taken: { runId: string; van: Van }[] = [], others: Run[] = []): VanPick[] {
  const busy = taken.flatMap(({ runId, van }) => [...runs, ...others].filter((run) => run.id === runId).map((run) => ({ van, run })));
  const picks = new Map<string, VanPick>();
  const order = [...runs].sort((a, b) => (riders.get(b.id) ?? 0) - (riders.get(a.id) ?? 0));
  for (const run of order) {
    const need = riders.get(run.id) ?? 0;
    const pick: VanPick = { runId: run.id, vans: taken.filter((item) => item.runId === run.id).map((item) => item.van), seats: 0, riders: need, short: 0 };
    pick.seats = pick.vans.reduce((sum, van) => sum + van.seats, 0);
    while (pick.seats < need) {
      const free = vans
        .filter((van) => van.seats > 0 && !pick.vans.some((used) => used.id === van.id || used.driverId === van.driverId))
        .filter((van) => !busy.some((taken) => (taken.van.id === van.id || taken.van.driverId === van.driverId) && runsOverlap(taken.run, run)))
        .sort((a, b) => a.seats - b.seats || a.number.localeCompare(b.number));
      const van = free.find((option) => option.seats >= need - pick.seats) ?? free[free.length - 1];
      if (!van) break;
      pick.vans.push(van);
      pick.seats += van.seats;
      busy.push({ van, run });
    }
    pick.short = Math.max(0, need - pick.seats);
    picks.set(run.id, pick);
  }
  return runs.map((run) => picks.get(run.id)!);
}

/** Vans or drivers the office has put on two runs at the same time. */
export function vanClashes(runs: Run[], chosen: { runId: string; van: Van }[]): string[] {
  const byId = new Map(runs.map((run) => [run.id, run]));
  const clashes = new Set<string>();
  chosen.forEach((a, index) => {
    for (const b of chosen.slice(index + 1)) {
      const [x, y] = [byId.get(a.runId), byId.get(b.runId)];
      if (!x || !y || (x.id !== y.id && !runsOverlap(x, y))) continue;
      const where = x.id === y.id ? `twice on ${x.name}` : `on ${x.name} and ${y.name} at the same time`;
      if (a.van.id === b.van.id) clashes.add(`${a.van.number} is ${where}.`);
      else if (a.van.driverId === b.van.driverId) clashes.add(`${a.van.driverName} is ${where}.`);
    }
  });
  return [...clashes];
}
