'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import BrandLoader from '@/components/ui/brand-loader';
import { Emblem } from '@/components/brand/logo';
import Icon from '@/components/ui/icons';
import { StatusPill, Toast, type DriverToast } from '@/components/driver/kit';
import StartScreen, { type VehicleCheck } from '@/components/driver/start-screen';
import RunScreen, { type HereStatus, type RunStop } from '@/components/driver/run-screen';
import { ArriveScreen, DoneScreen, NoTripScreen } from '@/components/driver/finish-screens';
import { FuelSheet, LeaveSheet, ProblemSheet, TomorrowSheet } from '@/components/driver/sheets';
import { createClient } from '@/lib/supabase/client';
import { getPakistanDate, getPakistanTime } from '@/lib/date/pakistan';
import { driverApi, isOfflineError } from '@/lib/driver/api';
import { plainError } from '@/lib/offline';
import { addArrival, ARRIVAL_QUEUE_KEY, enqueue, flushQueue, parseArrivals, parseQueue, QUEUE_KEY, stampMark, type QueuedArrival, type QueuedMark } from '@/lib/ops/offline-queue';
import type { ProblemType, TripLeg } from '@/lib/ops/trip-messages';
import {
  currentRider,
  dropKey,
  finishKey,
  firstName,
  legForTime,
  nextRider,
  parseIdList,
  remaining,
  startKey,
  telHref,
  tripStage,
  type Attendance,
  type Rider,
} from '@/lib/driver/trip-flow';
import { CONTACTS } from '@/lib/brand';
import { paddedTime } from '@/lib/dashboard/student';
import { brightScreen, buzz, MODE_LABEL, NEXT_MODE, readScreenMode, type ScreenMode } from '@/lib/driver/daylight';
import { fetchOperationsSettings } from '@/lib/settings/operations';
import { useShareLocation } from '@/components/driver/use-share-location';

type Driver = { id: string; full_name: string; usual_vehicle_id: string | null };
type Trip = { student_id: string; coaster_id: string | null; attendance_status: Attendance; driver_arrived_at?: string | null; coasters: { coaster_number: string } | { coaster_number: string }[] | null };
type Stop = { student_id: string; full_name: string; pickup_point: string | null; morning_time: string | null; evening_time: string | null; phone?: string | null };
type TripEvent = { leg: TripLeg; kind: string; created_at?: string };
type SheetName = 'problem' | 'fuel' | 'leave' | 'tomorrow' | null;

const SUN_KEY = 'ee-driver-sun';
const one = <T,>(value: T | T[] | null): T | null => (Array.isArray(value) ? value[0] ?? null : value);
const missing = (message?: string) => /does not exist|schema cache|could not find/i.test(message ?? '');

function storageGet(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function storageSet(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Private mode: the value lives in memory for this visit.
  }
}
const readQueue = () => parseQueue(storageGet(QUEUE_KEY));
const writeQueue = (queue: QueuedMark[]) => storageSet(QUEUE_KEY, queue.length ? JSON.stringify(queue) : null);
const readArrivals = () => parseArrivals(storageGet(ARRIVAL_QUEUE_KEY));
const writeArrivals = (queue: QueuedArrival[]) => storageSet(ARRIVAL_QUEUE_KEY, queue.length ? JSON.stringify(queue) : null);

