import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import { weekdayOf, weekStartOf } from '@/lib/date/pakistan';
import { isMissingSchema } from '@/lib/ops/publish-plan';
import { notifyRunRiders } from '@/lib/whatsapp/run-assignment';
import { toSaved, type BoardInput, type SavedVan } from '@/lib/board/day';
import { DEFAULT_OPERATIONS_SETTINGS, fetchOperationsSettings } from '@/lib/settings/operations';
import { isoWeekday } from '@/lib/schedule-cutoffs';
import { buildRunDay, droppedTrips, suggestedTrips, type DayInput, type RunDay } from './day-plan';
import { fetchRuns } from './timetable';

type WhatsAppSummary = { sent: number; failed: number; skipped: number };
export type RunPublish = { trips: number; riders: number; waiting: number; skipped: number };
export type TripInput = { run_id: string; coaster_id: string; driver_id: string; loads?: SavedVan['loads'] };
export type PlaceInput = { student_id: string; run_id: string; coaster_id: string };

/** What the sector board adds to a day; null before its database update. */
async function loadBoard(service: SupabaseClient, date: string): Promise<BoardInput | null> {
  const [sectors, areas, homeRoutes, links, shifts, plans, loads, settings] = await Promise.all([
    service.from('sectors').select('id, name').order('sort_order').order('name'),
    service.from('pickup_zones').select('id, name').order('sort_order'),
    service.from('home_routes').select('id, name, area_id, near').order('sort_order').order('name'),
    service.from('home_route_sectors').select('home_route_id, sector_id, minutes'),
    service.from('shifts').select('id, sector_id, leg, name, at_time'),
    service.from('shift_plans').select('shift_id, plan_date, weekday, vans, saved_by').or(`plan_date.eq.${date},weekday.eq.${isoWeekday(date)}`),
    service.from('trip_loads').select('trip_id, run_id, pickup_point_id, run_trips!inner(run_date)').eq('run_trips.run_date', date).limit(5000),
    fetchOperationsSettings(service),
  ]);
  const failed = [sectors, homeRoutes, links, shifts, plans, loads].find((result) => result.error);
  if (failed?.error) {
    if (isMissingSchema(failed.error)) return null;
    throw new Error(failed.error.message);
  }
  return {
    sectors: sectors.data ?? [],
    areas: areas.data ?? [],
    homeRoutes: (homeRoutes.data ?? []) as BoardInput['homeRoutes'],
    links: links.data ?? [],
    shifts: (shifts.data ?? []) as BoardInput['shifts'],
    plans: (plans.data ?? []) as BoardInput['plans'],
    loads: (loads.data ?? []) as unknown as BoardInput['loads'],
    small: (settings ?? DEFAULT_OPERATIONS_SETTINGS).small_group,
  };
}

