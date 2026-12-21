'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { addDays, getPakistanDate } from '@/lib/date/pakistan';
import { driverApi, isOfflineError, type DriverApiResult } from '@/lib/driver/api';
import { addOp, applyOps, parseOps, pruneOps, queueKey, sendOps, unsent, type DriverOp, type SendResult } from '@/lib/ops/offline-queue';
import { shiftsFromDailyList, shiftsFromRuns, type DailyRider, type DayTrip, type Shift, type TripEvent, type VanCheck } from '@/lib/driver/trip-flow';

export const storageGet = (key: string) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
export const storageSet = (key: string, value: string | null) => {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Private mode: the value lives in memory for this visit.
  }
};

const one = <T,>(value: T | T[] | null): T | null => (Array.isArray(value) ? value[0] ?? null : value);
const missing = (message?: string) => /does not exist|schema cache|could not find/i.test(message ?? '');
/** The last day loaded, for opening the app without signal. Removed at log out. */
const copyKey = (driverId: string) => `ee-driver-day:${driverId}`;

const CHECK_COLUMNS = 'fuel_ok, tyres_ok, lights_ok, brakes_ok, mirrors_horn_ok';
const EVERY = 60_000;
const RETRY = 15_000;

type Base = { date: string; shifts: Shift[]; check: VanCheck | null };
type Failure = { status?: number; message: string } | null;

/** The driver's shifts for a date: from runs, or from the older daily list. */
export async function fetchShifts(supabase: SupabaseClient, driverId: string, date: string): Promise<{ shifts: Shift[]; error: string | null }> {
  // Events with run columns first; a database without runs doesn't have them.
  const eventsQuery = async (): Promise<TripEvent[]> => {
    const ask = (columns: string) => supabase.from('trip_events').select(columns).eq('driver_id', driverId).eq('trip_date', date).order('created_at');
    const first = await ask('leg, kind, created_at, trip_id, route_id');
    const { data } = first.error && missing(first.error.message) ? await ask('leg, kind, created_at') : first;
    return (data ?? []) as unknown as TripEvent[];
  };
  const [runs, events] = await Promise.all([supabase.rpc('driver_day', { p_date: date }).then((result) => result), eventsQuery()]);
  if (runs.error && !missing(runs.error.message)) return { shifts: [], error: runs.error.message };
  const trips = (runs.data ?? []) as DayTrip[];
  if (trips.length) return { shifts: shiftsFromRuns(trips, events), error: null };

  const query = (columns: string) => supabase.from('daily_assignments').select(columns).eq('driver_id', driverId).eq('assignment_date', date);
  const stopsCall = supabase.rpc('driver_trip_stops', { p_date: date }).then((result) => result);
  let { data, error } = await query('student_id, coaster_id, seat_confirmed, attendance_status, driver_arrived_at, late_cancel_reason, coasters(coaster_number, seat_capacity)');
  if (error && missing(error.message)) ({ data, error } = await query('student_id, coaster_id, seat_confirmed, attendance_status, coasters(coaster_number, seat_capacity)'));
  if (error) return { shifts: [], error: error.message };
  type Row = {
    student_id: string; coaster_id: string | null; seat_confirmed: boolean; attendance_status: DailyRider['attendance']; driver_arrived_at?: string | null; late_cancel_reason?: string | null;
    coasters: { coaster_number: string; seat_capacity: number | null } | { coaster_number: string; seat_capacity: number | null }[] | null;
  };
  const rows = (data ?? []) as unknown as Row[];
  if (!rows.length) return { shifts: [], error: null };
  const { data: stopRows, error: stopsError } = await stopsCall;
  if (stopsError) return { shifts: [], error: stopsError.message };
  const stops = (stopRows ?? []) as { student_id: string; full_name: string; pickup_point: string | null; morning_time: string | null; evening_time: string | null; phone?: string | null; gender?: DailyRider['gender'] }[];
  const rank = new Map(stops.map((stop, index) => [stop.student_id, index]));
  const riders = [...rows]
    .sort((a, b) => (rank.get(a.student_id) ?? 999) - (rank.get(b.student_id) ?? 999))
    .map((row): DailyRider => {
      const stop = stops.find((item) => item.student_id === row.student_id);
      return {
        studentId: row.student_id,
        name: stop?.full_name ?? 'Student',
        gender: stop?.gender ?? null,
        phone: stop?.phone ?? null,
        stop: stop?.pickup_point ?? null,
        morningTime: stop?.morning_time ?? null,
        eveningTime: stop?.evening_time ?? null,
        confirmed: row.seat_confirmed,
        attendance: row.attendance_status,
        cancelled: Boolean(row.late_cancel_reason),
        arrivedAt: row.driver_arrived_at ?? null,
      };
    });
  const van = one(rows[0].coasters);
  return { shifts: shiftsFromDailyList(riders, { id: rows[0].coaster_id, number: van?.coaster_number ?? null, seats: van?.seat_capacity ?? null }, events), error: null };
}

