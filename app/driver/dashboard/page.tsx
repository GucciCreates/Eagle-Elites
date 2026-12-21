'use client';

import { clearOfflineShell, registerOfflineShell } from '@/lib/offline-shell';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import BrandLoader from '@/components/ui/brand-loader';
import Icon from '@/components/ui/icons';
import ConnectionBanner, { useOnline } from '@/components/ui/connection-banner';
import Drawer from '@/components/driver/drawer';
import { AskSheet, faultsOf, GlassButton, Toast, type DriverToast } from '@/components/driver/kit';
import RouteMap from '@/components/driver/route-map';
import ShiftSheet, { type ToldState } from '@/components/driver/shift-sheet';
import { CountSheet, DefectSheet, FindVanSheet, FuelSheet, InboxSheet, LeaveSheet, ProblemSheet, TomorrowSheet, type DriverInboxItem } from '@/components/driver/sheets';
import { storageGet, storageSet, useDriverDay, type Tap } from '@/components/driver/use-driver-day';
import { useKeepAwake } from '@/components/driver/use-keep-awake';
import { useShareLocation } from '@/components/driver/use-share-location';
import { useVanPosition, type VanFix } from '@/components/driver/use-van-position';
import { createClient } from '@/lib/supabase/client';
import { driverApi, isOfflineError } from '@/lib/driver/api';
import { brightScreen, buzz, readScreenMode, type ScreenMode } from '@/lib/driver/daylight';
import {
  activeShift, afterPlace, allOk, arrivedAt, campusShort, countDue, currentStep, endShift, firstName, isPresent, notReached, presentCount, ridersAt, riding, ridingCount, saveRiders,
  shiftForNow, shiftTitle, startsItself, stopShort, tooEarly, vanHeld, type Place, type Save, type Shift, type ShiftRider, type VanCheck,
} from '@/lib/driver/trip-flow';
import type { DriverOp } from '@/lib/ops/offline-queue';
import { exactSpot, NEAR } from '@/lib/map/driver-route';
import { distanceKm } from '@/lib/live-van';
import { paddedTime } from '@/lib/dashboard/student';
import { getPakistanTime } from '@/lib/date/pakistan';
import { plainError } from '@/lib/offline';
import { CONTACTS } from '@/lib/brand';
import type { ProblemType } from '@/lib/ops/trip-messages';

type Driver = { id: string; full_name: string; usual_vehicle_id: string | null };
type SheetName = 'problem' | 'fuel' | 'leave' | 'tomorrow' | 'defect' | 'inbox' | null;
type Question = { title: string; text: string; yes: string; run: () => void };

const SUN_KEY = 'ee-driver-sun';
/** Who drives with this phone, to open without signal. Removed at log out. */
const ME_KEY = 'ee-driver-me';
const savedDriver = (): Driver | null => {
  try {
    const value = JSON.parse(storageGet(ME_KEY) ?? 'null') as Driver | null;
    return value && typeof value.id === 'string' && typeof value.full_name === 'string' ? value : null;
  } catch {
    return null;
  }
};
const OFFICE = { name: CONTACTS[0].name, tel: `tel:+${CONTACTS[0].e164}` };
const GOOD: VanCheck = { fuel_ok: true, tyres_ok: true, lights_ok: true, brakes_ok: true, mirrors_horn_ok: true };

