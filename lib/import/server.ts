import 'server-only';

import { createHash, randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getPakistanDate, getPakistanTime } from '@/lib/date/pakistan';
import { isMissingSchema } from '@/lib/ops/publish-plan';
import { DEFAULT_OPERATIONS_SETTINGS, fetchOperationsSettings } from '@/lib/settings/operations';
import { LISTS, MAX_CELL, MAX_ROWS, type Lists } from './lists';
import { planImport, type ImportPlan, type Leg, type World } from './plan';

/** Something the office can fix, in plain words. Everything else is a server fault. */
export class ImportRefused extends Error {}
/** Before 20261229000000_import.sql. */
export class ImportNotReady extends Error {}

type Row = Record<string, unknown>;
type Account = { id: string; kind: 'rider' | 'driver' };
const PAGE = 1000;

/** Every row of a table; the API gives at most a thousand at a time. */
async function all<T = Row>(read: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const rows: T[] = [];
  for (;;) {
    const { data, error } = await read(rows.length, rows.length + PAGE - 1);
    if (error) throw isMissingSchema(error) ? new ImportNotReady(error.message) : new Error(error.message);
    const page = (data ?? []) as T[];
    rows.push(...page);
    if (page.length < PAGE) return rows;
  }
}

const hhmm = (time: unknown) => String(time ?? '').slice(0, 5);
const str = (value: unknown) => (typeof value === 'string' && value ? value : null);

