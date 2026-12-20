import type { TripLeg } from '@/lib/ops/trip-messages';
import { isoWeekday } from '@/lib/schedule-cutoffs';
import { buildBoard, toSaved, type Board, type BoardInput, type SavedVan } from '@/lib/board/day';
import type { BoardRider } from '@/lib/board/plan';
import { resolveStandby, standbyText, type GeoPoint, type StandbyPlace } from '@/lib/board/standby';
import { runProblems, runsOn, suggestVans, type Run, type RunChoice, type Van } from './plan';
import { hhmm, nearestRun, riderTime, runOptions } from './timetable';

/**
 * One day of runs for the office: who picked what, which vans are on it, and
 * who still has no run. Pure, so the planning screen, the nightly job and the
 * tests all see the same day. The database has the last word when publishing.
 */

export type DayStudent = { id: string; full_name: string | null; gender?: string | null; photo_path?: string | null; route_id: string | null; pickup_point_id: string | null };
export type DayPick = { student_id: string; pickup_point_id: string | null; morning_departure: string | null; evening_departure: string | null; morning_run_id?: string | null; evening_run_id?: string | null };
export type DayTripRow = { id: string; run_id: string; leg: TripLeg; name: string; starts_at: string | null; coaster_id: string | null; driver_id: string | null; started_at: string | null; finished_at: string | null; headcount?: number | null };
export type DayRideRow = { student_id: string; leg: TripLeg; run_id: string; trip_id: string | null; status: string; walk_on: boolean; stop_name: string | null; stop_time: string | null };

export type DayInput = {
  date: string;
  holiday: string | null;
  runs: Run[];
  students: DayStudent[];
  /** That weekday's rows only. */
  picks: DayPick[];
  /** Not riding or paused that day. */
  offIds: Iterable<string>;
  trips: DayTripRow[];
  rides: DayRideRow[];
  /** The older daily list that day (it also follows each rider's morning run). */
  daily: { student_id: string; coaster_id: string | null; driver_id: string | null }[];
  coasters: {
    id: string;
    coaster_number: string;
    seat_capacity: number | null;
    maintenance_status: string | null;
    home_route_id?: string | null;
    sector_id?: string | null;
    standby_home_route_id?: string | null;
    standby_sector_id?: string | null;
    standby_label?: string | null;
    standby_lat?: number | null;
    standby_lng?: number | null;
  }[];
  drivers: {
    id: string;
    full_name: string;
    usual_vehicle_id: string | null;
    standby_home_route_id?: string | null;
    standby_sector_id?: string | null;
    standby_label?: string | null;
    standby_lat?: number | null;
    standby_lng?: number | null;
  }[];
  awayDriverIds: Iterable<string>;
  extras: { id: string; student_id: string; note: string | null }[];
  stops: { id: string; name: string; latitude?: number | null; longitude?: number | null }[];
  campuses: { id: string; name: string }[];
  /** The sector board; null before its database update. */
  board?: BoardInput | null;
};

export type DayRider = { id: string; name: string; photoPath?: string | null; stopId?: string | null; campusId?: string | null; gender?: string | null; stop: string; time: string | null; off: boolean; status: string; tripId: string | null; walkOn: boolean };
export type DayVan = {
  id: string;
  number: string;
  seats: number;
  usualDriverId: string | null;
  out: boolean;
  homeRouteId?: string | null;
  sectorId?: string | null;
  standby?: StandbyPlace | null;
  standbyLabel?: string | null;
};
export type DayDriver = { id: string; name: string; away: boolean; standby?: StandbyPlace | null; standbyLabel?: string | null };
export type DayTrip = { id: string; runId: string; vanId: string | null; driverId: string | null; startedAt: string | null; finishedAt: string | null; /** Students the driver counted inside before leaving. */ headcount: number | null };
/** Booked the day without a run that can take them, or asked for an extra day. */
export type LooseRider = {
  studentId: string;
  name: string;
  campus: string;
  stop: string;
  /** Legs that need a run, with the time they asked for, and the runs that serve them. */
  legs: { leg: TripLeg; time: string | null; was: string | null; options: { runId: string; time: string }[]; suggested: string | null }[];
  extra: { id: string; note: string | null } | null;
};

export type RunDay = {
  date: string;
  holiday: string | null;
  /** The office has at least one run that is switched on. */
  inUse: boolean;
  runs: (Run & { riders: DayRider[] })[];
  vans: DayVan[];
  drivers: DayDriver[];
  trips: DayTrip[];
  suggested: { runId: string; vanId: string; driverId: string; loads?: SavedVan['loads'] }[];
  /** Runs made from shifts, with their vans planned together. Null without any. */
  board: Board | null;
  campuses: { id: string; name: string }[];
  loose: LooseRider[];
  /** Riders on the older list, by van: a driver on runs doesn't see them, so the two mustn't mix. */
  older: { vanId: string | null; driverId: string | null; name: string }[];
};

