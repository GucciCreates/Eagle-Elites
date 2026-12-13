import { NextResponse } from 'next/server';
import { apiError, isUuid } from '@/lib/api/validate';
import { getPakistanDate } from '@/lib/date/pakistan';
import { driverTrips, one, runTrip } from '@/lib/ops/driver-trips';
import { hereMessage, nextMessage, RIDER_PINGS, TRIP_LEGS, type RiderPing, type TripLeg } from '@/lib/ops/trip-messages';
import { createServiceClient, getDriverFromRequest } from '@/lib/supabase/service';
import { sendToRecipients, type Recipient } from '@/lib/whatsapp/send';
import { sendPushToUsers } from '@/lib/push/send';

/** More than any van holds. */
const MAX_RIDERS = 60;

/**
 * Tells the riders at one stop of the driver's trip today, by push (if they
 * turned on phone alerts) and on WhatsApp (if opted in):
 * - kind "here" (default): the vehicle is at their stop or gate now.
 * - kind "next": they are the next stop (sent by the driver app on its own).
 * Each WhatsApp goes once per rider, trip and kind. Pushes share one tag per
 * trip leg, so a repeat replaces the earlier notification on the phone.
 * Riders who said they aren't coming are never messaged.
 * POST { studentIds, leg, tripId?, kind? } (or { studentId } for one rider)
 */
export async function POST(request: Request) {
  const service = createServiceClient();
  if (!service) return apiError(503, 'Server is missing SUPABASE_SERVICE_ROLE_KEY.');
  const driver = await getDriverFromRequest(request, service);
  if (!driver) return apiError(401, 'Unauthorized');

  let body: { studentId?: unknown; studentIds?: unknown; tripId?: unknown; leg?: unknown; kind?: unknown };
  try {
    body = await request.json();
  } catch {
    return apiError(400, 'Invalid JSON');
  }
  const kind = (body.kind ?? 'here') as RiderPing;
  const leg = body.leg as TripLeg;
  const ids: unknown[] = Array.isArray(body.studentIds) ? body.studentIds : [body.studentId];
  if (!ids.length || ids.length > MAX_RIDERS || !ids.every(isUuid) || (body.tripId != null && !isUuid(body.tripId)) || !TRIP_LEGS.includes(leg) || !RIDER_PINGS.includes(kind)) {
    return apiError(400, 'Invalid request.');
  }

  const date = getPakistanDate();
  const trips = body.tripId
    ? await runTrip(service, driver.id, body.tripId as string, date).then((run) => run?.riders ?? []).catch(() => null)
    : await driverTrips(service, driver.id, date).catch(() => null);
  if (!trips) return apiError(500, 'Could not load your trips.');
  const here = trips.filter((row) => ids.includes(row.student_id) && (row.attendance_status !== 'absent' || (!body.tripId && leg === 'evening')));
  if (!here.length) return apiError(404, 'These students are not on your trip today.');
  const vehicle = one(here[0].coasters)?.coaster_number ?? null;
  const message = kind === 'next' ? nextMessage(leg, vehicle) : hereMessage(vehicle, leg);

  // Push goes to the riders' phones whatever their WhatsApp choice.
  const optedIn = here.flatMap((row) => {
    const rider = one(row.profiles);
    return rider?.whatsapp_opt_in ? [rider as Recipient] : [];
  });
  const [push, summary] = await Promise.all([
    sendPushToUsers(service, here.map((row) => row.student_id), { title: message.title, body: message.message, tag: `trip-${date}-${leg}` }),
    optedIn.length
      ? sendToRecipients(service, 'announcement', optedIn, () => [message.title, message.message], (rider) => `${kind}:${date}:${leg}:${rider.id}`)
      : { sent: 0, failed: 0, skipped: 0 },
  ]);
  const reached = summary.sent || push.sent;
  return NextResponse.json({
    ok: true,
    sent: summary.sent,
    pushed: push.sent,
    // A rider can have both, or two phones: never claim more people than are here.
    told: Math.min(here.length, Math.max(summary.sent, push.sent)),
    reason: reached ? undefined : 'No message went out. Call if they don’t come.',
  });
}
