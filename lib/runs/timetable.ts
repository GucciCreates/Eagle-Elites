import type { SupabaseClient } from '@supabase/supabase-js';
import { isoWeekday } from '@/lib/schedule-cutoffs';
import type { TripLeg } from '@/lib/ops/trip-messages';
import { runProblems, runsOn, runStart, type Run } from './plan';

/** Reading the office's runs, and which of them a rider can take. */

type Named = { name: string | null } | { name: string | null }[] | null;
export type RunRow = {
  id: string;
  name: string;
  leg: TripLeg;
  weekdays: number[] | null;
  active: boolean;
  from_shift?: boolean;
  kept_off?: boolean;
  home_route_id?: string | null;
  sector_id?: string | null;
  shift_id?: string | null;
  run_stops: { kind: 'stop' | 'campus'; pickup_point_id: string | null; route_id: string | null; position: number; stop_time: string | null; pickup_points: Named; routes: Named }[] | null;
};
export const RUN_COLUMNS = 'id, name, leg, weekdays, active, run_stops(kind, pickup_point_id, route_id, position, stop_time, pickup_points(name), routes(name))';
/** With what the sector board adds (20261223000000_sector_board.sql). */
const BOARD_COLUMNS = `${RUN_COLUMNS}, from_shift, kept_off, home_route_id, sector_id, shift_id`;

const nameOf = (value: Named) => (Array.isArray(value) ? value[0] : value)?.name ?? null;
export const hhmm = (time: string | null | undefined) => (time ? time.slice(0, 5) : null);

export function toRuns(rows: RunRow[]): Run[] {
  return rows
    .map((row) => ({
      id: row.id,
      name: row.name,
      leg: row.leg,
      weekdays: row.weekdays?.length ? row.weekdays : null,
      active: row.active,
      fromShift: row.from_shift ? { homeRouteId: row.home_route_id ?? null, sectorId: row.sector_id ?? null, shiftId: row.shift_id ?? null, keptOff: Boolean(row.kept_off) } : null,
      stops: (row.run_stops ?? [])
        .map((stop) => ({
          kind: stop.kind,
          placeId: (stop.kind === 'stop' ? stop.pickup_point_id : stop.route_id) ?? '',
          name: nameOf(stop.kind === 'stop' ? stop.pickup_points : stop.routes) ?? (stop.kind === 'stop' ? 'Stop' : 'Campus'),
          position: stop.position,
          time: hhmm(stop.stop_time),
        }))
        .sort((a, b) => a.position - b.position),
    }))
    .sort(byStart);
}

/** Mornings first, then by the time they start. */
export const byStart = (a: Run, b: Run) =>
  (a.leg === b.leg ? 0 : a.leg === 'morning' ? -1 : 1) || (runStart(a) ?? '99').localeCompare(runStart(b) ?? '99') || a.name.localeCompare(b.name);

/** A missing column: the sector board's database update isn't in yet. */
const olderDatabase = (error: { message: string } | null) => /column .* does not exist|could not find .* column/i.test(error?.message ?? '');

/**
 * The timetable; empty before the database update that adds runs, or before
 * the office makes one. With a campus, only the runs that go there: a student
 * needs no others, and there can be hundreds.
 */
export async function fetchRuns(supabase: SupabaseClient, campusId?: string | null): Promise<{ runs: Run[]; error: string | null }> {
  const read = (columns: string) => {
    const query = supabase.from('runs').select(campusId ? `${columns}, going:run_stops!inner(route_id)` : columns);
    return (campusId ? query.eq('going.route_id', campusId) : query).limit(1000);
  };
  let { data, error } = await read(BOARD_COLUMNS);
  if (olderDatabase(error)) ({ data, error } = await read(RUN_COLUMNS));
  return { runs: error ? [] : toRuns((data ?? []) as unknown as RunRow[]), error: error?.message ?? null };
}

/** When this rider has to be at their stop (morning) or gate (return); null when the run doesn't serve them. */
export function riderTime(run: Pick<Run, 'leg' | 'stops'>, stopId: string | null, campusId: string | null): string | null {
  const stop = run.stops.find((item) => item.kind === 'stop' && item.placeId === stopId);
  const campus = run.stops.find((item) => item.kind === 'campus' && item.placeId === campusId);
  if (!stop || !campus) return null;
  return run.leg === 'morning' ? stop.time : campus.time;
}

export type RunOption = { run: Run; time: string };

/** Runs a rider can take that day, earliest first. A full run is still offered: the office sees the demand and adds a van. */
export function runOptions(runs: Run[], leg: TripLeg, date: string, stopId: string | null, campusId: string | null): RunOption[] {
  const weekday = isoWeekday(date);
  return runs
    .filter((run) => run.leg === leg && runsOn(run, weekday) && runProblems(run).length === 0)
    .flatMap((run) => {
      const time = riderTime(run, stopId, campusId);
      return time ? [{ run, time }] : [];
    })
    .sort((a, b) => a.time.localeCompare(b.time) || a.run.name.localeCompare(b.run.name));
}

const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

/** The run closest to a time the rider asked for before runs existed. */
export function nearestRun(options: RunOption[], time: string | null): string | null {
  if (!time || !options.length) return null;
  const wanted = minutes(time);
  return options.reduce((best, option) => (Math.abs(minutes(option.time) - wanted) < Math.abs(minutes(best.time) - wanted) ? option : best)).run.id;
}

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
/** [1,2,3,4,5] → "Mon to Fri"; null → "Every day". */
export function weekdaysLabel(weekdays: number[] | null) {
  if (!weekdays?.length || weekdays.length === 7) return 'Every day';
  const days = [...weekdays].sort((a, b) => a - b);
  const inARow = days.length > 2 && days.every((day, index) => index === 0 || day === days[index - 1] + 1);
  return inARow ? `${WEEKDAYS[days[0] - 1]} to ${WEEKDAYS[days[days.length - 1] - 1]}` : days.map((day) => WEEKDAYS[day - 1]).join(', ');
}

const DAY_NUMBERS: Record<string, number> = { Monday: 1, Tuesday: 2, Wednesday: 3, Thursday: 4, Friday: 5, Saturday: 6, Sunday: 7 };

/**
 * Whether runs alone can give this rider a time on every day they ride, both
 * ways, from every stop they use. Then the old time lists (departure_slots,
 * time_options) are never shown to them and needn't be loaded. When in doubt
 * (no stop, no campus) the answer is no, so nothing a rider needs is skipped.
 */
export function runsCoverRider(runs: Run[], campusId: string | null, stopIds: (string | null | undefined)[], classDays: string[] = []): boolean {
  const stops = [...new Set(stopIds.filter((id): id is string => Boolean(id)))];
  if (!campusId || !stops.length || !runs.length) return false;
  const days = classDays.map((day) => DAY_NUMBERS[day]).filter(Boolean);
  const weekdays = days.length ? days : [1, 2, 3, 4, 5];
  const legs: TripLeg[] = ['morning', 'evening'];
  return legs.every((leg) =>
    weekdays.every((weekday) =>
      stops.every((stopId) => runs.some((run) => run.leg === leg && runsOn(run, weekday) && runProblems(run).length === 0 && riderTime(run, stopId, campusId) !== null)),
    ),
  );
}