const DEFAULT_SEATS = 28;
const LEGS: TripLeg[] = ['morning', 'evening'];
const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);

export function buildRunDay(input: DayInput): RunDay {
  const base = { date: input.date, holiday: input.holiday, inUse: input.runs.some((run) => run.active && runProblems(run).length === 0) };
  if (input.holiday) return { ...base, runs: [], vans: [], drivers: [], trips: [], suggested: [], loose: [], older: [], board: null, campuses: [] };

  const weekday = isoWeekday(input.date);
  const off = new Set(input.offIds);
  const away = new Set(input.awayDriverIds);
  const students = new Map(input.students.map((student) => [student.id, student]));
  const stopName = new Map(input.stops.map((stop) => [stop.id, stop.name]));
  const campusName = new Map(input.campuses.map((campus) => [campus.id, campus.name]));
  const runById = new Map(input.runs.map((run) => [run.id, run]));
  const rideOf = new Map(input.rides.map((ride) => [`${ride.student_id}:${ride.leg}`, ride]));
  const person = (id: string) => students.get(id)?.full_name?.trim() || 'Student';

  const choices: RunChoice[] = [];
  const riders = new Map<string, DayRider[]>();
  const add = (runId: string, rider: DayRider) => riders.set(runId, [...(riders.get(runId) ?? []), rider]);
  const loose: LooseRider[] = [];
  const seen = new Set<string>();

  for (const pick of input.picks) {
    const student = students.get(pick.student_id);
    if (!student) continue;
    const stopId = pick.pickup_point_id ?? student.pickup_point_id;
    const campusId = student.route_id;
    const legs: LooseRider['legs'] = [];
    for (const leg of LEGS) {
      const runId = (leg === 'morning' ? pick.morning_run_id : pick.evening_run_id) ?? null;
      const asked = hhmm(leg === 'morning' ? pick.morning_departure : pick.evening_departure);
      if (!runId && !asked) continue;
      const run = runId ? runById.get(runId) : undefined;
      const time = run ? riderTime(run, stopId, campusId) : null;
      const ride = rideOf.get(`${student.id}:${leg}`);
      if (run && time && runsOn(run, weekday)) {
        seen.add(`${student.id}:${leg}`);
        choices.push({ studentId: student.id, runId: run.id, stopId, campusId });
        const placed = ride?.run_id === run.id ? ride : undefined;
        add(run.id, { id: student.id, name: person(student.id), photoPath: student.photo_path ?? null, stopId, campusId, gender: student.gender ?? null, stop: stopName.get(stopId ?? '') ?? 'Stop not set', time, off: off.has(student.id) || placed?.status === 'skipped', status: placed?.status ?? 'booked', tripId: placed?.trip_id ?? null, walkOn: false });
        continue;
      }
      // Already on a van that day (a driver added them, or an older plan): nothing to fix.
      if (off.has(student.id) || (ride?.trip_id && ride.status !== 'booked')) continue;
      const options = runOptions(input.runs, leg, input.date, stopId, campusId);
      legs.push({ leg, time: asked, was: run?.name ?? null, options: options.map((option) => ({ runId: option.run.id, time: option.time })), suggested: nearestRun(options, asked) });
    }
    if (legs.length) loose.push({ studentId: student.id, name: person(student.id), campus: campusName.get(campusId ?? '') ?? 'Campus not set', stop: stopName.get(stopId ?? '') ?? 'Stop not set', legs, extra: null });
  }

  // Walk-ons and rides left from before a change: shown where they really are.
  for (const ride of input.rides) {
    if (seen.has(`${ride.student_id}:${ride.leg}`) || !students.has(ride.student_id) || !ride.trip_id) continue;
    if (!ride.walk_on && loose.some((item) => item.studentId === ride.student_id && item.legs.some((need) => need.leg === ride.leg))) continue;
    add(ride.run_id, { id: ride.student_id, name: person(ride.student_id), photoPath: students.get(ride.student_id)?.photo_path ?? null, gender: students.get(ride.student_id)?.gender ?? null, stop: ride.stop_name ?? 'Stop not set', time: hhmm(ride.stop_time), off: ride.status === 'skipped', status: ride.status, tripId: ride.trip_id, walkOn: ride.walk_on });
  }

  const picked = new Set(input.picks.map((pick) => pick.student_id));
  for (const extra of input.extras) {
    const student = students.get(extra.student_id);
    if (!student || picked.has(student.id) || off.has(student.id)) continue;
    const legs = LEGS.map((leg) => ({
      leg, time: null, was: null, suggested: null,
      options: runOptions(input.runs, leg, input.date, student.pickup_point_id, student.route_id).map((option) => ({ runId: option.run.id, time: option.time })),
    }));
    loose.push({ studentId: student.id, name: person(student.id), campus: campusName.get(student.route_id ?? '') ?? 'Campus not set', stop: stopName.get(student.pickup_point_id ?? '') ?? 'Stop not set', legs, extra: { id: extra.id, note: extra.note } });
  }

  const tripRuns = new Set(input.trips.map((trip) => trip.run_id));
  const runs = input.runs
    .filter((run) => tripRuns.has(run.id) || (riders.get(run.id)?.length ?? 0) > 0 || (runsOn(run, weekday) && runProblems(run).length === 0))
    .map((run) => ({ ...run, riders: (riders.get(run.id) ?? []).sort((a, b) => (a.time ?? '99').localeCompare(b.time ?? '99') || byName(a, b)) }));

  const driverOf = new Map(input.drivers.filter((driver) => driver.usual_vehicle_id).map((driver) => [driver.usual_vehicle_id!, driver]));
  const homeRouteNames = new Map((input.board?.homeRoutes ?? []).map((route) => [route.id, route.name]));
  const sectorNames = new Map((input.board?.sectors ?? []).map((sector) => [sector.id, sector.name]));
  const placeNames = { homeRoute: (id: string) => homeRouteNames.get(id), sector: (id: string) => sectorNames.get(id) };
  const toStandby = (row?: { standby_home_route_id?: string | null; standby_sector_id?: string | null; standby_label?: string | null; standby_lat?: number | null; standby_lng?: number | null } | null): StandbyPlace | null =>
    row
      ? {
          homeRouteId: row.standby_home_route_id ?? null,
          sectorId: row.standby_sector_id ?? null,
          label: row.standby_label ?? null,
          lat: row.standby_lat ?? null,
          lng: row.standby_lng ?? null,
        }
      : null;

  const vans: DayVan[] = input.coasters
    .filter((coaster) => coaster.maintenance_status !== 'retired')
    .map((coaster) => {
      const usualDriver = driverOf.get(coaster.id) ?? null;
      const standby = resolveStandby(toStandby(coaster), toStandby(usualDriver));
      return {
        id: coaster.id,
        number: coaster.coaster_number,
        seats: coaster.seat_capacity ?? DEFAULT_SEATS,
        usualDriverId: usualDriver?.id ?? null,
        out: (coaster.maintenance_status ?? 'active') !== 'active',
        homeRouteId: coaster.home_route_id ?? null,
        sectorId: coaster.sector_id ?? null,
        standby,
        standbyLabel: standbyText(standby, placeNames),
      };
    })
    .sort((a, b) => a.number.localeCompare(b.number));
  const drivers: DayDriver[] = input.drivers
    .map((driver) => {
      const standby = resolveStandby(toStandby(driver));
      return { id: driver.id, name: driver.full_name, away: away.has(driver.id), standby, standbyLabel: standbyText(standby, placeNames) };
    })
    .sort(byName);
  const trips: DayTrip[] = input.trips.map((trip) => ({ id: trip.id, runId: trip.run_id, vanId: trip.coaster_id, driverId: trip.driver_id, startedAt: trip.started_at, finishedAt: trip.finished_at, headcount: trip.headcount ?? null }));

  const older = input.daily
    .filter((row) => !rideOf.get(`${row.student_id}:morning`)?.trip_id)
    .map((row) => ({ vanId: row.coaster_id, driverId: row.driver_id, name: person(row.student_id) }));
  const free: Van[] = vans.flatMap((van) => {
    const driver = drivers.find((item) => item.id === van.usualDriverId);
    const onOlder = older.some((row) => row.vanId === van.id || (driver && row.driverId === driver.id));
    return van.out || !driver || driver.away || onOlder ? [] : [{ id: van.id, number: van.number, seats: van.seats, driverId: driver.id, driverName: driver.name }];
  });
  const taken = trips.flatMap((trip) => {
    const van = vans.find((item) => item.id === trip.vanId);
    return van ? [{ runId: trip.runId, van: { id: van.id, number: van.number, seats: van.seats, driverId: trip.driverId ?? '', driverName: '' } }] : [];
  });
  // Runs from shifts are planned together on the sector board; the rest one by one.
  const onBoard = new Set<string>();
  let board: Board | null = null;
  if (input.board && runs.some((run) => run.fromShift?.shiftId)) {
    const needSeats = new Map(runs.map((run) => [run.id, run.riders.filter((rider) => expected([rider]) > 0).map((rider): BoardRider => ({
      id: rider.id, name: rider.name, photoPath: rider.photoPath ?? null, stopId: rider.stopId ?? null, campusId: rider.campusId ?? null, time: rider.time, vanId: trips.find((trip) => trip.id === rider.tripId)?.vanId ?? null,
    }))]));
    const home = new Map(input.coasters.map((coaster) => [coaster.id, coaster]));
    const stopCoords = new Map<string, GeoPoint>();
    for (const stop of input.stops) {
      if (typeof stop.latitude === 'number' && typeof stop.longitude === 'number' && Number.isFinite(stop.latitude) && Number.isFinite(stop.longitude)) {
        stopCoords.set(stop.id, { lat: stop.latitude, lng: stop.longitude });
      }
    }
    board = buildBoard({
      date: input.date, input: input.board, runs, riders: needSeats, trips,
      // Every van, for its seats; only one whose usual driver is working can be suggested.
      pool: vans.map((van) => ({
        id: van.id,
        number: van.number,
        seats: van.seats,
        driverId: free.find((item) => item.id === van.id)?.driverId ?? null,
        homeRouteId: home.get(van.id)?.home_route_id ?? null,
        sectorId: home.get(van.id)?.sector_id ?? null,
        standby: van.standby ?? null,
      })),
      working: new Set([...vans.filter((van) => !van.out).map((van) => van.id), ...drivers.filter((driver) => !driver.away).map((driver) => driver.id)]),
      stopCoords,
      campusNames: campusName,
    });
    board.shifts.forEach((shift) => shift.lists.forEach((list) => onBoard.add(list.runId)));
  }
  const fromBoard = (board?.shifts ?? []).flatMap((shift) => toSaved(shift.vans).map((van) => ({ runId: van.run_id, vanId: van.coaster_id, driverId: van.driver_id, loads: van.loads })));
  const isOut = (item: { runId: string; vanId: string }) => trips.some((trip) => trip.runId === item.runId && trip.vanId === item.vanId);
  const byHand = runs.filter((run) => !onBoard.has(run.id));
  const boardTaken = fromBoard.filter((item) => !isOut(item)).map((item) => ({ runId: item.runId, van: { id: item.vanId, number: '', seats: 0, driverId: item.driverId, driverName: '' } }));
  const need = new Map(byHand.map((run) => [run.id, expected(run.riders)]));
  const suggested: RunDay['suggested'] = [
    ...fromBoard.filter((item) => !isOut(item)),
    ...suggestVans(byHand, need, free, [...taken, ...boardTaken], runs.filter((run) => onBoard.has(run.id))).flatMap((pick) =>
      pick.vans.filter((van) => !taken.some((item) => item.runId === pick.runId && item.van.id === van.id)).map((van) => ({ runId: pick.runId, vanId: van.id, driverId: van.driverId })),
    ),
  ];

  return { ...base, runs, vans, drivers, trips, suggested, loose: loose.sort(byName), older, board, campuses: input.campuses };
}

