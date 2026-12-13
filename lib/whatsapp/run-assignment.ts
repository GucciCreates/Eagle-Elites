import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import { one } from '@/lib/ops/driver-trips';
import type { TripLeg } from '@/lib/ops/trip-messages';
import { formatDate } from './assignment';
import { rideMessage } from './run-message';
import { sendToRecipients, type Recipient } from './send';

type Person = { id: string; phone: string | null; full_name: string | null; whatsapp_opt_in: boolean | null };
type Trip = { driver_name: string | null; driver_contact: string | null; coasters: { coaster_number: string } | { coaster_number: string }[] | null };

/**
 * Tells each rider with a seat their van, driver and times for a day of runs.
 * Safe to call again: a rider hears again only when one of those changed.
 */
export async function notifyRunRiders(service: SupabaseClient, date: string) {
  const { data, error } = await service
    .from('run_riders')
    .select('student_id, leg, stop_time, profiles!inner(id, phone, full_name, whatsapp_opt_in), run_trips!inner(driver_name, driver_contact, coasters(coaster_number))')
    .eq('run_date', date)
    .eq('status', 'booked')
    .limit(10000);
  if (error) throw new Error(error.message);
  const people = new Map<string, { person: Person; params: Parameters<typeof rideMessage>[2] }>();
  for (const row of (data ?? []) as unknown as { student_id: string; leg: TripLeg; stop_time: string | null; profiles: Person | Person[]; run_trips: Trip | Trip[] }[]) {
    const person = one(row.profiles);
    const trip = one(row.run_trips);
    if (!person?.whatsapp_opt_in || !trip) continue;
    const entry = people.get(row.student_id) ?? { person, params: [] };
    entry.params.push({ leg: row.leg, time: row.stop_time, van: one(trip.coasters)?.coaster_number ?? null, driver: trip.driver_name, contact: trip.driver_contact });
    people.set(row.student_id, entry);
  }
  if (!people.size) return { sent: 0, failed: 0, skipped: 0 };
  const message = (rider: Recipient) => rideMessage(rider.full_name ?? null, formatDate(date), people.get(rider.id ?? '')?.params ?? []);
  return sendToRecipients(service, 'assignment', [...people.values()].map((entry) => entry.person) as Recipient[], message, (rider) => `assignment:${date}:${rider.id}:${message(rider).slice(1).join(':')}`);
}
