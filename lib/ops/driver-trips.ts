import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import { getPakistanDate } from '@/lib/date/pakistan';

export type DriverTripRow = {
  student_id: string;
  coaster_id: string | null;
  attendance_status: 'present' | 'absent' | null;
  coasters: { coaster_number: string } | { coaster_number: string }[] | null;
  profiles: { id: string; phone: string | null; full_name: string | null; whatsapp_opt_in: boolean | null } | { id: string; phone: string | null; full_name: string | null; whatsapp_opt_in: boolean | null }[] | null;
};

export const one = <T,>(value: T | T[] | null): T | null => (Array.isArray(value) ? (value[0] ?? null) : value);

/** A driver's trips for a date, with the riders' contact details (server only). */
export async function driverTrips(service: SupabaseClient, driverId: string, date: string) {
  const { data, error } = await service
    .from('daily_assignments')
    .select('student_id, coaster_id, attendance_status, coasters(coaster_number), profiles!inner(id, phone, full_name, whatsapp_opt_in)')
    .eq('driver_id', driverId)
    .eq('assignment_date', date);
  if (error) throw new Error(error.message);
  return (data ?? []) as unknown as DriverTripRow[];
}

export type RunTrip = { id: string; leg?: 'morning' | 'evening' | null; coaster_id: string | null; vehicle: string | null; riders: DriverTripRow[] };

/**
 * One of the driver's runs on a date, with its riders' contact details (server
 * only). Null when the run isn't theirs. Riders who aren't coming or missed
 * the van count as absent.
 */
export async function runTrip(service: SupabaseClient, driverId: string, tripId: string, date: string): Promise<RunTrip | null> {
  const { data: trip, error } = await service.from('run_trips').select('id, leg, coaster_id, coasters(coaster_number)').eq('id', tripId).eq('driver_id', driverId).eq('run_date', date).maybeSingle();
  if (error) throw new Error(error.message);
  if (!trip) return null;
  const { data, error: ridersError } = await service
    .from('run_riders')
    .select('student_id, status, profiles!inner(id, phone, full_name, whatsapp_opt_in)')
    .eq('trip_id', tripId);
  if (ridersError) throw new Error(ridersError.message);
  const coasters = trip.coasters as unknown as DriverTripRow['coasters'];
  return {
    id: trip.id,
    leg: (trip as { leg?: 'morning' | 'evening' | null }).leg ?? null,
    coaster_id: trip.coaster_id,
    vehicle: one(coasters)?.coaster_number ?? null,
    riders: ((data ?? []) as unknown as { student_id: string; status: string; profiles: DriverTripRow['profiles'] }[]).map((rider) => ({
      student_id: rider.student_id,
      coaster_id: trip.coaster_id,
      attendance_status: rider.status === 'boarded' ? 'present' : rider.status === 'booked' ? null : 'absent',
      coasters,
      profiles: rider.profiles,
    })),
  };
}

/** A tap may arrive late (no signal). Trust its time if it is from that day and not in the future. */
export function tapTime(value: unknown, date: string, now = Date.now()) {
  const at = typeof value === 'string' ? Date.parse(value) : NaN;
  const ok = !Number.isNaN(at) && at <= now && getPakistanDate(new Date(at)) === date;
  return new Date(ok ? at : now).toISOString();
}

/** Older than this, "the van is on its way" is no longer true: record it, tell nobody. */
export const STALE_MS = 3 * 60_000;

/** Whether trip-update WhatsApps are on (operations.trip_whatsapp, default on). */
export async function tripWhatsAppEnabled(service: SupabaseClient) {
  const { data } = await service.from('app_settings').select('value').eq('key', 'operations').maybeSingle();
  return (data?.value as { trip_whatsapp?: boolean } | undefined)?.trip_whatsapp !== false;
}
