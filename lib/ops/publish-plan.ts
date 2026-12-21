import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import { weekdayOf, weekStartOf } from '@/lib/date/pakistan';
import { notifyAssignments } from '@/lib/whatsapp/assignment';
import { buildPlan, type Plan } from './plan';

/** PostgREST / Postgres "table or column doesn't exist" (migration not applied). */
export function isMissingSchema(error: { code?: string; message?: string } | null | undefined) {
  if (!error) return false;
  return ['42P01', '42703', 'PGRST204', 'PGRST205'].includes(error.code ?? '') || /does not exist|schema cache/i.test(error.message ?? '');
}

/** Reads everything the plan needs for one date. */
export async function loadPlanInput(service: SupabaseClient, date: string) {
  const weekStart = weekStartOf(date);
  const weekday = weekdayOf(date);
  // Riders, vans and drivers already on runs that day are planned there, not
  // here. Missing until the database update that adds runs: then nobody is.
  const [onRuns, busyTrips] = await Promise.all([
    service.from('weekly_schedules').select('student_id, day_of_week').eq('week_start', weekStart).ilike('day_of_week', weekday).or('morning_run_id.not.is.null,evening_run_id.not.is.null').limit(10000),
    service.from('run_trips').select('coaster_id, driver_id').eq('run_date', date),
  ]);
  const dayOnly = <T extends { day_of_week: string }>(rows: T[] | null) => (rows ?? []).filter((row) => String(row.day_of_week).toLowerCase() === weekday.toLowerCase());
  const runRiders = new Set(onRuns.error ? [] : dayOnly(onRuns.data).map((row) => row.student_id as string));
  const busyVans = new Set(busyTrips.error ? [] : (busyTrips.data ?? []).map((trip) => trip.coaster_id as string | null));
  const busyDrivers = new Set(busyTrips.error ? [] : (busyTrips.data ?? []).map((trip) => trip.driver_id as string | null));
  const [students, routes, schedules, skips, pauses, existing, coasters, drivers, holidays, extras, breaks, leaves] = await Promise.all([
    service.from('profiles').select('id, full_name, route_id, status').eq('role', 'student').eq('status', 'active').limit(10000),
    service.from('routes').select('id, name').order('name'),
    service.from('weekly_schedules').select('student_id, day_of_week').eq('week_start', weekStart).ilike('day_of_week', weekday).limit(10000),
    service.from('ride_skips').select('student_id').eq('skip_date', date).limit(10000),
    service.from('seat_pauses').select('student_id').lte('start_date', date).gte('end_date', date).limit(10000),
    service.from('daily_assignments').select('student_id, coaster_id').eq('assignment_date', date).limit(10000),
    service.from('coasters').select('id, coaster_number, seat_capacity, default_route_id, maintenance_status'),
    service.from('drivers').select('id, full_name, phone, usual_vehicle_id, active').eq('active', true),
    service.from('holidays').select('reason').eq('date', date).limit(1),
    service.from('extra_ride_requests').select('student_id').eq('ride_date', date).eq('status', 'waiting').order('created_at').limit(10000),
    service.rpc('students_on_break', { p_date: date }),
    service.from('driver_leave_requests').select('driver_id').eq('status', 'approved').lte('start_date', date).gte('end_date', date).limit(500),
  ]);
  const failed = [students, routes, schedules, existing, coasters, drivers, holidays].find((r) => r.error);
  if (failed?.error) throw new Error(failed.error.message);
  const driversOnLeave = new Set(leaves.error ? [] : ((leaves.data ?? []) as { driver_id: string }[]).map((row) => row.driver_id));

  return {
    date,
    holiday: holidays.data?.[0]?.reason ?? null,
    students: students.data ?? [],
    routes: routes.data ?? [],
    scheduledIds: dayOnly(schedules.data)
      .map((row) => row.student_id as string)
      .filter((id) => !runRiders.has(id)),
    // "Not riding" days, paused seats and university breaks. Any of them may be
    // missing until its migration is applied; then nobody is left out for it.
    skippedIds: [
      ...(skips.error ? [] : (skips.data ?? []).map((row) => row.student_id as string)),
      ...(pauses.error ? [] : (pauses.data ?? []).map((row) => row.student_id as string)),
      ...(breaks.error ? [] : ((breaks.data ?? []) as string[])),
    ],
    // Extra-ride waitlist; missing until its migration is applied.
    extraIds: extras.error ? [] : (extras.data ?? []).map((row) => row.student_id as string),
    existing: existing.data ?? [],
    coasters: (coasters.data ?? []).filter((coaster) => !busyVans.has(coaster.id)),
    drivers: (drivers.data ?? []).filter((driver) => !busyDrivers.has(driver.id) && !driversOnLeave.has(driver.id)),
  };
}

export type PublishResult = { plan: Plan; inserted: number; whatsapp: { sent: number; failed: number; skipped: number } | null };

/**
 * Builds the plan and, unless dryRun, saves the new trips (never replacing
 * existing ones) and tells those riders on WhatsApp.
 */
export async function planDay(service: SupabaseClient, date: string, { dryRun }: { dryRun: boolean }): Promise<PublishResult> {
  const plan = buildPlan(await loadPlanInput(service, date));
  if (dryRun || plan.rows.length === 0) return { plan, inserted: 0, whatsapp: null };

  const { data, error } = await service
    .from('daily_assignments')
    .upsert(plan.rows, { onConflict: 'student_id,assignment_date', ignoreDuplicates: true })
    .select('student_id');
  if (error) throw new Error(error.message);
  const ids = (data ?? []).map((row) => row.student_id as string);
  const given = plan.extrasGiven.filter((id) => ids.includes(id));
  if (given.length) {
    await service.from('extra_ride_requests').update({ status: 'given' }).eq('ride_date', date).eq('status', 'waiting').in('student_id', given);
  }
  const whatsapp = ids.length ? await notifyAssignments(service, date, ids) : null;
  return { plan, inserted: ids.length, whatsapp };
}
