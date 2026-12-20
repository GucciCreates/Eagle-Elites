import type { Gender } from '@/lib/seating';
import type { TripLeg } from '@/lib/ops/trip-messages';
import { paddedTime } from '@/lib/dashboard/student';
import { campusLabel, routeEnds } from '@/lib/public/coverage';

/**
 * The driver's day as shifts: each one van run with its stops in order and the
 * riders at each stop. Pure functions; the phone screen and the offline queue
 * both build on these.
 *
 * Shifts come from the office's runs (`driver_day`). On a day without runs,
 * the older daily list becomes one morning and one return shift.
 */

export type RiderStatus = 'booked' | 'skipped' | 'boarded' | 'missed' | 'told';

export type ShiftRider = {
  /** run_riders.id, or the student's id on a day without runs. */
  id: string;
  studentId: string;
  name: string;
  gender?: Gender;
  photoPath?: string | null;
  phone: string | null;
  stopKey: string | null;
  campusKey: string | null;
  /** When this rider has to be there. */
  time: string | null;
  confirmed: boolean;
  walkOn: boolean;
  status: RiderStatus;
  /** Tapped "Absent" on this phone, not saved yet: it is when the van moves on. */
  absent?: boolean;
  arrivedAt: string | null;
  droppedAt: string | null;
};

export type Place = { key: string; kind: 'stop' | 'campus'; name: string; time: string | null; lat: number | null; lng: number | null };

export type Shift = {
  id: string;
  /** run: planned by the office as a run. day: built from the older daily list. */
  source: 'run' | 'day';
  name: string;
  leg: TripLeg;
  startsAt: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  coasterId: string | null;
  coasterNumber: string | null;
  seats: number | null;
  /** In driving order. */
  places: Place[];
  riders: ShiftRider[];
  /** Campuses already reached (morning) or left (return). */
  passed: string[];
  /** Students inside, counted by the driver before leaving; null = not yet, missing = nothing to ask. */
  headcount?: number | null;
};

/** The one campus on a day without runs. */
const DAY_CAMPUS = 'campus';
/** Riders whose stop isn't on the route any more, so nobody is forgotten. */
export const OTHER_STOP = 'other';

/* ---------- building shifts ---------- */

type DayStop = { kind: 'stop' | 'campus'; time: string | null; pickup_point_id: string | null; route_id: string | null; name: string | null; latitude: number | null; longitude: number | null };
type DayRider = {
  id: string; student_id: string; name: string | null; gender?: Gender; photo_path?: string | null; phone: string | null; route_id: string | null; pickup_point_id: string | null;
  stop_time: string | null; status: RiderStatus; confirmed: boolean; walk_on: boolean; van_arrived_at: string | null; dropped_at: string | null;
};
export type DayTrip = {
  id: string; name: string; leg: TripLeg; starts_at: string | null; started_at: string | null; finished_at: string | null;
  coaster_id: string | null; coaster_number: string | null; seats: number | null; stops: DayStop[]; riders: DayRider[]; headcount?: number | null;
};
export type TripEvent = { leg: TripLeg; kind: string; created_at: string; trip_id?: string | null; route_id?: string | null };

/** Adds a last place for riders whose stop or campus was taken off the route. */
function withStrays(shift: Shift): Shift {
  const keys = new Set(shift.places.map((place) => place.key));
  const campuses = shift.places.filter((place) => place.kind === 'campus');
  let stray = false;
  const riders = shift.riders.map((rider) => {
    const stopKey = rider.stopKey && keys.has(rider.stopKey) ? rider.stopKey : OTHER_STOP;
    if (stopKey === OTHER_STOP) stray = true;
    return { ...rider, stopKey, campusKey: rider.campusKey && keys.has(rider.campusKey) ? rider.campusKey : (campuses[0]?.key ?? null) };
  });
  if (!stray) return { ...shift, riders };
  const other: Place = { key: OTHER_STOP, kind: 'stop', name: 'Stop not set', time: null, lat: null, lng: null };
  // In the morning, pickups come before the campuses.
  const at = shift.leg === 'morning' ? shift.places.findIndex((place) => place.kind === 'campus') : -1;
  const places = at < 0 ? [...shift.places, other] : [...shift.places.slice(0, at), other, ...shift.places.slice(at)];
  return { ...shift, places, riders };
}