/** Today's van check. `cleared_at` is missing until the runs database update. */
async function fetchCheck(supabase: SupabaseClient, driverId: string, date: string): Promise<{ check: VanCheck | null; failed: boolean }> {
  const ask = (columns: string) => supabase.from('vehicle_checks').select(columns).eq('driver_id', driverId).eq('check_date', date).maybeSingle();
  const first = await ask(`${CHECK_COLUMNS}, cleared_at`);
  const { data, error } = first.error && missing(first.error.message) ? await ask(CHECK_COLUMNS) : first;
  return { check: (data as unknown as VanCheck | null) ?? null, failed: Boolean(error) };
}

/** Lost signal, a busy server or an expired login: worth another try. */
const verdict = (error: Failure, status: number): { result: SendResult; offline?: boolean } => {
  if (!error) return { result: 'sent' };
  if (status === 0 || isOfflineError(error.message)) return { result: 'later', offline: true };
  return status === 401 || status === 408 || status === 429 || status >= 500 ? { result: 'later' } : { result: 'refused' };
};

/**
 * The driver's day: today's shifts with every tap applied at once, and a queue
 * that sends those taps in the background, whenever there is signal.
 */
export function useDriverDay({
  supabase,
  driverId,
  onRefused,
  onSent,
}: {
  supabase: SupabaseClient;
  driverId: string | null;
  /** The server said no: the screen goes back to what the server has. */
  onRefused: (op: DriverOp, reason: string | null) => void;
  onSent: (op: DriverOp, result: DriverApiResult | null) => void;
}) {
  const [today] = useState(() => getPakistanDate());
  const [base, setBase] = useState<Base | null>(null);
  const [ops, setOps] = useState<DriverOp[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [syncedAt, setSyncedAt] = useState<number | null>(null);

  const list = useRef<DriverOp[]>([]);
  const sending = useRef<string | null>(null);
  const running = useRef(false);
  /** Why the server refused the last trip update. */
  const refusal = useRef<string | null>(null);
  /** Goes up with every tap and every send, so an older download is never shown. */
  const version = useRef(0);
  const handlers = useRef({ onRefused, onSent });
  useEffect(() => {
    handlers.current = { onRefused, onSent };
  });

  const write = useCallback((next: DriverOp[]) => {
    list.current = next;
    setOps(next);
    if (driverId) storageSet(queueKey(driverId), next.length ? JSON.stringify(next) : null);
  }, [driverId]);

  const refresh = useCallback(async () => {
    if (!driverId) return;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const before = version.current;
      const [{ shifts, error: failed }, check] = await Promise.all([fetchShifts(supabase, driverId, today), fetchCheck(supabase, driverId, today)]);
      if (failed) {
        setError(isOfflineError(failed) ? 'offline' : failed);
        setLoaded(true);
        return;
      }
      // A tap was made or sent meanwhile: this copy may miss it, so ask again.
      if (version.current !== before) continue;
      setBase((old) => {
        const next = { date: today, shifts, check: check.failed ? old?.check ?? null : check.check };
        storageSet(copyKey(driverId), JSON.stringify(next));
        return next;
      });
      setError(null);
      setLoaded(true);
      setSyncedAt(Date.now());
      return;
    }
    setLoaded(true);
  }, [driverId, supabase, today]);

  const send = useCallback(async (op: DriverOp): Promise<{ result: SendResult; offline?: boolean }> => {
    if (!driverId) return { result: 'later' };
    if (op.kind === 'check') {
      const { cleared_at: _cleared, ...values } = op.check;
      void _cleared;
      const { error: failed, status } = await supabase
        .from('vehicle_checks')
        .upsert({ driver_id: driverId, coaster_id: op.coasterId, check_date: op.date, ...values }, { onConflict: 'driver_id,check_date' });
      return verdict(failed, status);
    }
    const run = op.source === 'run';
    if (op.kind === 'event') {
      // An older app version kept "left the gate" on a day without runs as a campus tap.
      const kind = op.event === 'campus' && !run ? 'on_the_way' : op.event;
      const answer = await driverApi('/api/driver/trip-status', { leg: op.leg, kind, at: op.at, ...(run ? { tripId: op.shiftId, routeId: op.event === 'campus' ? op.campusKey : undefined } : {}) });
      const outcome = verdict(answer.ok ? null : { message: answer.error ?? '' }, answer.status);
      if (outcome.result === 'sent') handlers.current.onSent(op, answer);
      if (outcome.result === 'refused') refusal.current = answer.error ?? null;
      return outcome;
    }
    if (op.kind === 'absent') return { result: 'sent' };
    if (op.kind === 'count') {
      const { error: failed, status } = await supabase.rpc('save_headcount', { p_trip: op.shiftId, p_count: op.count, p_at: op.at });
      return verdict(failed, status);
    }
    const table = supabase.from(run ? 'run_riders' : 'daily_assignments');
    const changes = run
      ? op.kind === 'status'
        ? { status: op.status, marked_at: op.at, ...(op.status === 'boarded' ? { boarded_at: op.boardedAt ?? op.at } : {}) }
        : op.kind === 'arrive'
          ? { van_arrived_at: op.at }
          : { dropped_at: op.undo ? null : op.at }
      : op.kind === 'status'
        ? { attendance_status: op.status === 'boarded' ? 'present' : op.status === 'booked' ? null : 'absent', picked_up_at: op.status === 'boarded' ? op.boardedAt ?? op.at : null }
        : { driver_arrived_at: op.at };
    const update = table.update(changes);
    const mine = run ? update.in('id', op.riders) : update.in('student_id', op.riders).eq('driver_id', driverId).eq('assignment_date', op.date);
    const { data, error: failed, status } = await (op.kind === 'arrive' ? mine.is(run ? 'van_arrived_at' : 'driver_arrived_at', null) : mine).select(run ? 'id' : 'student_id');
    // Nothing changed: the office moved these riders off this van.
    if (!failed && op.kind === 'status' && !data?.length) return { result: 'refused' };
    return verdict(failed, status);
  }, [driverId, supabase]);
  const flush = useCallback(async () => {
    if (running.current || !unsent(list.current).length) return;
    running.current = true;
    let reload = false;
    await sendOps({
      read: () => list.current,
      write,
      send,
      onSending: (id) => {
        sending.current = id;
      },
      onDone: (op, result) => {
        version.current += 1;
        if (result === 'refused') {
          reload = true;
          handlers.current.onRefused(op, refusal.current);
          refusal.current = null;
          return;
        }
        // Only apply synced ops to today's shifts/check so yesterday's delayed taps never mutate today.
        if (op.date !== today) return;
        if (op.kind === 'check') reload = true;
        setSyncedAt(Date.now());
        setBase((old) => old && { ...old, shifts: applyOps(old.shifts, [op]), check: op.kind === 'check' ? { cleared_at: old.check?.cleared_at, ...op.check } : old.check });
      },
    });
    running.current = false;
    if (reload) void refresh();
  }, [refresh, send, today, write]);

  /** One tap: on screen now, on the server as soon as possible. */
  const tap = useCallback((op: Distribute<DriverOp>) => {
    const full = { ...op, id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, date: today, at: new Date().toISOString() } as DriverOp;
    version.current += 1;
    write(addOp(list.current, full, sending.current));
    void flush();
  }, [flush, today, write]);

  useEffect(() => {
    if (!driverId) return;
    const start = window.setTimeout(() => {
      write(pruneOps(parseOps(storageGet(queueKey(driverId))), today, addDays(today, -1)));
      try {
        const copy = JSON.parse(storageGet(copyKey(driverId)) ?? 'null') as Base | null;
        // No signal at opening time: yesterday's copy is useless, today's is not.
        if (copy?.date === today && Array.isArray(copy.shifts)) setBase((old) => old ?? copy);
      } catch {
        // A damaged copy is ignored.
      }
      void refresh().then(flush);
    }, 0);
    const again = () => {
      if (document.hidden) return;
      // Left open overnight: start the new day fresh.
      if (getPakistanDate() !== today && navigator.onLine) {
        window.location.reload();
        return;
      }
      void flush().then(refresh);
    };
    const online = () => void flush().then(refresh);
    const retry = window.setInterval(() => void flush(), RETRY);
    const poll = window.setInterval(again, EVERY);
    window.addEventListener('online', online);
    document.addEventListener('visibilitychange', again);
    return () => {
      window.clearTimeout(start);
      window.clearInterval(retry);
      window.clearInterval(poll);
      window.removeEventListener('online', online);
      document.removeEventListener('visibilitychange', again);
    };
  }, [driverId, flush, refresh, today, write]);

  const shifts = useMemo(() => applyOps(base?.shifts ?? [], ops.filter((op) => op.date === today)), [base, ops, today]);
  const check = useMemo(() => {
    const pending = ops.filter((op) => op.kind === 'check' && op.date === today).pop();
    return pending?.kind === 'check' ? { cleared_at: base?.check?.cleared_at, ...pending.check } : base?.check ?? null;
  }, [base, ops, today]);

  /** Forgets the riders' names and numbers on this phone. Unsent taps stay. */
  const forget = useCallback(() => {
    if (driverId) storageSet(copyKey(driverId), null);
  }, [driverId]);

  return { today, shifts, check, loaded: loaded || Boolean(base), error, waiting: unsent(ops).length, syncedAt, tap, refresh, forget };
}

/** Each kind of tap without the parts the hook fills in. */
type Distribute<T> = T extends DriverOp ? Omit<T, 'id' | 'date' | 'at' | 'tries'> : never;
export type Tap = Distribute<DriverOp>;
