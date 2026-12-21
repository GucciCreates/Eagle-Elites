import { NextResponse } from 'next/server';
import { apiError, isIsoDate, isUuid } from '@/lib/api/validate';
import type { SavedVan } from '@/lib/board/day';
import { addDays, getPakistanDate } from '@/lib/date/pakistan';
import { isoWeekday } from '@/lib/schedule-cutoffs';
import { approveShift, assignRuns, loadRunDay, publishBoard, publishRuns, type Assignment, type PlaceInput, type TripInput } from '@/lib/runs/day';
import { createServiceClient, getAdminFromRequest, getAdminRole } from '@/lib/supabase/service';

const listOf = <T>(value: unknown, keys: string[]): T[] | null =>
  value === undefined ? [] : Array.isArray(value) && value.length <= 5000 && value.every((item) => item && typeof item === 'object' && keys.every((key) => isUuid((item as Record<string, unknown>)[key]))) ? (value as T[]) : null;
/** A shift's vans: each with its run, driver, and the lists (and stops) it takes. */
const vansOf = (value: unknown): SavedVan[] | null => {
  const list = listOf<SavedVan>(value, ['run_id', 'coaster_id', 'driver_id']);
  if (!list || list.length > 60) return null;
  const ok = list.every((van) => Array.isArray(van.loads) && van.loads.length > 0 && van.loads.length <= 60 && van.loads.every((load) => isUuid(load?.run_id) && (load.points === null || (Array.isArray(load.points) && load.points.length > 0 && load.points.every(isUuid)))));
  // Only these fields are kept.
  return ok ? list.map((van) => ({ run_id: van.run_id, coaster_id: van.coaster_id, driver_id: van.driver_id, loads: van.loads.map((load) => ({ run_id: load.run_id, points: load.points })) })) : null;
};
const uuidOrNull = (value: unknown) => value === null || value === undefined || isUuid(value);

/**
 * A day of runs for the office.
 * POST { date }                                             → the day
 * POST { date, action: 'publish', trips, places?, drop? }   → saves the vans
 * POST { date, action: 'assign', riders: [{studentId, morning, evening, extraId}] }
 * POST { date, action: 'approve', shift, vans, every }      → a shift's vans on the board
 * POST { date, action: 'forget', shift }                    → stop keeping them every week
 * POST { date, action: 'publish-board' }                    → tell everyone on the board now
 * Each answer carries the day as it is now. Accounts staff can look, not change.
 */
export async function POST(request: Request) {
  const service = createServiceClient();
  if (!service) return apiError(503, 'Server is missing SUPABASE_SERVICE_ROLE_KEY.');
  const adminId = await getAdminFromRequest(request, service);
  if (!adminId) return apiError(401, 'Unauthorized');

  let body: { date?: unknown; action?: unknown; trips?: unknown; places?: unknown; drop?: unknown; riders?: unknown; shift?: unknown; vans?: unknown; every?: unknown };
  try {
    body = await request.json();
  } catch {
    return apiError(400, 'Invalid JSON');
  }
  const today = getPakistanDate();
  if (!isIsoDate(body.date) || body.date < today || body.date > addDays(today, 14)) return apiError(400, 'Pick a date from today up to two weeks ahead.');
  const date = body.date;
  const changing = body.action !== undefined;
  if (changing) {
    const role = await getAdminRole(service, adminId);
    if (role !== 'owner' && role !== 'operations') return apiError(403, 'Only owners and operations staff can plan runs.');
  }
  const log = (action: string, details: Record<string, unknown>) => service.from('admin_activity_log').insert({ admin_id: adminId, action, details: { date, ...details } });

  try {
    if (body.action === 'assign') {
      const riders = listOf<Assignment>(body.riders, ['studentId']);
      if (!riders?.length || !riders.every((item) => uuidOrNull(item.morning) && uuidOrNull(item.evening) && uuidOrNull(item.extraId) && Boolean(item.morning || item.evening))) return apiError(400, 'Choose a run for at least one rider.');
      const failed = await assignRuns(service, date, riders);
      if (failed.length < riders.length) await log('Put riders on runs', { count: riders.length - failed.length });
      return NextResponse.json({ ok: true, day: await loadRunDay(service, date), moved: riders.length - failed.length, failed });
    }
    if (body.action === 'publish') {
      const trips = listOf<TripInput>(body.trips, ['run_id', 'coaster_id', 'driver_id']);
      const places = listOf<PlaceInput>(body.places, ['student_id', 'run_id', 'coaster_id']);
      const drop = body.drop === undefined ? [] : Array.isArray(body.drop) && body.drop.length <= 500 && body.drop.every(isUuid) ? (body.drop as string[]) : null;
      const loadsValid = trips?.every((trip) => {
        const loads = (trip as { loads?: unknown }).loads;
        if (loads === undefined) return true;
        return Array.isArray(loads) && loads.length > 0 && loads.length <= 60 && loads.every((load) => {
          const item = load as { run_id?: unknown; points?: unknown };
          return isUuid(item?.run_id) && (item.points === null || (Array.isArray(item.points) && item.points.length > 0 && item.points.every(isUuid)));
        });
      });
      if (!trips || !loadsValid || !places || !drop) return apiError(400, 'Every van needs a run and a driver.');
      const { result, whatsapp } = await publishRuns(service, date, { trips, places, drop });
      await log('Published runs', { count: result.trips, riders: result.riders, waiting: result.waiting });
      return NextResponse.json({ ok: true, day: await loadRunDay(service, date), published: result, whatsapp });
    }
    if (body.action === 'approve') {
      const vans = vansOf(body.vans);
      if (!isUuid(body.shift) || !vans) return apiError(400, 'Every van needs a driver and at least one stop.');
      const every = body.every === true;
      const { shift, sent } = await approveShift(service, date, { shiftId: body.shift, vans, every, by: adminId });
      await log('Approved vans', { shift, vans: vans.length, every });
      return NextResponse.json({ ok: true, day: await loadRunDay(service, date), published: sent?.result, whatsapp: sent?.whatsapp });
    }
    if (body.action === 'forget') {
      if (!isUuid(body.shift)) return apiError(400, 'Choose a shift.');
      const { error } = await service.from('shift_plans').delete().eq('shift_id', body.shift).eq('weekday', isoWeekday(date));
      if (error) throw new Error(error.message);
      await log('Stopped keeping vans', { shift: body.shift });
      return NextResponse.json({ ok: true, day: await loadRunDay(service, date) });
    }
    if (body.action === 'publish-board') {
      const { result, whatsapp } = await publishBoard(service, date, adminId);
      await log('Published the board', { count: result.trips, riders: result.riders, waiting: result.waiting });
      return NextResponse.json({ ok: true, day: await loadRunDay(service, date), published: result, whatsapp });
    }
    if (changing) return apiError(400, 'Unknown action.');
    return NextResponse.json({ ok: true, day: await loadRunDay(service, date) });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Could not load the day.';
    // Rules the database enforces come back in plain words ("EE-07 has more riders than seats…").
    return apiError((error as { refused?: boolean })?.refused ? 409 : 500, message);
  }
}
