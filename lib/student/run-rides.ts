import type { ProblemType, TripKind, TripLeg } from '@/lib/ops/trip-messages';
import { clockMinutes, type LiveTrip } from './trip-live';

/** A student's rides on the office's runs today: each way has its own van, driver and time. */

type One<T> = T | T[] | null;
export type RunRideRow = {
  id: string;
  leg: TripLeg;
  status: 'booked' | 'skipped' | 'boarded' | 'missed' | 'told';
  seat_confirmed: boolean;
  route_id: string | null;
  pickup_point_id: string | null;
  stop_name: string | null;
  stop_time: string | null;
  van_arrived_at: string | null;
  dropped_at: string | null;
  run_trips: One<{ id: string; name: string; driver_id: string | null; driver_name: string | null; driver_contact: string | null; started_at: string | null; finished_at: string | null; coasters: One<{ coaster_number: string }> }>;
};
export const RUN_RIDE_COLUMNS =
  'id, leg, status, seat_confirmed, route_id, pickup_point_id, stop_name, stop_time, van_arrived_at, dropped_at, run_trips(id, name, driver_id, driver_name, driver_contact, started_at, finished_at, coasters(coaster_number))';

export type RunEvent = { trip_id: string | null; route_id: string | null; leg: TripLeg; kind: TripKind | 'campus'; problem_type: ProblemType | null; created_at: string; resolved_at: string | null };

export type RunRide = {
  id: string;
  leg: TripLeg;
  status: RunRideRow['status'];
  confirmed: boolean;
  campusId: string | null;
  stopId: string | null;
  stop: string | null;
  /** Be at the stop (morning) or the gate (return) by then. */
  time: string | null;
  arrivedAt: string | null;
  droppedAt: string | null;
  /** Null while the office hasn't put a van on the run. */
  trip: { id: string; vehicle: string | null; driverId: string | null; driverName: string | null; driverPhone: string | null; started: boolean; finished: boolean } | null;
};

const one = <T>(value: One<T>) => (Array.isArray(value) ? (value[0] ?? null) : value);

export function toRunRides(rows: RunRideRow[]): RunRide[] {
  return rows.map((row) => {
    const trip = one(row.run_trips);
    return {
      id: row.id,
      leg: row.leg,
      status: row.status,
      confirmed: row.seat_confirmed,
      campusId: row.route_id,
      stopId: row.pickup_point_id,
      stop: row.stop_name,
      time: row.stop_time,
      arrivedAt: row.van_arrived_at,
      droppedAt: row.dropped_at,
      trip: trip && { id: trip.id, vehicle: one(trip.coasters)?.coaster_number ?? null, driverId: trip.driver_id, driverName: trip.driver_name, driverPhone: trip.driver_contact, started: Boolean(trip.started_at), finished: Boolean(trip.finished_at) },
    };
  });
}

/** Got on, or never will: nothing more to wait for at the pickup. */
const settled = (ride: RunRide) => ride.status === 'missed' || ride.status === 'told' || ride.status === 'skipped';

/** Where this ride's van is, seen by this rider: their campus, not the last one. */
export function runLive(ride: RunRide, events: RunEvent[]): LiveTrip {
  const mine = events.filter((event) => event.trip_id === ride.trip?.id).sort((a, b) => a.created_at.localeCompare(b.created_at));
  const atCampus = mine.some((event) => event.kind === 'campus' && event.route_id === ride.campusId);
  const finished = Boolean(ride.trip?.finished) || mine.some((event) => event.kind === 'arrived');
  const started = Boolean(ride.trip?.started) || mine.some((event) => event.kind === 'on_the_way');
  const open = [...mine].reverse().find((event) => event.kind === 'problem' && !event.resolved_at);
  const state = (stage: LiveTrip['stage'], progress: number, text?: string) => ({
    leg: ride.leg, stage, progress, text,
    problem: stage === 'done' ? null : open ? (open.problem_type ?? 'other') : null,
    updatedAt: mine[mine.length - 1]?.created_at ?? null,
  });

  if (ride.status === 'missed') return state('done', 100, 'You missed this van');
  if (ride.status === 'told' || ride.status === 'skipped') return state('done', 100, 'You’re not riding');
  if (ride.leg === 'morning') {
    if (ride.status === 'boarded') return atCampus || finished ? state('done', 100) : state('onboard', 100);
    if (finished) return state('done', 100, 'This run has finished');
    if (mine.some((event) => event.kind === 'arriving')) return state('near', 72);
    return started ? state('left', 38) : state('waiting', 4);
  }
  if (ride.status === 'boarded') return ride.droppedAt || finished ? state('done', 100) : state('left', 66, 'You’re on board');
  if (finished) return state('done', 100, 'This run has finished');
  if (atCampus) return state('left', 38, 'Van has left your campus');
  if (ride.arrivedAt) return state('near', 8, 'Van is at your gate');
  return started ? state('left', 4, 'Van is coming to your campus') : state('waiting', 4);
}

/** A ride not started this long after its time is over for the screen. */
const STALE_MINUTES = 120;

/** The ride to show now: the morning until it's over, then the return. */
export function activeRide(rides: RunRide[], events: RunEvent[], now: string): RunRide | null {
  const morning = rides.find((ride) => ride.leg === 'morning');
  const evening = rides.find((ride) => ride.leg === 'evening');
  if (!morning || !evening) return morning ?? evening ?? null;
  if (settled(morning) || runLive(morning, events).stage === 'done') return evening;
  if (evening.trip?.started || evening.status === 'boarded') return evening;
  if (morning.trip?.started || morning.status === 'boarded') return morning;
  const due = clockMinutes(morning.time);
  return due !== null && (clockMinutes(now) ?? 0) > due + STALE_MINUTES ? evening : morning;
}

/** A finished ride they were on and haven't rated, latest first. */
export function rateableRide(rides: RunRide[], events: RunEvent[], rated: TripLeg[]): TripLeg | null {
  const over = (leg: TripLeg) => rides.some((ride) => ride.leg === leg && ride.status === 'boarded' && runLive(ride, events).stage === 'done');
  return (['evening', 'morning'] as const).find((leg) => over(leg) && !rated.includes(leg)) ?? null;
}