export default function DriverDashboard() {
  const router = useRouter();
  const [supabase] = useState(() => createClient());
  const [driver, setDriver] = useState<Driver | null>(null);
  const [signInError, setSignInError] = useState(false);
  /** A shift the driver picked to look at; null = the one for this time of day. */
  const [picked, setPicked] = useState<string | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  const [full, setFull] = useState(false);
  const [menu, setMenu] = useState(false);
  const [ask, setAsk] = useState<Question | null>(null);
  /** Live turned off by hand, for this shift only. */
  const [quiet, setQuiet] = useState<string | null>(null);
  const [findMe, setFindMe] = useState(false);
  const [told, setTold] = useState<Record<string, ToldState>>({});
  const [sheet, setSheet] = useState<SheetName>(null);
  const [inbox, setInbox] = useState<DriverInboxItem[]>([]);
  const unreadInbox = inbox.filter((item) => !item.read_at).length;
  /** The shift a name is being looked up for. */
  const [finding, setFinding] = useState<string | null>(null);
  /** Counting heads before the van leaves its last pickup. */
  const [counting, setCounting] = useState<{ shift: Shift; expected: number; run: () => void } | null>(null);
  const [toast, setToast] = useState<DriverToast | null>(null);
  const toastId = useRef(0);

  const say = useCallback((tone: DriverToast['tone'], text: string, undo?: () => void) => {
    toastId.current += 1;
    setToast({ id: toastId.current, tone, text: tone === 'error' ? plainError(text) : text, undo });
  }, []);
  const closeToast = useCallback(() => setToast(null), []);
  const closeSheet = useCallback(() => setSheet(null), []);
  const closeFind = useCallback(() => setFinding(null), []);
  const closeCount = useCallback(() => setCounting(null), []);
  const closeAsk = useCallback(() => setAsk(null), []);
  const closeMenu = useCallback(() => setMenu(false), []);

  /* ---------- screen brightness and signal ---------- */

  const [mode, setMode] = useState<ScreenMode>('auto');
  const [clockTick, setClockTick] = useState(() => Date.now());
  // Lets the app open with no signal next time (public/sw.js).
  useEffect(() => registerOfflineShell(), []);
  useEffect(() => {
    const timer = window.setInterval(() => setClockTick(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  const pickMode = (next: ScreenMode) => {
    storageSet(SUN_KEY, next === 'auto' ? null : next);
    setMode(next);
    buzz(20);
  };
  const clock = getPakistanTime(new Date(clockTick));

  const online = useOnline();

  /* ---------- who is signed in ---------- */

  useEffect(() => {
    let off = false;
    const init = async () => {
      setMode(readScreenMode(storageGet(SUN_KEY)));
      const saved = savedDriver();
      const { data: { session }, error: sessionError } = await supabase.auth.getSession();
      if (off) return;
      if (!session) {
        // The login ran out and there is no signal to renew it: that is not a log out.
        if (sessionError && isOfflineError(sessionError.message) && saved) setDriver(saved);
        else router.replace('/driver/login');
        return;
      }
      const id = session.user.id;
      // Open at once with what this phone knows; the server is asked right after.
      const known = saved?.id === id ? saved : null;
      if (known) setDriver(known);
      const { data: row, error } = await supabase.from('drivers').select('id, full_name, usual_vehicle_id').eq('id', id).eq('active', true).maybeSingle();
      if (off) return;
      if (row) {
        storageSet(ME_KEY, JSON.stringify(row));
        setDriver((old) => (old && JSON.stringify(old) === JSON.stringify(row) ? old : (row as Driver)));
        return;
      }
      if (error) {
        if (!known) setSignInError(true);
        return;
      }
      storageSet(ME_KEY, null);
      clearOfflineShell();
      await supabase.auth.signOut();
      router.replace('/driver/login');
    };
    void init();
    return () => {
      off = true;
    };
  }, [router, supabase]);

  /* ---------- the day ---------- */

  const onRefused = useCallback((op: DriverOp, reason: string | null) => {
    if (op.kind === 'check') say('error', 'The van check did not save. Call the office.');
    else if (op.kind === 'event') say('error', reason ?? 'The trip update did not save. Call the office.');
    else say('error', 'A tick did not save. The office may have changed your list.');
  }, [say]);
  const onSent = useCallback((op: DriverOp, result: { notified?: number; pushed?: number } | null) => {
    if (op.kind !== 'event' || op.event !== 'on_the_way' || !result) return;
    const count = Math.max(result.notified ?? 0, result.pushed ?? 0);
    if (count) say('ok', `You’re live. ${count} rider${count === 1 ? '' : 's'} told`);
  }, [say]);
  const { today, shifts, check, loaded, error, waiting, tap, refresh, forget } = useDriverDay({ supabase, driverId: driver?.id ?? null, onRefused, onSent });

  const driverId = driver?.id ?? null;
  const refreshInbox = useCallback(() => {
    if (!driverId) return;
    void supabase
      .from('inbox_messages')
      .select('id, kind, title, body, read_at, created_at')
      .eq('user_id', driverId)
      .lte('send_at', new Date().toISOString())
      .order('created_at', { ascending: false })
      .limit(30)
      .then(({ data, error: inboxErr }) => {
        if (!inboxErr && data) setInbox(data as DriverInboxItem[]);
      });
  }, [driverId, supabase]);

  useEffect(() => {
    if (!driverId) return;
    const onVisible = () => {
      if (document.visibilityState === 'visible') refreshInbox();
    };
    const timer = window.setTimeout(refreshInbox, 0);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', refreshInbox);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', refreshInbox);
    };
  }, [driverId, refreshInbox]);

  const markInboxRead = useCallback((ids: string[]) => {
    if (!ids.length) return;
    const idSet = new Set(ids);
    const readIso = new Date().toISOString();
    setInbox((list) => list.map((item) => (idSet.has(item.id) && !item.read_at ? { ...item, read_at: readIso } : item)));
  }, []);

  const running = activeShift(shifts);
  const now = shiftForNow(shifts, clock);
  const shift = shifts.find((item) => item.id === picked) ?? now;
  const held = vanHeld(check);
  // The office can lift a hold only once the database has the column for it.
  const holds = shifts.some((item) => item.source === 'run') || check?.cleared_at !== undefined;
  const coasterId = shift?.coasterId ?? driver?.usual_vehicle_id ?? null;
  const live = Boolean(running && running.id !== quiet);

  /** Everything a driver taps about a shift goes through here. */
  const onShift = (item: Shift) => ({ shiftId: item.id, source: item.source, leg: item.leg });
  /** The return's ticks have no place on the server on a day without runs. */
  const kept = (item: Shift) => (item.source === 'day' && item.leg === 'evening' ? { local: true } : {});

  const ping = async (item: Shift, riders: ShiftRider[], kind: 'here' | 'next') =>
    driverApi('/api/driver/notify-student', { studentIds: riders.map((rider) => rider.studentId), leg: item.leg, kind, ...(item.source === 'run' ? { tripId: item.id } : {}) });

  /** The first tap on a shift starts it: riders hear the van is on its way. */
  const begin = (item: Shift) => {
    if (item.startedAt) return;
    setPicked(item.id);
    setQuiet(null);
    tap({ kind: 'event', ...onShift(item), event: 'on_the_way' });
  };
  const save = (item: Shift, saves: Save[]) => saves.forEach((op) => tap({ ...op, ...onShift(item), ...kept(item) } as Tap));

  const finish = (item: Shift) => {
    begin(item);
    const { saves, campuses } = endShift(item);
    save(item, saves);
    campuses.forEach((campusKey) => tap({ kind: 'event', ...onShift(item), event: 'campus', campusKey }));
    tap({ kind: 'event', ...onShift(item), event: 'arrived' });
    buzz([40, 60, 40]);
    const present = presentCount(item);
    say('ok', `${item.startsAt ? `${paddedTime(item.startsAt)} shift` : 'Shift'} saved: ${present} present, ${ridingCount(item) - present} absent`);
  };

  /**
   * Runs a tap that puts a shift in motion. It asks first only when the tap
   * was probably a mistake: a shift hours away, or another one still open.
   */
  const guard = (item: Shift, run: () => void) => {
    if (item.startedAt) return run();
    if (held) return say('error', `Van on hold: ${faultsOf(check)}. Wait for the office to clear it.`);
    const other = running && running.id !== item.id ? running : null;
    const go = () => {
      if (other) finish(other);
      run();
    };
    const open = other ? other.riders.filter((rider) => rider.status === 'booked').length : 0;
    if (other && open) {
      setAsk({ title: `End the ${other.startsAt ? paddedTime(other.startsAt) : 'other'} shift first?`, text: `It is still open. ${open} rider${open === 1 ? ' is' : 's are'} not saved yet and will be saved as you left them.`, yes: 'End it and go on', run: go });
    } else if (tooEarly(item, clock)) {
      setAsk({ title: `Start the ${paddedTime(item.startsAt!)} shift now?`, text: 'It is more than an hour away. Riders will be told the van is on its way.', yes: 'Yes, start it', run: go });
    } else go();
  };

  const toggleLive = (item: Shift) => {
    buzz();
    if (!item.startedAt) {
      guard(item, () => {
        begin(item);
        say('ok', 'You’re live. Riders can follow the van');
      });
    } else {
      const off = item.id !== quiet;
      setQuiet(off ? item.id : null);
      say(off ? 'warn' : 'ok', off ? 'Live is off. Riders can’t see the van' : 'You’re live again');
    }
  };

  const arrive = (item: Shift, place: Place) =>
    guard(item, () => {
      buzz();
      begin(item);
      const riders = ridersAt(item, place).filter(riding);
      tap({ kind: 'arrive', ...onShift(item), riders: riders.map((rider) => rider.id), ...kept(item) });
      const key = `${item.id}:${place.key}`;
      setTold((old) => ({ ...old, [key]: 'sending' }));
      void ping(item, riders, 'here').then((result) => {
        const count = result.told ?? 0;
        setTold((old) => ({ ...old, [key]: count }));
        if (!count) say('warn', result.status === 0 ? 'No signal, so riders were not told. Call them if they don’t come.' : 'No message went out. Call riders who don’t come.');
      });
    });

  /** The van leaves a stop, gate or campus: who was there is saved, and the next stop hears it's next. */
  const leave = (item: Shift, place: Place, itself = false) =>
    guard(item, () => {
      begin(item);
      const open = ridersAt(item, place).filter((rider) => rider.status === 'booked');
      const boards = saveRiders(item, item.leg === 'morning' && place.kind === 'campus' ? [] : [place]);
      save(item, boards);
      if (place.kind === 'campus') tap({ kind: 'event', ...onShift(item), event: 'campus', campusKey: place.key });
      setChosen(null);
      if (!itself) buzz([40, 60, 40]);
      const after = afterPlace(item, place);
      const next = currentStep(after);
      if (next.phase === 'stop') {
        // Not kept for later: it would be wrong by then.
        const ahead = ridersAt(after, next.place).filter((rider) => rider.status === 'booked' && isPresent(rider));
        if (ahead.length) void ping(after, ahead, 'next');
      }
      const name = place.kind === 'campus' ? campusShort(place.name) : stopShort(place.name);
      if (!boards.length) return say('ok', `Arrived at ${name}`);
      const on = open.filter(isPresent).length;
      say('ok', `${name} saved: ${on} present${open.length > on ? `, ${open.length - on} absent` : ''}`, place.kind === 'campus' ? undefined : () => {
        // Back to this stop, exactly as it was.
        tap({ kind: 'status', ...onShift(item), riders: open.map((rider) => rider.id), status: 'booked', ...kept(item) } as Tap);
        const absent = open.filter((rider) => rider.absent).map((rider) => rider.id);
        if (absent.length) tap({ kind: 'absent', ...onShift(item), riders: absent, absent: true, local: true });
        setChosen(place.key);
      });
    });

  /** Asks for a head count first, if one is still due; then goes on. */
  const counted = (item: Shift, after: Shift, run: () => void) => {
    const expected = countDue(after);
    if (expected === null) run();
    else setCounting({ shift: item, expected, run });
  };

  /** "Next stop": leaving the morning's last pickup, the students are counted. */
  const depart = (item: Shift, place: Place) => {
    const after = afterPlace(item, place);
    const last = item.leg === 'morning' && place.kind === 'stop' && currentStep(after).phase !== 'stop';
    if (last) guard(item, () => counted(item, after, () => leave(item, place)));
    else leave(item, place);
  };

  const end = (item: Shift) =>
    guard(item, () => {
      const places = notReached(item, chosen);
      const left = places.reduce((sum, place) => sum + ridersAt(item, place).filter((rider) => rider.status === 'booked' && isPresent(rider)).length, 0);
      const run = () => {
        setAsk(null);
        finish(item);
        setPicked(null);
        setChosen(null);
        setFull(false);
      };
      if (left) setAsk({ title: 'End the shift now?', text: `${places.length === 1 ? `${stopShort(places[0].name)} is` : `${places.length} stops are`} still ahead. ${left} rider${left === 1 ? '' : 's'} there will be saved as Present.`, yes: 'End and save', run: () => (item.leg === 'evening' ? counted(item, item, run) : run()) });
      else if (item.leg === 'evening') counted(item, item, run);
      else run();
    });

  /** One tap flips a rider. At an open stop it stays on the phone until the van leaves; after that it corrects what was saved. */
  const toggle = (item: Shift, rider: ShiftRider) => {
    buzz(20);
    if (rider.status === 'booked') {
      tap({ kind: 'absent', ...onShift(item), riders: [rider.id], absent: !rider.absent, local: true });
      return;
    }
    const status = rider.status === 'boarded' ? 'missed' : 'boarded';
    tap({ kind: 'status', ...onShift(item), riders: [rider.id], status, ...(status === 'boarded' && rider.arrivedAt ? { boardedAt: rider.arrivedAt } : {}), ...kept(item) } as Tap);
    say(status === 'boarded' ? 'ok' : 'warn', `${firstName(rider.name)} changed to ${status === 'boarded' ? 'Present' : 'Absent'}`);
  };

  /* ---------- what the van's movement does by itself ---------- */

  const wasAt = useRef<string | null>(null);
  const onFix = (fix: VanFix) => {
    if (now && !running && !held && startsItself(now, getPakistanTime(), fix.speedKmh)) {
      begin(now);
      say('ok', 'The van is moving, so you’re live');
      return;
    }
    if (!running || !live || (fix.accuracy ?? 0) > 200) return;
    const step = currentStep(running, chosen);
    if (step.phase !== 'stop' && step.phase !== 'gate') return;
    const spot = exactSpot(step.place);
    if (!spot) return;
    const metres = distanceKm(fix.point, spot) * 1000;
    const near = NEAR[step.place.kind];
    const key = `${running.id}:${step.place.key}`;
    if (metres <= near.in || (metres < near.out && arrivedAt(running, step.place))) wasAt.current = key;
    else if (metres >= near.out && wasAt.current === key) {
      wasAt.current = null;
      const after = afterPlace(running, step.place);
      const last = running.leg === 'morning' && step.place.kind === 'stop' && currentStep(after).phase !== 'stop';
      if (last) counted(running, after, () => leave(running, step.place, true));
      else leave(running, step.place, true);
    }
  };
  const { fix, state: gps } = useVanPosition({ wanted: live || findMe, onFix });
  useKeepAwake({ active: live, onReturn: () => say('warn', 'Riders lost sight of the van while this app was closed. Keep it open on the way.') });
  const sharing = useShareLocation({ supabase, driverId: driver?.id ?? null, leg: running?.leg ?? 'morning', active: live, fix, gps });

  const saveCheck = (value: VanCheck) => {
    // A new brake or tyre fault holds the van at once, before the server answers.
    tap({ kind: 'check', check: holds ? { ...value, cleared_at: null } : value, coasterId });
    setSheet(null);
    buzz();
    if (allOk(value)) say('ok', 'Van check saved');
    else say('warn', online ? 'The office can see it now' : 'Saved. The office sees it when signal is back');
  };

  const undoCame = async (rider: ShiftRider) => {
    const { error: failed } = await supabase.rpc('remove_walk_on', { p_rider: rider.id });
    if (failed) say('error', isOfflineError(failed.message) ? 'No signal. Try again in a moment.' : 'Could not undo that. Call the office.');
    else say('ok', `${firstName(rider.name)} is off the list again`);
    void refresh();
  };

  const reportProblem = async (problemType: ProblemType) => {
    const about = running ?? shift;
    const notifyRiders = Boolean(running);
    const result = await driverApi('/api/driver/trip-status', { leg: about?.leg ?? 'morning', kind: 'problem', problemType, notifyRiders, ...(about?.source === 'run' ? { tripId: about.id } : {}) });
    // Accidents and breakdowns also go in the office's safety log.
    if (problemType === 'accident' || problemType === 'breakdown') {
      const { error: logError } = await supabase.from('incidents').insert({ kind: problemType, note: `Reported from the driver app (${about?.name ?? 'no shift'}).` });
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

  const fromMenu = (name: SheetName) => {
    setMenu(false);
    setSheet(name);
  };

  const logOut = async () => {
    if (waiting && !window.confirm(`${waiting} tap${waiting === 1 ? ' has' : 's have'} not been sent yet. They go out the next time you log in on this phone. Log out anyway?`)) return;
    forget();
    storageSet(ME_KEY, null);
    clearOfflineShell();
    await supabase.auth.signOut();
    router.replace('/driver/login');
  };

  if (signInError) {
    return (
      <Shell sun={false}>
        <main className="mx-auto grid w-full max-w-lg flex-1 place-content-center gap-4 px-5 text-center">
          <h1 className="text-2xl font-bold">No connection</h1>
          <p className="text-lg text-[var(--d-muted)]">Your shifts could not load. Check your signal.</p>
          <button type="button" onClick={() => window.location.reload()} className="d-main d-press min-h-14 rounded-full px-8 text-lg font-bold text-[#101418]">Try again</button>
        </main>
      </Shell>
    );
  }
  if (!driver || !loaded) return <BrandLoader label="Loading your shifts" app="driver" />;

  const sun = brightScreen(mode, new Date(clockTick));
  const findShift = finding ? shifts.find((item) => item.id === finding) : null;
  const vehicle = shift?.coasterNumber ? `Coaster ${shift.coasterNumber}${shift.seats ? ` · ${shift.seats} seats` : ''}` : null;
  const mine = Boolean(shift?.startedAt && !shift.finishedAt);
  const onAir = mine && live && shift?.id === running?.id;
  const dark = sharing === 'denied' || sharing === 'unavailable';

  /** Over the map, or at the top of the sheet when that covers the map. */
  const notes = (
    <div className="grid gap-2">
      <ConnectionBanner app="driver" online={online} waiting={waiting} />
      {error && (
        <p role="alert" className="d-glass rounded-2xl px-4 py-2.5 text-[15px] font-medium text-[var(--d-bad-text)]">
          {error === 'offline' ? 'No signal. This is the last list this phone has.' : 'Could not load your shifts. Call the office.'}
        </p>
      )}
      {onAir && dark && (
        <p role="status" className="d-glass flex items-center gap-2 rounded-2xl px-4 py-2.5 text-[15px] font-medium text-[var(--d-gold-text)]">
          <Icon name="pin" size={18} className="shrink-0" />
          {sharing === 'denied' ? 'Location is off. Allow it in your phone settings so riders can see the van.' : 'Finding your location…'}
        </p>
      )}
      {running && shift && running.id !== shift.id && (
        <button type="button" onClick={() => setPicked(running.id)} className="d-glass d-press flex min-h-11 items-center justify-between gap-2 rounded-2xl px-4 text-[15px] font-medium">
          {shiftTitle(running)} is still running <span className="font-semibold text-[var(--d-gold-text)]">Go back</span>
        </button>
      )}
    </div>
  );

  return (
    <Shell sun={sun}>
      <Toast toast={toast} onClose={closeToast} />
      <main className="contents">
        <RouteMap key={shift?.id ?? 'none'} shift={shift} chosen={chosen} van={fix?.point ?? null} noted={Boolean(error) || (onAir && dark) || Boolean(running && running.id !== shift?.id)} covered={full} onLocate={() => setFindMe(true)} />

        <div className="pointer-events-none absolute inset-x-0 top-0 z-30 px-3.5 pt-[max(0.9rem,env(safe-area-inset-top))] [&>*]:pointer-events-auto">
          <div className="mx-auto flex max-w-xl items-center gap-2">
            <div className="relative shrink-0">
              <GlassButton
                icon="menu"
                aria-label={unreadInbox > 0 ? `Menu, ${unreadInbox} unread messages` : 'Menu'}
                onClick={() => {
                  refreshInbox();
                  setMenu(true);
                }}
              />
              {unreadInbox > 0 && <span aria-hidden="true" className="pointer-events-none absolute right-2 top-2 h-2.5 w-2.5 rounded-full bg-[var(--d-gold)] ring-2 ring-[var(--d-bg)]" />}
            </div>
            <div className="flex min-w-0 flex-1 justify-center">
              {shift && (
                <button type="button" aria-expanded={full} aria-label={`${shiftTitle(shift)}. Choose a shift`} onClick={() => setFull(!full)} className="d-glass d-press flex min-h-12 min-w-0 items-center gap-1.5 rounded-full px-3.5 text-[14.5px] font-semibold leading-tight">
                  <span className="line-clamp-2 min-w-0 text-balance text-left">{shiftTitle(shift)}</span>
                  <span aria-hidden="true" className="h-0 w-0 shrink-0 border-x-[5px] border-t-[6px] border-x-transparent border-t-current opacity-70" />
                </button>
              )}
            </div>
            {shift && !shift.finishedAt && (
              <button type="button" aria-pressed={onAir} onClick={() => toggleLive(shift)} className={`d-glass d-press flex min-h-12 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-[14.5px] font-semibold ${onAir ? (dark ? 'text-[var(--d-gold-text)]' : 'd-live') : ''}`}>
                <span aria-hidden="true" className={`h-2 w-2 rounded-full ${onAir ? (dark ? 'bg-[var(--d-gold)]' : 'bg-white') : 'bg-[var(--d-muted)]'}`} />
                {onAir ? 'Live' : 'Go Live'}
              </button>
            )}
            <GlassButton icon="alert" className="text-[var(--d-bad-text)]" aria-label="Report a delay or problem" onClick={() => setSheet('problem')} />
          </div>
          {!full && <div className="mx-auto mt-2.5 max-w-xl">{notes}</div>}
        </div>

        <ShiftSheet
          shift={shift}
          shifts={shifts}
          nowId={now?.id ?? null}
          chosen={chosen}
          told={told}
          clock={clock}
          held={held ? faultsOf(check) : null}
          officeTel={OFFICE.tel}
          full={full}
          notes={notes}
          onFull={setFull}
          actions={{
            onToggle: (rider) => shift && toggle(shift, rider),
            onRemove: (rider) => void undoCame(rider),
            onPing: (place) => shift && arrive(shift, place),
            onLeave: (place) => shift && depart(shift, place),
            onEnd: () => shift && end(shift),
            onFind: () => shift && setFinding(shift.id),
            onPick: (id) => {
              setPicked(id);
              setChosen(null);
            },
            onChoose: (key) => {
              setChosen(key);
              setFull(false);
            },
          }}
        />
      </main>

      {menu && (
        <Drawer
          supabase={supabase}
          driverId={driver.id}
          name={driver.full_name}
          vehicle={vehicle}
          today={today}
          check={check}
          waiting={waiting}
          online={online}
          mode={mode}
          office={OFFICE}
          unreadMessages={unreadInbox}
          onMode={pickMode}
          onCheck={() => saveCheck(GOOD)}
          onDefect={() => fromMenu('defect')}
          onFuel={() => fromMenu('fuel')}
          onProblem={() => fromMenu('problem')}
          onTomorrow={() => fromMenu('tomorrow')}
          onLeave={() => fromMenu('leave')}
          onMessages={() => {
            refreshInbox();
            fromMenu('inbox');
          }}
          onLogOut={() => void logOut()}
          onClose={closeMenu}
        />
      )}
      {ask && (
        <AskSheet
          title={ask.title}
          text={ask.text}
          yes={ask.yes}
          onYes={() => {
            setAsk(null);
            ask.run();
          }}
          onClose={closeAsk}
        />
      )}
      {sheet === 'problem' && <ProblemSheet onSend={reportProblem} onClose={closeSheet} officeOnly={!running} />}
      {sheet === 'defect' && <DefectSheet check={check} holds={holds} onSave={saveCheck} onClose={closeSheet} />}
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
      {sheet === 'tomorrow' && <TomorrowSheet supabase={supabase} driverId={driver.id} onClose={closeSheet} />}
      {sheet === 'inbox' && <InboxSheet supabase={supabase} items={inbox} onRead={markInboxRead} onClose={closeSheet} />}
      {findShift && (
        <FindVanSheet
          supabase={supabase}
          shift={findShift}
          officeTel={OFFICE.tel}
          onClose={closeFind}
          onAdded={(name) => {
            setFinding(null);
            buzz([40, 60, 40]);
            say('ok', `${firstName(name)} is on board. The office can see it`);
            void refresh();
          }}
        />
      )}
      {counting && (
        <CountSheet
          expected={counting.expected}
          onClose={closeCount}
          onNames={() => {
            setCounting(null);
            setFull(true);
          }}
          onSave={(count) => {
            setCounting(null);
            tap({ kind: 'count', ...onShift(counting.shift), count });
            counting.run();
          }}
        />
      )}
    </Shell>
  );
}

function Shell({ sun, children }: { sun: boolean; children: ReactNode }) {
  return (
    <div className="drv relative flex h-[100dvh] flex-col overflow-hidden text-[var(--d-ink)]" data-sun={sun || undefined}>
      {children}
    </div>
  );
}
