import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import { weekdayOf, weekStartOf } from '@/lib/date/pakistan';
import { isMissingSchema } from '@/lib/ops/publish-plan';
import { notifyRunRiders } from '@/lib/whatsapp/run-assignment';
import { buildRunDay, suggestedTrips, type DayInput, type RunDay } from './day-plan';
import { fetchRuns } from './timetable';

type WhatsAppSummary = { sent: number; failed: number; skipped: number };
export type RunPublish = { trips: number; riders: number; waiting: number; skipped: number };
export type TripInput = { run_id: string; coaster_id: string; driver_id: string };
export type PlaceInput = { student_id: string; run_id: string; coaster_id: string };

/** The day's runs as the office sees them. Null before the database update that adds runs. */
export async function loadRunDay(service: SupabaseClient, date: string): Promise<RunDay | null> {
  const timetable = await fetchRuns(service);
  if (timetable.error) {
    if (isMissingSchema({ message: timetable.error })) return null;
    throw new Error(timetable.error);
  }
  const [students, picks, skips, pauses, trips, rides, coasters, drivers, leave, extras, stops, campuses, holidays, daily, breaks] = await Promise.all([
    service.from('profiles').select('id, full_name, gender, route_id, pickup_point_id').eq('role', 'student').eq('status', 'active').limit(10000),
    service.from('weekly_schedules').select('student_id, day_of_week, pickup_point_id, morning_departure, evening_departure, morning_run_id, evening_run_id').eq('week_start', weekStartOf(date)).ilike('day_of_week', weekdayOf(date)).limit(10000),
    service.from('ride_skips').select('student_id').eq('skip_date', date).limit(10000),
    service.from('seat_pauses').select('student_id').lte('start_date', date).gte('end_date', date).limit(10000),
    service.from('run_trips').select('id, run_id, leg, name, starts_at, coaster_id, driver_id, started_at, finished_at').eq('run_date', date).order('created_at'),
    service.from('run_riders').select('student_id, leg, run_id, trip_id, status, walk_on, stop_name, stop_time').eq('run_date', date).limit(10000),
    service.from('coasters').select('id, coaster_number, seat_capacity, maintenance_status'),
    service.from('drivers').select('id, full_name, usual_vehicle_id').eq('active', true),
    service.from('driver_leave_requests').select('driver_id').eq('status', 'approved').lte('start_date', date).gte('end_date', date),
    service.from('extra_ride_requests').select('id, student_id, note').eq('ride_date', date).eq('status', 'waiting').order('created_at'),
    service.from('pickup_points').select('id, name'),
    service.from('routes').select('id, name'),
    service.from('holidays').select('reason').eq('date', date).limit(1),
    service.from('daily_assignments').select('student_id, coaster_id, driver_id').eq('assignment_date', date).limit(10000),
    // University breaks; nobody until the database update that adds them.
    service.rpc('students_on_break', { p_date: date }),
  ]);
  const failed = [students, picks, trips, rides, coasters, drivers, stops, campuses, holidays, daily].find((result) => result.error);
  if (failed?.error) throw new Error(failed.error.message);
  const weekday = weekdayOf(date).toLowerCase();
  const ids = (result: { error: unknown; data: unknown[] | null }, key: string) => (result.error ? [] : ((result.data ?? []) as Record<string, string>[]).map((row) => row[key]));

  return buildRunDay({
    date,
    holiday: holidays.data?.[0] ? (holidays.data[0].reason ?? 'No service') : null,
    runs: timetable.runs,
    students: students.data ?? [],
    picks: (picks.data ?? []).filter((row) => String(row.day_of_week).toLowerCase() === weekday),
    offIds: [...ids(skips, 'student_id'), ...ids(pauses, 'student_id'), ...(breaks.error ? [] : ((breaks.data ?? []) as string[]))],
    trips: (trips.data ?? []) as DayInput['trips'],
    rides: (rides.data ?? []) as DayInput['rides'],
    daily: daily.data ?? [],
    coasters: coasters.data ?? [],
    drivers: drivers.data ?? [],
    awayDriverIds: ids(leave, 'driver_id'),
    extras: extras.error ? [] : (extras.data ?? []),
    stops: stops.data ?? [],
    campuses: campuses.data ?? [],
  });
}

/** Saves the office's vans, seats every rider, and tells them on WhatsApp (once, unless something changed). */
export async function publishRuns(service: SupabaseClient, date: string, { trips, places = [], drop = [] }: { trips: TripInput[]; places?: PlaceInput[]; drop?: string[] }) {
  const { data, error } = await service.rpc('publish_runs', { p_date: date, p_trips: trips, p_places: places, p_drop: drop });
  if (error) throw Object.assign(new Error(error.message), { refused: error.code === '23514' });
  const whatsapp: WhatsAppSummary = await notifyRunRiders(service, date).catch((cause) => {
    console.error('[runs] rider messages failed', cause instanceof Error ? cause.message : cause);
    return { sent: 0, failed: 0, skipped: 0 };
  });
  return { result: data as RunPublish, whatsapp };
}

/**
 * The nightly job: publishes the day with the office's vans plus suggestions.
 * Null when there are no runs, so the older plan covers everyone. `stuck` are
 * riders the office still has to look at: no van free, or their run is gone.
 */
export async function publishRunDay(service: SupabaseClient, date: string) {
  const day = await loadRunDay(service, date);
  if (!day || day.holiday) return null;
  const lost = day.loose.filter((rider) => rider.legs.some((leg) => leg.was)).length;
  if (!day.runs.some((run) => run.riders.length)) return lost ? { trips: 0, riders: 0, waiting: 0, skipped: 0, whatsapp: null, stuck: lost } : null;
  const { result, whatsapp } = await publishRuns(service, date, { trips: suggestedTrips(day) });
  return { ...result, whatsapp, stuck: result.waiting + lost };
}

export type Assignment = { studentId: string; morning: string | null; evening: string | null; extraId: string | null };

/**
 * The office puts riders on a run: those who booked an older time, whose run
 * was switched off, or who asked for an extra day. Returns who couldn't be moved.
 */
export async function assignRuns(service: SupabaseClient, date: string, list: Assignment[]) {
  const failed: { studentId: string; reason: string }[] = [];
  for (const item of list) {
    const key = { student_id: item.studentId, week_start: weekStartOf(date), day_of_week: weekdayOf(date) };
    const runs = { ...(item.morning ? { morning_run_id: item.morning } : {}), ...(item.evening ? { evening_run_id: item.evening } : {}) };
    if (!Object.keys(runs).length) continue;
    const updated = item.extraId ? { data: [], error: null } : await service.from('weekly_schedules').update(runs).match(key).select('student_id');
    const { error } = updated.error || updated.data?.length ? updated : await service.from('weekly_schedules').insert({ ...key, ...runs });
    if (error) {
      failed.push({ studentId: item.studentId, reason: error.message });
      continue;
    }
    // The same run on their later weeks (they may have booked the whole semester).
    if (!item.extraId) await service.rpc('repeat_run_fix', { p_student: item.studentId, p_date: date, p_morning: item.morning, p_evening: item.evening });
    if (item.extraId) await service.from('extra_ride_requests').update({ status: 'given' }).eq('id', item.extraId).eq('status', 'waiting');
  }
  return failed;
}