/**
 * A run shared by two campuses lists the same stop once for each campus. The
 * van stops there once, so those become one place.
 */
function onePlacePerStop(stops: DayStop[]) {
  const places: Place[] = [];
  const keyOf = new Map<string, string>();
  for (const stop of stops) {
    const place: Place = { key: (stop.kind === 'stop' ? stop.pickup_point_id : stop.route_id) ?? '', kind: stop.kind, name: stop.name ?? 'Stop', time: stop.time, lat: stop.latitude, lng: stop.longitude };
    const same = place.kind === 'stop' ? places.find((item) => item.kind === 'stop' && item.name.trim().toLowerCase() === place.name.trim().toLowerCase()) : undefined;
    keyOf.set(place.key, same?.key ?? place.key);
    if (!same) places.push(place);
    else if (same.lat === null) [same.lat, same.lng] = [place.lat, place.lng];
  }
  return { places, keyOf };
}

/** Shifts from the office's runs (the `driver_day` database function). */
export function shiftsFromRuns(trips: DayTrip[], events: TripEvent[]): Shift[] {
  return trips.map((trip) => {
    const { places, keyOf } = onePlacePerStop(trip.stops);
    return withStrays({
      id: trip.id,
      source: 'run',
      name: trip.name,
      leg: trip.leg,
      startsAt: trip.starts_at,
      startedAt: trip.started_at,
      finishedAt: trip.finished_at,
      coasterId: trip.coaster_id,
      coasterNumber: trip.coaster_number,
      seats: trip.seats,
      places,
      riders: trip.riders.map((rider) => ({
        id: rider.id,
        studentId: rider.student_id,
        name: rider.name?.trim() || 'Student',
        gender: rider.gender ?? null,
        photoPath: rider.photo_path ?? null,
        phone: rider.phone,
        stopKey: keyOf.get(rider.pickup_point_id ?? '') ?? rider.pickup_point_id,
        campusKey: rider.route_id,
        time: rider.stop_time,
        confirmed: rider.confirmed,
        walkOn: rider.walk_on,
        status: rider.status,
        arrivedAt: rider.van_arrived_at,
        droppedAt: rider.dropped_at,
      })),
      passed: events.flatMap((event) => (event.trip_id === trip.id && event.kind === 'campus' && event.route_id ? [event.route_id] : [])),
      ...(trip.headcount === undefined ? {} : { headcount: trip.headcount }),
    });
  });
}

/** One rider on the older daily list, already in pickup order. */
export type DailyRider = {
  studentId: string; name: string; gender?: Gender; phone: string | null; stop: string | null; morningTime: string | null; eveningTime: string | null;
  confirmed: boolean; attendance: 'present' | 'absent' | null; cancelled: boolean; arrivedAt: string | null;
};

/**
 * A day without runs: one morning and one return shift from the daily list.
 * That list has one tick per student per day, for the morning. The return's
 * ticks live on the phone only, as they always have.
 */