/** What is saved now, as the checker needs it. */
export async function loadWorld(service: SupabaseClient, now = new Date()): Promise<World> {
  const today = getPakistanDate(now);
  const table = (name: string, columns: string, order = 'id') => all((from, to) => service.from(name).select(columns).order(order).range(from, to));
  const [settings, areas, sectors, universities, groups, homeRoutes, stops, links, shifts, gateTimes, runs, vans, drivers, riders, bookings, semesters] = await Promise.all([
    fetchOperationsSettings(service),
    table('pickup_zones', 'id, name'),
    table('sectors', 'id, name'),
    table('routes', 'id, name, price, sector_id'),
    table('departure_groups', 'id, university, active'),
    table('home_routes', 'id, name, area_id, active'),
    all((from, to) => service.from('pickup_points').select('id, name, home_route_id, route_position, minutes_from_first, active').not('home_route_id', 'is', null).order('id').range(from, to)),
    all((from, to) => service.from('home_route_sectors').select('home_route_id, sector_id, minutes').order('home_route_id').order('sector_id').range(from, to)),
    table('shifts', 'id, sector_id, leg, name, at_time, extra_minutes, weekdays, active'),
    all((from, to) => service.from('shift_times').select('shift_id, route_id, at_time').order('shift_id').order('route_id').range(from, to)),
    all((from, to) => service.from('runs').select('id, home_route_id, shift_id, kept_off').eq('from_shift', true).order('id').range(from, to)),
    table('coasters', 'id, coaster_number, vehicle_type, seat_capacity, home_route_id, sector_id, maintenance_status'),
    table('drivers', 'id, full_name, phone, email, cnic, usual_vehicle_id, licence_expires_on, active'),
    all((from, to) => service.from('profiles').select('id, full_name, phone, email, status, gender, route_id, requested_route_id, pickup_point_id, user_type, wants_ac, fee_start_date, fee_due_date, guardian_name, guardian_relation, guardian_phone').eq('role', 'student').order('id').range(from, to)),
    all((from, to) => service.from('ride_bookings').select('student_id, starts_on, ends_on, days').gt('ends_on', today).order('id').range(from, to)),
    table('semesters', 'university, starts_on, ends_on', 'starts_on'),
  ]);
  const cutoff = (settings ?? DEFAULT_OPERATIONS_SETTINGS).pickup_cutoff;
  return {
    today,
    tomorrowClosed: getPakistanTime(now) >= cutoff,
    areas: areas.map((row) => ({ id: String(row.id), name: String(row.name) })),
    sectors: sectors.map((row) => ({ id: String(row.id), name: String(row.name) })),
    universities: universities.map((row) => ({ id: String(row.id), name: String(row.name), price: Number(row.price) > 0 ? Number(row.price) : null, sectorId: str(row.sector_id) })),
    groups: groups.map((row) => ({ id: String(row.id), university: String(row.university ?? ''), active: row.active !== false })),
    homeRoutes: homeRoutes.map((row) => ({ id: String(row.id), name: String(row.name), areaId: str(row.area_id), active: row.active !== false })),
    stops: stops.map((row) => ({ id: String(row.id), name: String(row.name), homeRouteId: String(row.home_route_id), position: row.route_position as number | null, minutes: row.minutes_from_first as number | null, active: row.active !== false })),
    links: links.map((row) => ({ homeRouteId: String(row.home_route_id), sectorId: String(row.sector_id), minutes: Number(row.minutes) })),
    shifts: shifts.map((row) => ({ id: String(row.id), sectorId: String(row.sector_id), leg: row.leg as Leg, name: String(row.name), time: hhmm(row.at_time), weekdays: row.weekdays as number[] | null, active: row.active !== false, extra: Number(row.extra_minutes ?? 0) })),
    gateTimes: gateTimes.map((row) => ({ shiftId: String(row.shift_id), time: hhmm(row.at_time) })),
    runs: runs.filter((row) => row.home_route_id && row.shift_id).map((row) => ({ id: String(row.id), homeRouteId: String(row.home_route_id), shiftId: String(row.shift_id), off: row.kept_off === true })),
    vans: vans.map((row) => ({ id: String(row.id), number: String(row.coaster_number), type: String(row.vehicle_type ?? 'van'), seats: Number(row.seat_capacity), homeRouteId: str(row.home_route_id), sectorId: str(row.sector_id), status: str(row.maintenance_status) })),
    drivers: drivers.map((row) => ({ id: String(row.id), name: String(row.full_name ?? ''), phone: str(row.phone), email: String(row.email ?? ''), cnic: str(row.cnic), vanId: str(row.usual_vehicle_id), licence: str(row.licence_expires_on), active: row.active !== false })),
    riders: riders.map((row) => ({
      id: String(row.id), name: str(row.full_name), phone: str(row.phone), email: String(row.email ?? ''), status: str(row.status), gender: str(row.gender),
      universityId: str(row.route_id) ?? str(row.requested_route_id), stopId: str(row.pickup_point_id), kind: str(row.user_type), ac: row.wants_ac === true,
      feeStart: str(row.fee_start_date), feeDue: str(row.fee_due_date), guardian: str(row.guardian_name), relation: str(row.guardian_relation), guardianPhone: str(row.guardian_phone),
    })),
    bookings: bookings.map((row) => ({ studentId: String(row.student_id), startsOn: String(row.starts_on), endsOn: String(row.ends_on), days: (row.days ?? {}) as World['bookings'][number]['days'] })),
    semesters: semesters.map((row) => ({ university: String(row.university), startsOn: String(row.starts_on), endsOn: String(row.ends_on) })),
  };
}

/** The pasted lists, or null when they aren't rows of text. */
export function readLists(value: unknown): Lists | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const lists: Lists = {};
  for (const [name, grid] of Object.entries(value)) {
    const list = LISTS.find((item) => item.key === name);
    // A few rows over the limit still get the friendly message from the checker.
    if (!list || !Array.isArray(grid) || grid.length > MAX_ROWS * 3) return null;
    if (!grid.every((row) => Array.isArray(row) && row.length <= 60 && row.every((cell) => typeof cell === 'string' && cell.length <= MAX_CELL * 10))) return null;
    lists[list.key] = grid as string[][];
  }
  return lists;
}

/** The same lists over the same saved data always give the same fingerprint. */
export function fingerprint(lists: Lists, world: World, owner: boolean): { plan: ImportPlan; print: string } {
  let next = 0;
  const plan = planImport(lists, world, { owner, newId: () => `new-${(next += 1)}` });
  return { plan, print: createHash('sha256').update(JSON.stringify([plan.payload, plan.emails])).digest('hex') };
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Runs `job` over the list, ten at a time. Stops starting new ones after a failure. */
async function inTens<T>(list: T[], job: (item: T) => Promise<string | null>): Promise<string[]> {
  const failed: string[] = [];
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(10, list.length) }, async () => {
    while (next < list.length && !failed.length) {
      const problem = await job(list[(next += 1) - 1]);
      if (problem) failed.push(problem);
    }
  }));
  return failed;
}

