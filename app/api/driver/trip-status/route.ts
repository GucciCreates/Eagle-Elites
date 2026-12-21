import { NextResponse } from 'next/server';
import { apiError, isUuid, optionalText } from '@/lib/api/validate';
import { getPakistanDate } from '@/lib/date/pakistan';
import { driverTrips, one, runTrip, STALE_MS, tapTime, tripWhatsAppEnabled } from '@/lib/ops/driver-trips';
import { isMissingSchema } from '@/lib/ops/publish-plan';
import { PROBLEM_TYPES, TRIP_KINDS, startMessage, TRIP_LEGS, tripMessage, type ProblemType, type TripKind, type TripLeg } from '@/lib/ops/trip-messages';
import { createServiceClient, getDriverFromRequest } from '@/lib/supabase/service';
import { sendToRecipients, type Recipient } from '@/lib/whatsapp/send';
import { sendPushToUsers } from '@/lib/push/send';

/**
 * A driver's trip update for today: on the way, arriving, arrived, or a
 * problem report. Records it and, when trip WhatsApps are on, messages the
 * riders on that driver's trips (opted-in, not marked absent).
 *
 * With `tripId` it belongs to one run: only that run's riders are told.
 * `at` is when the driver tapped. A tap sent late (no signal) is recorded at
 * its own time, and riders aren't told something that is no longer true.
 * Sending the same start, gate or finish twice records it once.
 * POST { leg, kind, tripId?, routeId?, at?, problemType?, note?, notifyRiders? }
 */
export async function POST(request: Request) {
  const service = createServiceClient();
  if (!service) return apiError(503, 'Server is missing SUPABASE_SERVICE_ROLE_KEY.');
  const driver = await getDriverFromRequest(request, service);
  if (!driver) return apiError(401, 'Unauthorized');

  let body: { leg?: unknown; kind?: unknown; problemType?: unknown; note?: unknown; notifyRiders?: unknown; tripId?: unknown; routeId?: unknown; at?: unknown };
  try {
    body = await request.json();
  } catch {
    return apiError(400, 'Invalid JSON');
  }
  const leg = body.leg as TripLeg;
  const kind = body.kind as TripKind;
  if (!TRIP_LEGS.includes(leg) || !TRIP_KINDS.includes(kind)) return apiError(400, 'Unknown trip update.');
  const problemType = kind === 'problem' ? (body.problemType as ProblemType) : null;
  if (kind === 'problem' && !PROBLEM_TYPES.includes(problemType!)) return apiError(400, 'Choose what the problem is.');
  const note = optionalText(body.note, 500);
  if (note === undefined) return apiError(400, 'Keep the note under 500 characters.');

  const tripId = body.tripId ?? null;
  const routeId = body.routeId ?? null;
  if ((tripId !== null && !isUuid(tripId)) || (routeId !== null && !isUuid(routeId)) || (kind === 'campus' && (!tripId || !routeId))) {
    return apiError(400, 'Unknown trip update.');
  }

  const now = Date.now();
  // A tap kept on the phone belongs to the day it was made.
  const today = getPakistanDate(new Date(now));
  const tapped = typeof body.at === 'string' ? Date.parse(body.at) : NaN;
  const date = !Number.isNaN(tapped) && now - tapped > 0 && now - tapped < 36 * 3_600_000 ? getPakistanDate(new Date(tapped)) : today;
  const at = tapTime(body.at, date, now);
  const fresh = now - Date.parse(at) < STALE_MS;

  const run = tripId ? await runTrip(service, driver.id, tripId as string, date).catch(() => undefined) : null;
  if (run === undefined) return apiError(500, 'Could not load your trips.');
  if (tripId && !run) return apiError(404, 'This run is not yours today. Call the office.');
  if (run?.leg && run.leg !== leg) return apiError(400, 'Trip direction does not match this run.');
  const trips = run ? run.riders : await driverTrips(service, driver.id, date).catch(() => null);
  if (!trips) return apiError(500, 'Could not load your trips.');
  if (!run && trips.length === 0) return apiError(400, 'You have no trip assigned today.');
  const vehicle = run ? run.vehicle : one(trips[0].coasters)?.coaster_number ?? null;

  // Bad brakes or tyres: the office has to clear the van first. A start that
  // already happened without signal is still recorded.
  if (run && kind === 'on_the_way' && fresh) {
    const { data: block } = await service.rpc('trip_start_block', { p_trip: run.id });
    if (block === 'held') return apiError(409, 'The van is on hold. Wait for the office to clear it.');
  }

  if (kind !== 'problem') {
    let same = service.from('trip_events').select('id').eq('driver_id', driver.id).eq('trip_date', date).eq('leg', leg).eq('kind', kind);
    same = run ? same.eq('trip_id', run.id) : same.is('trip_id', null);
    if (kind === 'campus' && routeId) same = same.eq('route_id', routeId);
    const { data: before } = await same.limit(1);
    if (before?.length) return NextResponse.json({ ok: true, notified: 0, pushed: 0, again: true });
  }

  const { data: event, error } = await service
    .from('trip_events')
    .insert({
      driver_id: driver.id, trip_date: date, leg, kind, problem_type: problemType, note, created_at: at,
      coaster_id: run ? run.coaster_id : trips[0].coaster_id,
      // Only runs have these columns in use; older databases don't have them.
      ...(run ? { trip_id: run.id, route_id: kind === 'campus' ? routeId : null } : {}),
    })
    .select('id')
    .single();
  if (error) {
    return apiError(
      isMissingSchema(error) ? 503 : 500,
      isMissingSchema(error) ? 'Trip updates need the latest database update. Ask the admin to apply it.' : 'Could not save the update.',
    );
  }

  let notified = 0;
  const message = run && kind === 'on_the_way' ? startMessage(leg, vehicle) : tripMessage(leg, kind, vehicle, problemType);
  const shouldSend = message && fresh && (kind !== 'problem' || body.notifyRiders === true);
  if (shouldSend && (await tripWhatsAppEnabled(service))) {
    const riders = trips
      .filter((trip) => trip.attendance_status !== 'absent' && one(trip.profiles)?.whatsapp_opt_in)
      .map((trip) => one(trip.profiles)!) as Recipient[];
    const summary = await sendToRecipients(
      service,
      'announcement',
      riders,
      () => [message.title, message.message],
      (rider) => (kind === 'problem' ? `trip:${event.id}:${rider.id}` : `trip:${date}:${run?.id ?? driver.id}:${leg}:${kind}:${rider.id}`),
    );
    notified = summary.sent;
    if (notified) await service.from('trip_events').update({ riders_notified: notified }).eq('id', event.id);
  }

  // Push to riders' phones: free, so it doesn't wait for the WhatsApp switch.
  let pushed = 0;
  if (shouldSend) {
    const riderIds = trips.filter((trip) => trip.attendance_status !== 'absent').map((trip) => trip.student_id);
    const push = await sendPushToUsers(service, riderIds, {
      title: message.title,
      body: message.message,
      // One notification per trip leg on the phone: "arriving" replaces "on the way".
      tag: `trip-${date}-${leg}`,
    });
    pushed = push.sent;
  }

  return NextResponse.json({ ok: true, notified, pushed });
}