/** Riders who need a seat: everyone except those not riding, or who told us they aren't coming. */
export const expected = (riders: Pick<DayRider, 'off' | 'status'>[]) => riders.filter((rider) => !rider.off && rider.status !== 'told' && rider.status !== 'missed').length;

/** A shift whose vans are already out, with changes to send: the vans again, and any no longer used. */
const boardChanges = (day: RunDay) => (day.board?.shifts ?? []).filter((shift) => shift.published && shift.fixes.length);

/**
 * What the nightly job publishes: the office's vans, plus the suggestions.
 * A published van whose riders changed (a joined list, say) is sent again.
 */
export const suggestedTrips = (day: RunDay) => {
  const changed = boardChanges(day).flatMap((shift) => toSaved(shift.vans.filter((van) => !van.started)));
  const fresh = day.suggested.filter((item) => !changed.some((van) => van.run_id === item.runId && van.coaster_id === item.vanId));
  return [...fresh.map((item) => ({ run_id: item.runId, coaster_id: item.vanId, driver_id: item.driverId, ...(item.loads ? { loads: item.loads } : {}) })), ...changed];
};

/** Published vans of a shift that its plan no longer uses. One on the road stays. */
export const droppedTrips = (day: RunDay, shifts: { lists: { runId: string }[]; vans: { vanId: string; runId: string }[] }[] = boardChanges(day)) =>
  shifts.flatMap((shift) =>
    day.trips.filter((trip) => !trip.startedAt && shift.lists.some((list) => list.runId === trip.runId) && !shift.vans.some((van) => van.vanId === trip.vanId && van.runId === trip.runId)).map((trip) => trip.id),
  );