/** One sign-in request, tried again when the service is busy. */
async function patiently(ask: () => Promise<{ error: { message: string; status?: number } | null }>) {
  let error: { message: string; status?: number } | null = null;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    if (attempt) await wait(400 * 2 ** attempt);
    try {
      ({ error } = await ask());
    } catch (cause) {
      error = { message: cause instanceof Error ? cause.message : 'No answer', status: 503 };
    }
    if (!error || (error.status && error.status < 500 && error.status !== 429)) return error;
  }
  return error;
}

/** Deletes sign-ins an import made. True when none of them is left. */
async function removeAccounts(service: SupabaseClient, accounts: Account[]): Promise<boolean> {
  if (!accounts.length) return true;
  for (let at = 0; at < accounts.length; at += 100) {
    await service.from('profiles').delete().in('id', accounts.slice(at, at + 100).map((account) => account.id)).eq('status', 'incomplete');
  }
  let clean = true;
  await inTens(accounts, async ({ id }) => {
    const error = await patiently(() => service.auth.admin.deleteUser(id));
    if (error && error.status !== 404 && !/not found/i.test(error.message)) clean = false;
    return null;
  });
  return clean;
}

async function setEmails(service: SupabaseClient, emails: { id: string; email: string }[]) {
  return inTens(emails, async ({ id, email }) => {
    const error = await patiently(() => service.auth.admin.updateUserById(id, { email, email_confirm: true }));
    return error ? (/already|registered|exists/i.test(error.message) ? `${email} already belongs to another account.` : `Could not save the email ${email}.`) : null;
  });
}

type ImportRow = { id: string; status: string; accounts: Account[]; emails: { id: string; from: string; to: string }[] };

/** Nothing was saved: takes back the sign-ins and emails. Does nothing if the import went through after all. */
async function giveUp(service: SupabaseClient, row: ImportRow): Promise<boolean> {
  const { data } = await service.from('imports').update({ status: 'failed' }).eq('id', row.id).in('status', ['preparing', 'failed']).select('id');
  if (!data?.length) return false;
  const clean = await removeAccounts(service, row.accounts);
  await setEmails(service, row.emails.map((email) => ({ id: email.id, email: email.from })));
  if (clean) await service.from('imports').update({ accounts: [], emails: [] }).eq('id', row.id);
  return true;
}

/** An import cut off halfway (a closed laptop, a lost connection) leaves empty sign-ins. The next visit removes them. */
export async function tidyImports(service: SupabaseClient) {
  const { data } = await service.from('imports').select('id, status, accounts, emails').in('status', ['preparing', 'failed', 'undone']).neq('accounts', '[]').lt('created_at', new Date(Date.now() - 15 * 60_000).toISOString()).limit(5);
  for (const row of (data ?? []) as ImportRow[]) {
    if (row.status === 'undone') {
      if (await removeAccounts(service, row.accounts)) await service.from('imports').update({ accounts: [], emails: [] }).eq('id', row.id);
    } else await giveUp(service, row);
  }
}

export type LastImport = { id: string; at: string; summary: Record<string, unknown> };

/** The newest import that can still be undone. */
export async function lastImport(service: SupabaseClient): Promise<LastImport | null> {
  const { data, error } = await service.from('imports').select('id, saved_at, summary').eq('status', 'saved').gt('saved_at', new Date(Date.now() - 30 * 86_400_000).toISOString()).order('saved_at', { ascending: false }).limit(1);
  if (error) throw isMissingSchema(error) ? new ImportNotReady(error.message) : new Error(error.message);
  const row = data?.[0];
  return row ? { id: row.id as string, at: row.saved_at as string, summary: (row.summary ?? {}) as Record<string, unknown> } : null;
}