export function shiftsFromDailyList(riders: DailyRider[], van: { id: string | null; number: string | null; seats: number | null }, events: TripEvent[]): Shift[] {
  if (!riders.length) return [];
  const names = [...new Set(riders.flatMap((rider) => (rider.stop ? [rider.stop] : [])))];
  const earliest = (times: (string | null)[]) => times.filter((time): time is string => Boolean(time)).sort()[0] ?? null;
  const campus = (time: string | null): Place => ({ key: DAY_CAMPUS, kind: 'campus', name: 'Campus', time, lat: null, lng: null });
  const stop = (name: string, time: string | null): Place => ({ key: name, kind: 'stop', name, time, lat: null, lng: null });
  const at = (leg: TripLeg, kind: string) => events.find((event) => event.leg === leg && event.kind === kind)?.created_at ?? null;
  const gateTime = earliest(riders.map((rider) => rider.eveningTime));
  const base = { source: 'day' as const, coasterId: van.id, coasterNumber: van.number, seats: van.seats };
  const person = (rider: DailyRider) => ({ id: rider.studentId, studentId: rider.studentId, name: rider.name, gender: rider.gender ?? null, phone: rider.phone, stopKey: rider.stop, campusKey: DAY_CAMPUS, confirmed: rider.confirmed, walkOn: false, droppedAt: null });
  const morning: Shift = {
    ...base,
    id: 'day-morning',
    leg: 'morning',
    name: 'Morning pickup',
    startsAt: earliest(riders.map((rider) => rider.morningTime)),
    startedAt: at('morning', 'on_the_way'),
    finishedAt: at('morning', 'arrived'),
    places: [...names.map((name) => stop(name, earliest(riders.filter((rider) => rider.stop === name).map((rider) => rider.morningTime)))), campus(null)],
    riders: riders.map((rider) => ({
      ...person(rider),
      time: rider.morningTime,
      status: rider.attendance === 'present' ? 'boarded' : rider.cancelled ? 'told' : rider.attendance === 'absent' ? 'missed' : 'booked',
      arrivedAt: rider.arrivedAt,
    })),
    passed: [],
  };
  const left = at('evening', 'on_the_way');
  const evening: Shift = {
    ...base,
    id: 'day-evening',
    leg: 'evening',
    name: 'Campus return',
    startsAt: gateTime,
    startedAt: left,
    finishedAt: at('evening', 'arrived'),
    places: [campus(gateTime), ...[...names].reverse().map((name) => stop(name, null))],
    riders: [...riders]
      .sort((a, b) => (a.eveningTime ?? '99').localeCompare(b.eveningTime ?? '99'))
      .map((rider) => ({ ...person(rider), time: rider.eveningTime, status: rider.cancelled ? ('told' as const) : ('booked' as const), arrivedAt: null })),
    passed: [],
  };
  return [withStrays(morning), withStrays(evening)];
}

/* ---------- reading a shift ---------- */

/** Expected, or already dealt with at the stop: the van has to stop for them. */
export const riding = (rider: ShiftRider) => rider.status !== 'skipped' && rider.status !== 'told';
/** Everyone who is riding counts as present until the driver taps "Absent". */
export const isPresent = (rider: ShiftRider) => rider.status === 'boarded' || (rider.status === 'booked' && !rider.absent);
export const isAbsent = (rider: ShiftRider) => rider.status === 'missed' || (rider.status === 'booked' && Boolean(rider.absent));

export const ridersAt = (shift: Shift, place: Place) => shift.riders.filter((rider) => (place.kind === 'stop' ? rider.stopKey : rider.campusKey) === place.key);

export const boardedCount = (shift: Shift) => shift.riders.filter((rider) => rider.status === 'boarded').length;
export const presentCount = (shift: Shift) => shift.riders.filter(isPresent).length;
export const ridingCount = (shift: Shift) => shift.riders.filter(riding).length;

/** Where riders get on: the stops in the morning, the campus gates on the way home. */
export const boardsAt = (shift: Shift, place: Place) => (shift.leg === 'morning') === (place.kind === 'stop');

/** How many people use this place today; 0 = drive past. */
export function headcount(shift: Shift, place: Place) {
  const people = ridersAt(shift, place);
  return people.filter(boardsAt(shift, place) ? riding : isPresent).length;
}

/** Stops only (no campuses), with the ones nobody uses today marked empty. */
export const stopList = (shift: Shift) => shift.places.filter((place) => place.kind === 'stop').map((place) => ({ place, people: headcount(shift, place) }));
/** Where everyone gets off on the way home, in order, with how many. */
export const dropLoop = (shift: Shift) => (shift.leg === 'evening' ? stopList(shift).filter((item) => item.people > 0) : []);
export const campusList = (shift: Shift) => shift.places.filter((place) => place.kind === 'campus');