/** The day's runs as the office sees them. Null before the database update that adds runs. */
export async function loadRunDay(service: SupabaseClient, date: string): Promise<RunDay | null> {
  const timetable = await fetchRuns(service);
  if (timetable.error) {
    if (isMissingSchema({ message: timetable.error })) return null;
    throw new Error(timetable.error);
  }
  const studentsQuery = async () => {
    const res = await service.from('profiles').select('id, full_name, gender, photo_path, route_id, pickup_point_id').eq('role', 'student').eq('status', 'active').limit(10000);
    if (!res.error || !isMissingSchema(res.error)) return res;
    return service.from('profiles').select('id, full_name, gender, route_id, pickup_point_id').eq('role', 'student').eq('status', 'active').limit(10000);
  };
  const driversQuery = async () => {
    const res = await service
      .from('drivers')
      .select('id, full_name, usual_vehicle_id, standby_home_route_id, standby_sector_id, standby_label, standby_lat, standby_lng')
      .eq('active', true);
    if (!res.error || !isMissingSchema(res.error)) return res;
    return service.from('drivers').select('id, full_name, usual_vehicle_id').eq('active', true);
  };
  const stopsQuery = async () => {
    const res = await service.from('pickup_points').select('id, name, latitude, longitude');
    if (!res.error || !isMissingSchema(res.error)) return res;
    return service.from('pickup_points').select('id, name');
  };
  const [students, picks, skips, pauses, trips, rides, coasters, drivers, leave, extras, stops, campuses, holidays, daily, breaks, board] = await Promise.all([
    studentsQuery(),
    service.from('weekly_schedules').select('student_id, day_of_week, pickup_point_id, morning_departure, evening_departure, morning_run_id, evening_run_id').eq('week_start', weekStartOf(date)).ilike('day_of_week', weekdayOf(date)).limit(10000),
    service.from('ride_skips').select('student_id').eq('skip_date', date).limit(10000),
    service.from('seat_pauses').select('student_id').lte('start_date', date).gte('end_date', date).limit(10000),
    service.from('run_trips').select('*').eq('run_date', date).order('created_at'),
    service.from('run_riders').select('student_id, leg, run_id, trip_id, status, walk_on, stop_name, stop_time').eq('run_date', date).limit(10000),
    service.from('coasters').select('*'),
    driversQuery(),
    service.from('driver_leave_requests').select('driver_id').eq('status', 'approved').lte('start_date', date).gte('end_date', date),
    service.from('extra_ride_requests').select('id, student_id, note').eq('ride_date', date).eq('status', 'waiting').order('created_at'),
    stopsQuery(),
    service.from('routes').select('id, name'),
    service.from('holidays').select('reason').eq('date', date).limit(1),
    service.from('daily_assignments').select('student_id, coaster_id, driver_id').eq('assignment_date', date).limit(10000),
    // University breaks; nobody until the database update that adds them.
    service.rpc('students_on_break', { p_date: date }),
    timetable.runs.some((run) => run.fromShift) ? loadBoard(service, date) : null,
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
    board,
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
  const { result, whatsapp } = await publishRuns(service, date, { trips: suggestedTrips(day), drop: droppedTrips(day) });
  // Where the app had to choose, it says so on the board, so the office can look in the morning.
  const unseen = (day.board?.shifts ?? []).filter((shift) => shift.fixes.length);
  for (const shift of unseen) await savePlan(service, { shiftId: shift.id, date }, toSaved(shift.vans), null);
  return { ...result, whatsapp, stuck: result.waiting + lost };
}

/** Keeps a shift's vans for one date, or for every such weekday. `by` empty = the app chose them. */
export async function savePlan(service: SupabaseClient, key: { shiftId: string } & ({ date: string } | { weekday: number }), vans: SavedVan[], by: string | null) {
  const when = 'date' in key ? { plan_date: key.date } : { weekday: key.weekday };
  const { error } = await service.from('shift_plans').upsert({ shift_id: key.shiftId, ...when, vans, saved_by: by, saved_at: new Date().toISOString() }, { onConflict: 'date' in key ? 'shift_id,plan_date' : 'shift_id,weekday' });
  if (error) throw new Error(error.message);
}

/**
 * The office approves a shift's vans, for that day or every such weekday.
 * If students have already been told their van, the change goes out now.
 */
export async function approveShift(service: SupabaseClient, date: string, { shiftId, vans, every, by }: { shiftId: string; vans: SavedVan[]; every: boolean; by: string }) {
  const day = await loadRunDay(service, date);
  const shift = day?.board?.shifts.find((item) => item.id === shiftId);
  if (!day || !shift) throw Object.assign(new Error('That shift has changed. Open the board again.'), { refused: true });
  const here = new Set(shift.lists.map((list) => list.runId));
  if (vans.some((van) => !here.has(van.run_id) || van.loads.some((load) => !here.has(load.run_id)))) throw Object.assign(new Error('A van can only take students on this shift.'), { refused: true });
  let sent: Awaited<ReturnType<typeof publishRuns>> | null = null;
  if (shift.published) {
    const started = new Set(day.trips.filter((trip) => trip.startedAt).map((trip) => `${trip.runId}:${trip.vanId}`));
    sent = await publishRuns(service, date, {
      trips: vans.filter((van) => !started.has(`${van.run_id}:${van.coaster_id}`)),
      drop: droppedTrips(day, [{ lists: shift.lists, vans: vans.map((van) => ({ vanId: van.coaster_id, runId: van.run_id })) }]),
    });
  }
  await savePlan(service, { shiftId, date }, vans, by);
  if (every) await savePlan(service, { shiftId, weekday: isoWeekday(date) }, vans, by);
  return { shift: shift.name, sent };
}

/** Tells everyone on the board their van now, instead of waiting for tonight. */
export async function publishBoard(service: SupabaseClient, date: string, by: string) {
  const day = await loadRunDay(service, date);
  if (!day?.board) throw Object.assign(new Error('There is nothing on the board to publish.'), { refused: true });
  const onBoard = new Set(day.board.shifts.flatMap((shift) => shift.lists.map((list) => list.runId)));
  const answer = await publishRuns(service, date, { trips: suggestedTrips(day).filter((trip) => onBoard.has(trip.run_id)), drop: droppedTrips(day) });
  for (const shift of day.board.shifts.filter((item) => item.fixes.length)) await savePlan(service, { shiftId: shift.id, date }, toSaved(shift.vans), by);
  return answer;
}

export type Assignment = { studentId: string; morning: string | null; evening: string | null; extraId: string | null };

/**
 * The office puts riders on a run: those who booked an older time, whose run
 * was switched off, or who asked for an extra day. Returns who couldn't be moved.
 */
export async function assignRuns(service: SupabaseClient, date: string, list: Assignment[]) {
  const failed: { studentId: string; reason: string }[] = [];
  for (const item of list) {
    const week = weekStartOf(date);
    const day = weekdayOf(date);
    const key = { student_id: item.studentId, week_start: week, day_of_week: day };
    const runs = { ...(item.morning ? { morning_run_id: item.morning } : {}), ...(item.evening ? { evening_run_id: item.evening } : {}) };
    if (!Object.keys(runs).length) {
      failed.push({ studentId: item.studentId, reason: 'Choose a morning or evening run.' });
      continue;
    }
    const updateExisting = () =>
      service
        .from('weekly_schedules')
        .update(runs)
        .eq('student_id', item.studentId)
        .eq('week_start', week)
        .ilike('day_of_week', day)
        .select('student_id');

    let error: { message: string; code?: string } | null = null;
    if (item.extraId) {
      const inserted = await service.from('weekly_schedules').insert({ ...key, ...runs });
      if (inserted.error && (inserted.error.code === '23505' || /duplicate key|unique constraint/i.test(inserted.error.message))) {
        error = (await updateExisting()).error;
      } else {
        error = inserted.error;
      }
    } else {
      const updated = await updateExisting();
      error = updated.error || updated.data?.length ? updated.error : (await service.from('weekly_schedules').insert({ ...key, ...runs })).error;
    }
    if (error) {
      failed.push({ studentId: item.studentId, reason: error.message });
      continue;
    }
    // The same run on their later weeks (they may have booked the whole semester).
    if (!item.extraId) {
      const { error: repeatErr } = await service.rpc('repeat_run_fix', { p_student: item.studentId, p_date: date, p_morning: item.morning, p_evening: item.evening });
      if (repeatErr) failed.push({ studentId: item.studentId, reason: repeatErr.message });
    }
    if (item.extraId) {
      const { error: extraErr } = await service.from('extra_ride_requests').update({ status: 'given' }).eq('id', item.extraId).eq('student_id', item.studentId).eq('status', 'waiting');
      if (extraErr) failed.push({ studentId: item.studentId, reason: extraErr.message });
    }
  }
  return failed;
}