export async function saveLists(service: SupabaseClient, lists: Lists, { owner, adminId, seen }: { owner: boolean; adminId: string; seen: string }): Promise<Record<string, unknown>> {
  const world = await loadWorld(service);
  const { plan: checked, print } = fingerprint(lists, world, owner);
  if (!checked.preview.ready) throw new ImportRefused('Something changed since you checked. Check the lists again.');
  if (print !== seen) throw new ImportRefused('Something was changed in the app since you checked. Check the lists again, then save.');

  const { payload, emails, preview } = planImport(lists, world, { owner, newId: randomUUID });
  const people = [
    ...payload.drivers.filter((driver) => driver.is_new).map((driver) => ({ id: driver.id, kind: 'driver' as const, email: driver.email, name: driver.name })),
    ...payload.riders.filter((rider) => rider.is_new).map((rider) => ({ id: rider.id, kind: 'rider' as const, email: rider.email, name: rider.name })),
  ];
  const summary = { counts: preview.counts, questions: preview.questions.length };
  const row: ImportRow = { id: randomUUID(), status: 'preparing', accounts: people.map(({ id, kind }) => ({ id, kind })), emails };
  const { error: noted } = await service.from('imports').insert({ id: row.id, created_by: adminId, accounts: row.accounts, emails: row.emails, summary });
  if (noted) throw isMissingSchema(noted) ? new ImportNotReady(noted.message) : new Error(noted.message);

  try {
    const failed = await inTens(people, async (person) => {
      const error = await patiently(async () => {
        const answer = await service.auth.admin.createUser({
          id: person.id, email: person.email, email_confirm: true,
          user_metadata: { full_name: person.name, ...(person.kind === 'driver' ? { account_type: 'driver' } : {}) },
        });
        // A try that timed out may have worked; then this is our own account.
        if (answer.error && /already/i.test(answer.error.message)) {
          const mine = await service.auth.admin.getUserById(person.id);
          if (mine.data?.user) return { error: null };
        }
        if (!answer.error && answer.data.user?.id !== person.id) return { error: { message: 'The sign-in service gave a different id.', status: 400 } };
        return answer;
      });
      if (!error) return null;
      return /already|registered|exists/i.test(error.message) ? `${person.name}: ${person.email} already has an account that isn’t a rider or driver here (maybe the office’s own). Use another email.` : `${person.name}: the sign-in could not be made (${error.message}).`;
    });
    if (!failed.length) failed.push(...await setEmails(service, emails.map((email) => ({ id: email.id, email: email.to }))));
    if (failed.length) throw new ImportRefused(`${failed[0]} Nothing was saved.`);

    const { data, error } = await service.rpc('save_import', { p_import: row.id, p_plan: { ...payload, summary } });
    if (error) {
      // The rules in the database answer in plain words; a unique name taken meanwhile doesn't.
      if (error.code === '23514') throw new ImportRefused(`${error.message} Nothing was saved.`);
      throw Object.assign(new Error(error.message), { code: error.code });
    }
    return data as Record<string, unknown>;
  } catch (cause) {
    if (!(await giveUp(service, row))) {
      // The answer got lost, but the import went through.
      const { data } = await service.from('imports').select('status, summary').eq('id', row.id).maybeSingle();
      if (data?.status === 'saved') return data.summary as Record<string, unknown>;
    }
    if (cause instanceof ImportRefused) throw cause;
    console.error('[import] save failed', cause instanceof Error ? cause.message : cause);
    throw new ImportRefused('It could not be saved. Nothing was changed. Try again in a minute.');
  }
}

export async function undoImport(service: SupabaseClient, id: string, adminId: string): Promise<{ left: number }> {
  const { data, error } = await service.rpc('undo_import', { p_import: id, p_by: adminId });
  if (error) {
    if (isMissingSchema(error)) throw new ImportNotReady(error.message);
    if (error.code === '23514' || error.code === 'P0001') throw new ImportRefused(error.message);
    console.error('[import] undo failed', error.message);
    throw new ImportRefused('It could not be undone. Nothing was changed. Try again in a minute.');
  }
  const answer = data as { left: number; accounts: Account[]; emails: { id: string; from: string }[] };
  const clean = await removeAccounts(service, answer.accounts);
  await setEmails(service, answer.emails.map((email) => ({ id: email.id, email: email.from })));
  // Any sign-in left over is removed on the next visit.
  if (clean) await service.from('imports').update({ accounts: [], emails: [] }).eq('id', id);
  return { left: answer.left };
}