export type Step =
  /** Picking up at a stop (morning). */
  | { phase: 'stop'; place: Place }
  /** Everyone is on: drive to this campus (morning). */
  | { phase: 'campus'; place: Place; last: boolean }
  /** Boarding at a campus gate (return). */
  | { phase: 'gate'; place: Place; last: boolean }
  /** The gates are behind: drive the drop loop, nothing to tap (return). */
  | { phase: 'road'; place: Place }
  /** Nobody is riding, or nobody came. */
  | { phase: 'finish' }
  | { phase: 'done' };

const waiting = (shift: Shift, place: Place) => ridersAt(shift, place).some((rider) => rider.status === 'booked');

/**
 * Where the driver is. Worked out from what has been saved alone, so nothing
 * has to be started first. Empty stops and campuses are never offered.
 * `chosen`: a stop the driver tapped to go to first.
 */
export function currentStep(shift: Shift, chosen?: string | null): Step {
  if (shift.finishedAt) return { phase: 'done' };
  const campuses = campusList(shift);
  if (shift.leg === 'morning') {
    const open = shift.places.filter((place) => place.kind === 'stop' && waiting(shift, place));
    if (open.length) return { phase: 'stop', place: open.find((place) => place.key === chosen) ?? open[0] };
    const left = campuses.filter((place) => !shift.passed.includes(place.key) && headcount(shift, place) > 0);
    return left.length ? { phase: 'campus', place: left[0], last: left.length === 1 } : { phase: 'finish' };
  }
  const used = campuses.filter((place) => headcount(shift, place) > 0);
  const gates = used.filter((place) => !shift.passed.includes(place.key));
  if (gates.length) return { phase: 'gate', place: gates[0], last: gates.length === 1 };
  return used.length ? { phase: 'road', place: used[used.length - 1] } : { phase: 'finish' };
}

/** "Stop 2 of 5": its place on the route, counting the stops nobody uses today. */
export function stopProgress(shift: Shift, place: Place) {
  const stops = shift.places.filter((item) => item.kind === 'stop');
  return { index: stops.findIndex((item) => item.key === place.key) + 1, total: stops.length };
}

/** The stops driven past between here and the next one that has riders. */
export function skippedBetween(shift: Shift, from: Place, to: Place | null) {
  const a = shift.places.findIndex((place) => place.key === from.key);
  const b = to ? shift.places.findIndex((place) => place.key === to.key) : shift.places.length;
  return shift.places.slice(a + 1, Math.max(a + 1, b)).filter((place) => place.kind === 'stop' && headcount(shift, place) === 0);
}

/* ---------- saving who was there ---------- */

/** One tick for the server: these riders got on, or were not there. */
export type Save = { kind: 'status'; riders: string[]; status: 'boarded' | 'missed'; boardedAt?: string };

/**
 * Leaving these places: everyone still open is saved, present unless the
 * driver tapped "Absent". The ones who got on did so when the van arrived, as
 * far as anyone knows, so a driver who taps late never makes a rider "late".
 */
export function saveRiders(shift: Shift, places: Place[]): Save[] {
  return places.flatMap((place) => {
    const open = ridersAt(shift, place).filter((rider) => rider.status === 'booked');
    const on = open.filter(isPresent).map((rider) => rider.id);
    const off = open.filter(isAbsent).map((rider) => rider.id);
    const boardedAt = arrivedAt(shift, place) ?? undefined;
    return [
      ...(on.length ? [{ kind: 'status' as const, riders: on, status: 'boarded' as const, ...(boardedAt ? { boardedAt } : {}) }] : []),
      ...(off.length ? [{ kind: 'status' as const, riders: off, status: 'missed' as const }] : []),
    ];
  });
}