export default function DriverDashboard() {
  const router = useRouter();
  const [supabase] = useState(() => createClient());
  const [today] = useState(() => getPakistanDate());
  const [driver, setDriver] = useState<Driver | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [leg, setLeg] = useState<TripLeg>(() => legForTime(getPakistanTime()));
  const [mode, setMode] = useState<ScreenMode>('auto');
  const [clockTick, setClockTick] = useState(() => Date.now());
  // Automatic screen: look at the sun every minute.
  useEffect(() => {
    if (mode !== 'auto') return;
    const timer = window.setInterval(() => setClockTick(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, [mode]);

  const [trips, setTrips] = useState<Trip[]>([]);
  const [stops, setStops] = useState<Record<string, Stop>>({});
  const [order, setOrder] = useState<string[]>([]);
  const [events, setEvents] = useState<TripEvent[]>([]);
  const [messaging, setMessaging] = useState(true);
  /** False until the database has pickup times (admin app v2 update). */
  const [arrivals, setArrivals] = useState(true);
  const [waitMinutes, setWaitMinutes] = useState(3);
  const [check, setCheck] = useState<VehicleCheck | null>(null);
  const [checkReady, setCheckReady] = useState(true);
  const [queued, setQueued] = useState(0);

  const [online, setOnline] = useState(true);
  useEffect(() => {
    const read = () => setOnline(navigator.onLine);
    const timer = window.setTimeout(read, 0);
    window.addEventListener('online', read);
    window.addEventListener('offline', read);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('online', read);
      window.removeEventListener('offline', read);
    };
  }, []);

  const [dropped, setDropped] = useState<Set<string>>(new Set());
  const [flags, setFlags] = useState<Record<string, boolean>>({});
  const [chosen, setChosen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [here, setHere] = useState<Record<string, HereStatus>>({});
  const [sheet, setSheet] = useState<SheetName>(null);
  const [toast, setToast] = useState<DriverToast | null>(null);
  const toastId = useRef(0);

  const say = useCallback((tone: DriverToast['tone'], text: string, undo?: () => void) => {
    toastId.current += 1;
    setToast({ id: toastId.current, tone, text: tone === 'error' ? plainError(text) : text, undo });
  }, []);
  const closeToast = useCallback(() => setToast(null), []);
  const closeSheet = useCallback(() => setSheet(null), []);

  /* ---------- loading ---------- */

  const loadEvents = useCallback(async (driverId: string) => {
    const { data, error: eventsError } = await supabase
      .from('trip_events')
      .select('leg, kind, created_at')
      .eq('driver_id', driverId)
      .eq('trip_date', today);
    if (eventsError) {
      if (missing(eventsError.message)) setMessaging(false);
      return;
    }
    setEvents((data ?? []) as TripEvent[]);
  }, [supabase, today]);

  const loadTrips = useCallback(async (driverId: string) => {
    setError('');
    const query = (columns: string) =>
      supabase.from('daily_assignments').select(columns).eq('driver_id', driverId).eq('assignment_date', today);
    // Asked for at the same time as the trips, so the list doesn't wait twice
    // (a Supabase query only starts once something calls .then on it).
    const stopsCall = supabase.rpc('driver_trip_stops', { p_date: today }).then((result) => result);
    let { data, error: tripsError } = await query('student_id, coaster_id, attendance_status, driver_arrived_at, coasters(coaster_number)');
    if (tripsError && missing(tripsError.message)) {
      setArrivals(false);
      ({ data, error: tripsError } = await query('student_id, coaster_id, attendance_status, coasters(coaster_number)'));
    }
    if (tripsError) {
      setError(isOfflineError(tripsError.message) ? 'No signal. Pull down to try again when you have signal.' : 'Could not load your trip. Call the office.');
      return;
    }
    const pending = readQueue().filter((mark) => mark.date === today);
    const waiting = readArrivals().filter((item) => item.date === today);
    const rows = ((data ?? []) as unknown as Trip[]).map((trip) => {
      const mark = pending.find((item) => item.student_id === trip.student_id);
      const arrived = waiting.find((item) => item.student_id === trip.student_id);
      return {
        ...trip,
        ...(mark ? { attendance_status: mark.status } : {}),
        ...(arrived && !trip.driver_arrived_at ? { driver_arrived_at: arrived.at } : {}),
      };
    });
    setTrips(rows);
    if (!rows.length) return;

    // Stops, times and phones (newest database), then names only, then profiles.
    const stopsRes = await stopsCall;
    let list: Stop[] = [];
    let ordered = false;
    if (!stopsRes.error) {
      list = (stopsRes.data ?? []) as Stop[];
      ordered = true;
    } else {
      const rosterRes = await supabase.rpc('driver_trip_roster', { p_date: today });
      if (!rosterRes.error) {
        list = ((rosterRes.data ?? []) as Stop[]).map((row) => ({ ...row, pickup_point: null, morning_time: null, evening_time: null }));
      } else {
        const { data: profiles } = await supabase.from('profiles').select('id, full_name').in('id', rows.map((row) => row.student_id));
        list = (profiles ?? []).map((p) => ({ student_id: p.id, full_name: p.full_name, pickup_point: null, morning_time: null, evening_time: null }));
      }
    }
    if (!ordered) list.sort((a, b) => a.full_name.localeCompare(b.full_name));
    setStops(Object.fromEntries(list.map((row) => [row.student_id, row])));
    setOrder(list.map((row) => row.student_id));
  }, [supabase, today]);

  const sendMark = useCallback(async (driverId: string, mark: QueuedMark) => {
    const { error: updateError } = await supabase
      .from('daily_assignments')
      // The tap's own time, so a tick sent later still counts when it happened.
      .update(arrivals ? { attendance_status: mark.status, picked_up_at: mark.status === 'present' ? new Date(mark.at).toISOString() : null } : { attendance_status: mark.status })
      .eq('student_id', mark.student_id)
      .eq('driver_id', driverId)
      .eq('assignment_date', mark.date);
    if (updateError && isOfflineError(updateError.message)) return false;
    if (updateError) setError('A tick did not save. Please call the office.');
    return true;
  }, [arrivals, supabase]);

  /** Saves an "I'm here" time; false when there was no signal. */
  const sendArrival = useCallback(async (driverId: string, arrival: QueuedArrival) => {
    const { error: arrivalError } = await supabase
      .from('daily_assignments')
      .update({ driver_arrived_at: arrival.at })
      .eq('student_id', arrival.student_id)
      .eq('driver_id', driverId)
      .eq('assignment_date', arrival.date)
      .is('driver_arrived_at', null);
    return !(arrivalError && isOfflineError(arrivalError.message));
  }, [supabase]);

  const flush = useCallback(async (driverId: string) => {
    const arrivalsLeft: QueuedArrival[] = [];
    for (const arrival of readArrivals()) {
      if (!(await sendArrival(driverId, arrival).catch(() => false))) arrivalsLeft.push(arrival);
    }
    writeArrivals(arrivalsLeft);
    const pending = readQueue();
    if (!pending.length) return;
    const left = await flushQueue(pending, (mark) => sendMark(driverId, mark));
    writeQueue(left);
    setQueued(left.length);
  }, [sendArrival, sendMark]);

  useEffect(() => {
    let cancelled = false;
    const init = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        router.replace('/driver/login');
        return;
      }
      const id = session.user.id;
      // The account check and the day's data go out together: on a slow
      // connection that is one wait instead of two. Rows only load for the
      // signed-in driver anyway, and a non-driver is sent away below.
      const [{ data: row }] = await Promise.all([
        supabase.from('drivers').select('id, full_name, usual_vehicle_id').eq('id', id).eq('active', true).maybeSingle(),
        fetchOperationsSettings(supabase).then((settings) => {
          if (settings) setWaitMinutes(settings.wait_minutes);
        }),
        loadTrips(id),
        loadEvents(id),
        supabase
          .from('vehicle_checks')
          .select('fuel_ok, tyres_ok, lights_ok, brakes_ok, mirrors_horn_ok, notes')
          .eq('driver_id', id)
          .eq('check_date', today)
          .maybeSingle()
          .then(({ data, error: checkError }) => {
            if (checkError) setCheckReady(!missing(checkError.message));
            else setCheck((data as VehicleCheck | null) ?? null);
          }),
      ]);
      if (!row) {
        await supabase.auth.signOut();
        router.replace('/driver/login');
        return;
      }
      if (cancelled) return;
      setMode(readScreenMode(storageGet(SUN_KEY)));
      setDriver(row as Driver);
      setQueued(readQueue().length);
      setDropped(new Set(parseIdList(storageGet(dropKey(id, today)))));
      const localFlags: Record<string, boolean> = {};
      for (const value of ['morning', 'evening'] as const) {
        localFlags[`start:${value}`] = storageGet(startKey(id, today, value)) === '1';
        localFlags[`finish:${value}`] = storageGet(finishKey(id, today, value)) === '1';
      }
      setFlags(localFlags);
      if (!cancelled) setLoading(false);
    };
    void init();
    return () => {
      cancelled = true;
    };
  }, [loadEvents, loadTrips, router, supabase, today]);

  useEffect(() => {
    if (!driver) return;
    const onOnline = () => void flush(driver.id).then(() => loadTrips(driver.id));
    window.addEventListener('online', onOnline);
    const timer = window.setTimeout(() => void flush(driver.id), 0);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('online', onOnline);
    };
  }, [driver, flush, loadTrips]);

  /* ---------- derived ---------- */

  const riders: Rider[] = useMemo(() => {
    const rank = (id: string) => {
      const index = order.indexOf(id);
      return index < 0 ? 999 : index;
    };
    return [...trips].sort((a, b) => rank(a.student_id) - rank(b.student_id)).map((trip) => ({ id: trip.student_id, attendance: trip.attendance_status }));
  }, [trips, order]);

  const started = flags[`start:${leg}`] || events.some((event) => event.leg === leg && event.kind === 'on_the_way');
  const finished = flags[`finish:${leg}`] || events.some((event) => event.leg === leg && event.kind === 'arrived');
  const stage = tripStage({ leg, riders, dropped, started, finished });
  const legRiders = leg === 'evening' ? riders.filter((rider) => rider.attendance !== 'absent') : riders;
  const waiting = remaining(leg, riders, dropped);
  const current = currentRider(leg, riders, dropped, chosen);
  const vehicleNumber = trips.length ? one(trips[0].coasters)?.coaster_number ?? null : null;
  const coasterId = trips[0]?.coaster_id ?? driver?.usual_vehicle_id ?? null;
  const sharing = useShareLocation({ supabase, driverId: driver?.id ?? null, leg, active: stage === 'run' || stage === 'arrive' });

  const timeOf = (id: string, which: TripLeg = leg) => {
    const stop = stops[id];
    const time = which === 'evening' ? stop?.evening_time : stop?.morning_time;
    return time ? paddedTime(time) : null;
  };
  const runStop = (id: string): RunStop => ({
    id,
    name: stops[id]?.full_name ?? 'Student',
    place: leg === 'morning' ? stops[id]?.pickup_point ?? null : stops[id]?.pickup_point ? `Drop at ${stops[id]?.pickup_point}` : null,
    time: timeOf(id),
    tel: telHref(stops[id]?.phone),
  });

  /* ---------- actions ---------- */

  const setFlag = (name: 'start' | 'finish', value: boolean) => {
    if (!driver) return;
    storageSet((name === 'start' ? startKey : finishKey)(driver.id, today, leg), value ? '1' : null);
    setFlags((current) => ({ ...current, [`${name}:${leg}`]: value }));
  };

  const saveDropped = (next: Set<string>) => {
    setDropped(next);
    if (driver) storageSet(dropKey(driver.id, today), JSON.stringify([...next]));
  };

  const mark = async (studentId: string, status: Attendance) => {
    if (!driver) return;
    setTrips((rows) => rows.map((trip) => (trip.student_id === studentId ? { ...trip, attendance_status: status } : trip)));
    if (status === null) {
      // Undo: forget any unsent tap, then clear it on the server.
      const left = readQueue().filter((item) => !(item.student_id === studentId && item.date === today));
      writeQueue(left);
      setQueued(left.length);
      const { error: undoError } = await supabase
        .from('daily_assignments')
        .update({ attendance_status: null })
        .eq('student_id', studentId)
        .eq('driver_id', driver.id)
        .eq('assignment_date', today);
      if (undoError) say('error', 'Undo did not save. Check signal.');
      return;
    }
    const item = stampMark({ student_id: studentId, date: today, status });
    if (!(await sendMark(driver.id, item))) {
      const next = enqueue(readQueue(), item);
      writeQueue(next);
      setQueued(next.length);
    }
  };

  /** Tell the next student in line that the van is coming to them now. */
  const pingNext = (afterId: string, ridersAfter: Rider[], droppedAfter: Set<string>) => {
    if (!messaging) return;
    const next = nextRider(leg, ridersAfter, droppedAfter, afterId);
    if (next) void driverApi('/api/driver/notify-student', { studentId: next.id, leg, kind: 'next' });
  };

  const done = async () => {
    if (!current) return;
    const id = current.id;
    const name = firstName(stops[id]?.full_name);
    setChosen(null);
    if (leg === 'morning') {
      const after = riders.map((rider) => (rider.id === id ? { ...rider, attendance: 'present' as const } : rider));
      setBusy(true);
      await mark(id, 'present');
      setBusy(false);
      pingNext(id, after, dropped);
      say('ok', `${name} picked up`, () => void mark(id, null));
    } else {
      const next = new Set(dropped).add(id);
      saveDropped(next);
      pingNext(id, riders, next);
      say('ok', `${name} dropped off`, () => {
        const undo = new Set(next);
        undo.delete(id);
        saveDropped(undo);
      });
    }
  };

  const absent = async () => {
    if (!current) return;
    const id = current.id;
    const after = riders.map((rider) => (rider.id === id ? { ...rider, attendance: 'absent' as const } : rider));
    setChosen(null);
    setBusy(true);
    await mark(id, 'absent');
    setBusy(false);
    pingNext(id, after, dropped);
    say('warn', `${firstName(stops[id]?.full_name)} not coming today`, () => void mark(id, null));
  };

  const start = async () => {
    setBusy(true);
    const result = messaging ? await driverApi('/api/driver/trip-status', { leg, kind: 'on_the_way' }) : null;
    setBusy(false);
    setFlag('start', true);
    if (driver) void loadEvents(driver.id);
    if (!result) say('ok', 'Trip started');
    else if (result.ok) {
      const told = [
        result.notified ? `${result.notified} on WhatsApp` : '',
        result.pushed ? `${result.pushed} phone alert${result.pushed === 1 ? '' : 's'}` : '',
      ].filter(Boolean);
      say('ok', told.length ? `Trip started. Told: ${told.join(', ')}` : 'Trip started');
    }
    else say('warn', 'Trip started. Students were not told yet.');
  };

  const finish = async () => {
    setBusy(true);
    const result = messaging ? await driverApi('/api/driver/trip-status', { leg, kind: 'arrived' }) : null;
    setBusy(false);
    setFlag('finish', true);
    if (driver) void loadEvents(driver.id);
    if (result && !result.ok) say('warn', 'Trip finished on this phone. The office was not told yet.');
  };

  /** "I'm here": starts the wait timer, saves the time, and tells the student. */
  const sayHere = async () => {
    if (!current || !driver) return;
    const id = current.id;
    const at = new Date().toISOString();
    setTrips((rows) => rows.map((trip) => (trip.student_id === id && !trip.driver_arrived_at ? { ...trip, driver_arrived_at: at } : trip)));
    if (arrivals) {
      const arrival = { student_id: id, date: today, at };
      // No signal: keep it on the phone and send it when the connection returns.
      void sendArrival(driver.id, arrival).then((saved) => {
        if (!saved) writeArrivals(addArrival(readArrivals(), arrival));
      });
    }
    if (!messaging) {
      setHere((value) => ({ ...value, [id]: 'none' }));
      return;
    }
    setHere((value) => ({ ...value, [id]: 'sending' }));
    const result = await driverApi('/api/driver/notify-student', { studentId: id, leg, kind: 'here' });
    const told = Boolean(result.sent || result.pushed);
    // Say how they were told; if they weren't, the reason goes in the notice below.
    setHere((value) => ({ ...value, [id]: result.sent ? 'whatsapp' : result.pushed ? 'push' : 'none' }));
    if (!result.ok || !told) say('warn', result.error ?? result.reason ?? 'Message not sent. Try Call.');
  };

  const reportProblem = async (problemType: ProblemType) => {
    // Once the trip is over the students are at campus: only the office needs to know.
    const notifyRiders = stage !== 'done';
    const result = await driverApi('/api/driver/trip-status', { leg, kind: 'problem', problemType, notifyRiders });
    // Accidents and breakdowns also go in the office's safety log.
    if (problemType === 'accident' || problemType === 'breakdown') {
      const { error: logError } = await supabase.from('incidents').insert({ kind: problemType, note: `Reported from the driver app (${leg} trip).` });
      if (logError && result.ok) {
        setSheet(null);
        say('warn', notifyRiders ? 'Students told. Please call the office too.' : 'Reported. Please call the office too.');
        return;
      }
    }
    setSheet(null);
    if (result.ok) say('ok', notifyRiders ? 'Office and students told' : 'Office told');
    else say('error', `${result.error ?? 'Not sent.'} Please call the office.`);
  };

  const saveCheck = async (value: VehicleCheck) => {
    if (!driver) return false;
    const { error: saveError } = await supabase
      .from('vehicle_checks')
      .upsert({ driver_id: driver.id, coaster_id: coasterId, check_date: today, ...value }, { onConflict: 'driver_id,check_date' });
    if (saveError) {
      say('error', missing(saveError.message) ? 'Van check needs the latest database update.' : 'Could not save. Check signal and try again.');
      return false;
    }
    setCheck(value);
    const bad = [value.fuel_ok, value.tyres_ok, value.lights_ok, value.brakes_ok, value.mirrors_horn_ok].some((ok) => !ok);
    say(bad ? 'warn' : 'ok', bad ? 'Office can see the problem' : 'Van checked');
    return true;
  };

  const toggleSun = () => {
    const next = NEXT_MODE[mode];
    storageSet(SUN_KEY, next === 'auto' ? null : next);
    setMode(next);
    buzz(20);
  };

  if (loading) return <BrandLoader label="Loading your trip" />;
  if (!driver) return null;

  const sun = brightScreen(mode, new Date(clockTick));
  const office = CONTACTS[0];
  const firstStop = legRiders[0] ? timeOf(legRiders[0].id) : null;
  const picked = leg === 'morning' ? riders.filter((rider) => rider.attendance === 'present').length : legRiders.filter((rider) => dropped.has(rider.id)).length;
  const absentCount = riders.filter((rider) => rider.attendance === 'absent').length;
  const eveningRiders = riders.filter((rider) => rider.attendance !== 'absent');
  const eveningTime = eveningRiders[0] ? timeOf(eveningRiders[0].id, 'evening') : null;
  const finishedEvent = [...events].reverse().find((event) => event.leg === leg && event.kind === 'arrived');
  const finishedAt = finishedEvent?.created_at ? paddedTime(getPakistanTime(new Date(finishedEvent.created_at))) : null;
  // Campus, then the first and last place riders get off.
  const dropPlaces = [...new Set(eveningRiders.map((rider) => stops[rider.id]?.pickup_point?.split(',')[0]).filter((place): place is string => Boolean(place)))];
  const returnStops = dropPlaces.length ? ['Campus', dropPlaces[0], ...(dropPlaces.length > 1 ? [dropPlaces[dropPlaces.length - 1]] : [])] : [];
  const stageTitle = {
    none: 'Driver',
    start: 'Driver',
    run: 'Stage 2: Active run',
    arrive: leg === 'morning' ? 'Stage 3: Campus arrival' : 'Stage 3: Finish',
    done: leg === 'morning' ? 'Stage 3: Campus arrival' : 'Stage 3: Finish',
  }[stage];
  const handled = legRiders.length - waiting.length;
  const eveningDone = flags['finish:evening'] || events.some((event) => event.leg === 'evening' && event.kind === 'arrived');

  return (
    <div className="drv flex min-h-screen flex-col bg-[var(--d-bg)] text-[var(--d-ink)]" data-sun={sun || undefined}>
      <Toast toast={toast} onClose={closeToast} />
      <header className="border-b-2 border-[var(--d-line)]/60 bg-[var(--d-bar)]">
        <div className="mx-auto w-full max-w-lg px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
          <div className="flex items-center gap-2">
            <span className="drv-emblem">
              <Emblem width={46} />
            </span>
            <div className="min-w-0 flex-1 pl-0.5">
              <p className="truncate text-[17px] font-extrabold uppercase leading-tight tracking-[0.01em] text-[var(--d-brand)]">Eagle Elites</p>
              <p className="truncate text-[14px] leading-tight text-[var(--d-muted)]">{stageTitle}</p>
            </div>
            <button
              type="button"
              onClick={toggleSun}
              aria-label={MODE_LABEL[mode]}
              title={MODE_LABEL[mode]}
              className={`d-press flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border-2 px-3 text-[14px] font-bold ${mode === 'day' ? 'border-[var(--d-gold)] bg-[var(--d-gold)] text-[#06080c]' : 'border-[var(--d-line)]'}`}
            >
              <Icon name={sun ? 'sun' : 'moon'} size={18} className={mode === 'day' ? '' : 'text-[var(--d-gold-text)]'} />
              <span aria-hidden="true">{mode === 'auto' ? 'Sun / Auto' : mode === 'day' ? 'Sun mode on' : 'Dark'}</span>
            </button>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {vehicleNumber && (
              <StatusPill tone="gold" icon="van">
                <span className="sr-only">Van </span>
                <span className="ee-mono">{vehicleNumber}</span>
              </StatusPill>
            )}
            {sharing === 'on' && <StatusPill tone="good">Sharing location</StatusPill>}
            {queued > 0 ? (
              <StatusPill tone="warn" icon="clock">
                {queued} tap{queued === 1 ? '' : 's'} to send
              </StatusPill>
            ) : !online ? (
              <StatusPill tone="warn" icon="alert">
                No signal
              </StatusPill>
            ) : (
              sharing !== 'on' && (
                <StatusPill tone="good" icon="gps">
                  Offline-ready
                </StatusPill>
              )
            )}
            <a href={`tel:+${office.e164}`} aria-label="Call the office" className="d-press ml-auto flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border-2 border-[var(--d-line)] px-3.5 text-[15px] font-bold">
              <Icon name="phone" size={17} /> Office
            </a>
          </div>
        </div>
      </header>
      <div className="mx-auto flex w-full max-w-lg flex-1 flex-col px-4 pb-5 pt-4">
        {error && (
          <p role="alert" className="mb-3 rounded-2xl bg-[rgba(248,113,113,0.12)] px-4 py-3 text-base font-semibold text-[var(--d-bad-text)]">
            {error}
          </p>
        )}
        {(sharing === 'denied' || sharing === 'unavailable') && (
          <p role="status" className="mb-3 flex items-center gap-2 rounded-2xl bg-[rgba(232,187,64,0.14)] px-4 py-2.5 text-base font-semibold text-[var(--d-gold-text)]">
            <Icon name="pin" size={20} className="shrink-0" />
            {sharing === 'denied' ? 'Location is off. Allow it in your phone settings so students can see the van.' : 'Finding your location…'}
          </p>
        )}
        {(queued > 0 || !online) && (
          <p role="status" className="mb-3 flex items-center gap-2 rounded-2xl bg-[rgba(232,187,64,0.14)] px-4 py-3 text-base font-semibold text-[var(--d-gold-text)]">
            <Icon name="clock" size={20} className="shrink-0" />
            {queued > 0 ? `${queued} tap${queued === 1 ? '' : 's'} waiting to send. They go when signal is back.` : 'No signal. Keep going: your taps are saved on this phone.'}
          </p>
        )}

        <main className="flex flex-1 flex-col">
          {stage === 'none' && (
            <NoTripScreen
              name={driver.full_name}
              actions={[
                { icon: 'users', label: "Tomorrow's students", onClick: () => setSheet('tomorrow') },
                { icon: 'fuel', label: 'Add fuel or repair', onClick: () => setSheet('fuel') },
                { icon: 'calendar', label: 'Ask for a day off', onClick: () => setSheet('leave') },
              ]}
            />
          )}

          {stage === 'start' && (
            <StartScreen
              name={driver.full_name}
              time={getPakistanTime()}
              leg={leg}
              onLegChange={(value) => {
                setLeg(value);
                setChosen(null);
              }}
              riderCount={legRiders.length}
              firstPickup={firstStop}
              check={check}
              checkAvailable={checkReady}
              onSaveCheck={saveCheck}
              onStart={() => void start()}
              starting={busy}
              onFuel={() => setSheet('fuel')}
              onLeave={() => setSheet('leave')}
              onTomorrow={() => setSheet('tomorrow')}
              stops={legRiders.map((rider) => runStop(rider.id))}
              morningDone={flags['finish:morning'] || events.some((event) => event.leg === 'morning' && event.kind === 'arrived')}
            />
          )}

          {stage === 'run' && current && (
            <RunScreen
              leg={leg}
              total={legRiders.length}
              handled={handled}
              current={runStop(current.id)}
              upcoming={waiting
                .filter((rider) => rider.id !== current.id)
                .slice(0, 4)
                .map((rider, index) => ({ ...runStop(rider.id), n: handled + index + 2 }))}
              onChoose={setChosen}
              onDone={() => void done()}
              onAbsent={() => void absent()}
              onHere={() => void sayHere()}
              hereStatus={here[current.id] ?? null}
              arrivedAt={trips.find((trip) => trip.student_id === current.id)?.driver_arrived_at ?? null}
              waitMinutes={waitMinutes}
              canMessage={messaging}
              busy={busy}
              onProblem={() => setSheet('problem')}
            />
          )}

          {stage === 'arrive' && (
            <ArriveScreen leg={leg} onBoard={picked} onFinish={() => void finish()} busy={busy} onProblem={() => setSheet('problem')} />
          )}

          {stage === 'done' && (
            <DoneScreen
              leg={leg}
              picked={picked}
              absent={absentCount}
              finishedAt={finishedAt}
              unsent={queued}
              nextTrip={
                leg === 'morning' && !eveningDone && eveningRiders.length
                  ? { riders: eveningRiders.length, starts: eveningTime, stops: returnStops, onStart: () => setLeg('evening') }
                  : null
              }
              onProblem={() => setSheet('problem')}
            />
          )}
        </main>
      </div>

      <footer className="border-t-2 border-[var(--d-line)]/60 bg-[var(--d-bar)] px-4 pb-[max(0.6rem,env(safe-area-inset-bottom))] pt-2.5 text-center text-[14px] font-medium uppercase tracking-[0.04em] text-[var(--d-muted)]">
        {stage === 'run' ? (
          <>
            Active trip · Stop {handled + 1} of {legRiders.length}
          </>
        ) : (
          // Not offered mid-trip, where a stray tap would cost the driver time.
          <button
            type="button"
            onClick={async () => {
              await supabase.auth.signOut();
              router.replace('/driver/login');
            }}
            className="d-press inline-flex min-h-10 items-center gap-2 px-4 normal-case tracking-normal"
          >
            <Icon name="logout" size={18} /> Log out
          </button>
        )}
      </footer>

      {sheet === 'problem' && <ProblemSheet onSend={reportProblem} onClose={closeSheet} officeOnly={stage === 'done'} />}
      {sheet === 'fuel' && (
        <FuelSheet
          supabase={supabase}
          driverId={driver.id}
          coasterId={coasterId}
          onClose={closeSheet}
          onSaved={(text) => {
            setSheet(null);
            say('ok', text);
          }}
        />
      )}
      {sheet === 'leave' && (
        <LeaveSheet
          supabase={supabase}
          driverId={driver.id}
          onClose={closeSheet}
          onSaved={(text) => {
            setSheet(null);
            say('ok', text);
          }}
        />
      )}
      {sheet === 'tomorrow' && <TomorrowSheet supabase={supabase} onClose={closeSheet} />}
    </div>
  );
}