/** The shift once the van has left this place: what `saveRiders` saves, and the campus ticked off. */
export function afterPlace(shift: Shift, place: Place): Shift {
  const riders = shift.riders.map((rider) => {
    if (!boardsAt(shift, place) || (place.kind === 'stop' ? rider.stopKey : rider.campusKey) !== place.key || rider.status !== 'booked') return rider;
    return { ...rider, status: isPresent(rider) ? ('boarded' as const) : ('missed' as const), absent: false };
  });
  return { ...shift, riders, passed: place.kind === 'campus' && !shift.passed.includes(place.key) ? [...shift.passed, place.key] : shift.passed };
}

/** Everything that ending a shift still has to save: riders first, then campuses nobody tapped. */
export function endShift(shift: Shift): { saves: Save[]; campuses: string[] } {
  const saves = saveRiders(shift, shift.places.filter((place) => boardsAt(shift, place)));
  if (shift.source === 'day') return { saves, campuses: [] };
  const open = campusList(shift).filter((place) => !shift.passed.includes(place.key) && headcount(shift, place) > 0);
  // In the morning, "arrived" itself stands for the last campus.
  return { saves, campuses: (shift.leg === 'morning' ? open.slice(0, -1) : open).map((place) => place.key) };
}

/** Places where riders still have to get on, other than the one the van is at. */
export function notReached(shift: Shift, chosen?: string | null) {
  const step = currentStep(shift, chosen);
  const here = 'place' in step ? step.place.key : null;
  return shift.places.filter((place) => boardsAt(shift, place) && place.key !== here && !shift.passed.includes(place.key) && waiting(shift, place));
}

/**
 * How many should be inside as the van leaves its last pickup, when the driver
 * still has to count them: not counted yet, or the list changed since.
 */
export function countDue(shift: Shift): number | null {
  const expected = presentCount(shift);
  return shift.headcount === undefined || shift.headcount === expected || (expected === 0 && shift.headcount === null) ? null : expected;
}

/* ---------- which shift ---------- */

/** The shift that is running, or null. */
export const activeShift = (shifts: Shift[]) => shifts.find((shift) => shift.startedAt && !shift.finishedAt) ?? null;

/** "07:30:00" → 450. */
const minutesOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
/** Minutes until it starts (negative: it should have). Null without a time. */
export const minutesUntil = (shift: Shift, clock: string) => (shift.startsAt ? minutesOf(shift.startsAt) - minutesOf(clock) : null);

/** The shift to show on opening: the running one, else the unfinished one closest to now. */
export function shiftForNow(shifts: Shift[], clock: string): Shift | null {
  const running = activeShift(shifts);
  if (running) return running;
  const open = shifts.filter((shift) => !shift.finishedAt);
  if (!open.length) return shifts[shifts.length - 1] ?? null;
  const far = (shift: Shift) => Math.abs(minutesUntil(shift, clock) ?? 0);
  return open.reduce((best, shift) => (far(shift) < far(best) ? shift : best));
}

/** Far too early to mean it: a later shift the driver was only looking at. */
export const tooEarly = (shift: Shift, clock: string) => !shift.startedAt && (minutesUntil(shift, clock) ?? 0) > 60;

/**
 * The van moving off around the start time starts the shift by itself. Only
 * near that time and at driving speed, so a fuel run doesn't message anyone.
 */
export function startsItself(shift: Shift, clock: string, speedKmh: number | null) {
  const until = minutesUntil(shift, clock);
  return !shift.startedAt && !shift.finishedAt && ridingCount(shift) > 0 && until !== null && until <= 20 && until >= -30 && (speedKmh ?? 0) >= 15;
}

/** "NUST H-12" → "NUST"; "G-11 Markaz → Air University (E-9 Campus)" → "Air University". */
export const campusShort = (name: string) => campusLabel(name).replace(/[\s,·-]+[A-I]-?\d{1,2}$/i, '').replace(/^FAST[\s-]+NUCES$/i, 'FAST').trim() || name;
/** "G-11 Markaz, Pillar 42" → "G-11 Markaz". */
export const stopShort = (name: string) => name.split(',')[0].trim();
const short = (place: Place) => (place.kind === 'campus' ? campusShort(place.name) : stopShort(place.name));

/** "NUST & FAST": the campuses people are riding to or from. */
export function campusNames(shift: Shift) {
  const all = campusList(shift);
  const used = all.filter((place) => headcount(shift, place) > 0);
  return [...new Set((used.length ? used : all).map(short))].join(' & ') || 'Campus';
}

/** "09:30 AM · NUST & FAST", "03:30 PM · NUST Return". */
export const shiftTitle = (shift: Shift) => [shift.startsAt ? paddedTime(shift.startsAt) : null, `${campusNames(shift)}${shift.leg === 'evening' ? ' Return' : ''}`].filter(Boolean).join(' · ');

/** "G-10 → NUST & FAST", or "NUST → G-10" on the way home. */
export function routeLine(shift: Shift) {
  const stops = stopList(shift).filter((item) => item.people > 0 && item.place.key !== OTHER_STOP);
  const campus = campusNames(shift);
  if (!stops.length) return campus;
  return shift.leg === 'morning' ? `${short(stops[0].place)} → ${campus}` : `${campus} → ${short(stops[stops.length - 1].place)}`;
}

/** When the driver tapped "Arrived" here: the first rider's time. */
export const arrivedAt = (shift: Shift, place: Place) =>
  ridersAt(shift, place).flatMap((rider) => (rider.arrivedAt && riding(rider) ? [rider.arrivedAt] : [])).sort()[0] ?? null;

/* ---------- van check ---------- */

export type VanCheck = { fuel_ok: boolean; tyres_ok: boolean; lights_ok: boolean; brakes_ok: boolean; mirrors_horn_ok: boolean; cleared_at?: string | null };

export const allOk = (check: VanCheck) => check.fuel_ok && check.tyres_ok && check.lights_ok && check.brakes_ok && check.mirrors_horn_ok;

/**
 * Held for brakes or tyres until the office clears it: the one thing that
 * stops a shift. A missing van check doesn't. The hold needs the runs database
 * update (which added `cleared_at`): without it the office couldn't lift it.
 */
export const vanHeld = (check: VanCheck | null) => Boolean(check && (!check.brakes_ok || !check.tyres_ok) && check.cleared_at === null);

/* ---------- small helpers ---------- */

/** Google Maps at the stop: its exact spot if the office set one, else its name. */
export function mapsHref(place: Pick<Place, 'name' | 'lat' | 'lng'> & { kind?: Place['kind'] }) {
  if (place.kind === 'campus') place = { ...place, name: routeEnds(place.name).to ?? place.name };
  const query = place.lat !== null && place.lng !== null ? `${place.lat},${place.lng}` : `${place.name}, ${/wah|taxila|hassan|rawalpindi|rwp/i.test(place.name) ? 'Pakistan' : 'Islamabad'}`;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

/** "Ayesha Khan" → "Ayesha". */
export const firstName = (name: string | null | undefined) => (name ?? '').trim().split(/\s+/)[0] || 'Student';

/** "07:10:00" → "7:10". */
export function shortTime(value: string | null | undefined) {
  if (!value) return null;
  const [h, m] = value.split(':');
  const hour = Number(h);
  if (Number.isNaN(hour) || !m) return null;
  return `${hour % 12 || 12}:${m}`;
}

/** Pakistani numbers for a tel: link ("0300 1234567" → "+923001234567"). */
export function telHref(phone: string | null | undefined) {
  const digits = (phone ?? '').replace(/\D/g, '');
  if (digits.length < 10) return null;
  if (digits.startsWith('92')) return `tel:+${digits}`;
  if (digits.startsWith('0')) return `tel:+92${digits.slice(1)}`;
  return `tel:+92${digits}`;
}
