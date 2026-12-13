'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import BrandLoader from '@/components/ui/brand-loader';
import { Emblem } from '@/components/brand/logo';
import Icon from '@/components/ui/icons';
import { StatusPill, TabBar, Toast, type DriverTab, type DriverToast } from '@/components/driver/kit';
import ShiftsTab from '@/components/driver/shifts-tab';
import RunTab, { type ToldState } from '@/components/driver/run-tab';
import LogsTab from '@/components/driver/logs-tab';
import { DefectSheet, FuelSheet, LeaveSheet, ProblemSheet, TomorrowSheet, WalkOnSheet } from '@/components/driver/sheets';
import { storageGet, storageSet, useDriverDay, type Tap } from '@/components/driver/use-driver-day';
import { useShareLocation } from '@/components/driver/use-share-location';
import { createClient } from '@/lib/supabase/client';
import { driverApi, isOfflineError } from '@/lib/driver/api';
import { brightScreen, buzz, MODE_LABEL, NEXT_MODE, readScreenMode, type ScreenMode } from '@/lib/driver/daylight';
import { activeShift, allOk, boardedCount, currentStep, firstName, nextShift, ridersAt, ridingCount, startBlock, stopProgress, type Place, type Shift, type ShiftRider, type VanCheck } from '@/lib/driver/trip-flow';
import { applyOps, type DriverOp } from '@/lib/ops/offline-queue';
import { fetchOperationsSettings } from '@/lib/settings/operations';
import { paddedTime } from '@/lib/dashboard/student';
import { plainError } from '@/lib/offline';
import { CONTACTS } from '@/lib/brand';
import type { ProblemType } from '@/lib/ops/trip-messages';

type Driver = { id: string; full_name: string; usual_vehicle_id: string | null };
type SheetName = 'problem' | 'fuel' | 'leave' | 'tomorrow' | 'defect' | null;
type Status = Extract<DriverOp, { kind: 'status' }>['status'];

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
const OFFICE = { name: `${CONTACTS[0].name} · Office`, tel: `tel:+${CONTACTS[0].e164}` };
const GOOD: VanCheck = { fuel_ok: true, tyres_ok: true, lights_ok: true, brakes_ok: true, mirrors_horn_ok: true };

export default function DriverDashboard() {
  const router = useRouter();
  const [supabase] = useState(() => createClient());
  const [driver, setDriver] = useState<Driver | null>(null);
  const [signInError, setSignInError] = useState(false);
  const [waitMinutes, setWaitMinutes] = useState(3);
  const [tab, setTab] = useState<DriverTab | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  const [told, setTold] = useState<Record<string, ToldState>>({});
  const [sheet, setSheet] = useState<SheetName>(null);
  const [walkOn, setWalkOn] = useState<{ shiftId: string; place: Place | null } | null>(null);
  const [expenses, setExpenses] = useState(0);
  const [toast, setToast] = useState<DriverToast | null>(null);
  const toastId = useRef(0);

  const say = useCallback((tone: DriverToast['tone'], text: string, undo?: () => void) => {
    toastId.current += 1;
    setToast({ id: toastId.current, tone, text: tone === 'error' ? plainError(text) : text, undo });
  }, []);
  const closeToast = useCallback(() => setToast(null), []);
  const closeSheet = useCallback(() => setSheet(null), []);
  const closeWalkOn = useCallback(() => setWalkOn(null), []);

  /* ---------- screen brightness and signal ---------- */

  const [mode, setMode] = useState<ScreenMode>('auto');
  const [clockTick, setClockTick] = useState(() => Date.now());
  useEffect(() => {
    if (mode !== 'auto') return;
    const timer = window.setInterval(() => setClockTick(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, [mode]);
  const toggleSun = () => {
    const next = NEXT_MODE[mode];
    storageSet(SUN_KEY, next === 'auto' ? null : next);
    setMode(next);
    buzz(20);
  };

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
      const [{ data: row, error }, settings] = await Promise.all([
        supabase.from('drivers').select('id, full_name, usual_vehicle_id').eq('id', id).eq('active', true).maybeSingle(),
        fetchOperationsSettings(supabase).catch(() => null),
      ]);
      if (off) return;
      if (settings) setWaitMinutes(settings.wait_minutes);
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
    if (count) say('ok', `Shift started. ${count} rider${count === 1 ? '' : 's'} told`);
  }, [say]);
  const { today, shifts, check, loaded, error, waiting, syncedAt, tap, refresh, forget } = useDriverDay({ supabase, driverId: driver?.id ?? null, onRefused, onSent });

  const running = activeShift(shifts);
  const block = startBlock(check);
  // The office can lift a hold only once the database has the column for it.
  const holds = shifts.some((shift) => shift.source === 'run') || check?.cleared_at !== undefined;
  const shown: DriverTab = tab ?? (running ? 'run' : 'shifts');
  const van = running ?? nextShift(shifts) ?? shifts[shifts.length - 1] ?? null;
  const coasterId = van?.coasterId ?? driver?.usual_vehicle_id ?? null;
  // On a day without runs, students follow the return only after the van leaves campus.
  const sharing = useShareLocation({
    supabase,
    driverId: driver?.id ?? null,
    leg: running?.leg ?? 'morning',
    active: Boolean(running && (running.source === 'run' || running.leg === 'morning' || running.passed.length)),
  });

  const go = (next: DriverTab) => {
    setTab(next);
    window.scrollTo({ top: 0 });
  };

  /** Everything a driver taps about a shift goes through here. */
  const onShift = (shift: Shift) => ({ shiftId: shift.id, source: shift.source, leg: shift.leg });
  /** The return's ticks have no place on the server on a day without runs. */
  const kept = (shift: Shift) => shift.source === 'day' && shift.leg === 'evening';

  const ping = async (shift: Shift, riders: ShiftRider[], kind: 'here' | 'next') => {
    const ids = riders.map((rider) => rider.studentId);
    return driverApi('/api/driver/notify-student', { studentIds: ids, leg: shift.leg, kind, ...(shift.source === 'run' ? { tripId: shift.id } : {}) });
  };

  /** Leaving a stop tells the next one. Not kept for later: it would be wrong by then. */
  const tellNext = (before: Shift, after: Shift) => {
    const [from, to] = [currentStep(before, chosen), currentStep(after)];
    if ((to.phase !== 'stop' && to.phase !== 'drop') || !('place' in from) || from.place.key === to.place.key) return;
    const next = ridersAt(after, to.place).filter((rider) => (to.phase === 'stop' ? rider.status === 'booked' : rider.status === 'boarded' && !rider.droppedAt));
    if (next.length) void ping(after, next, 'next');
  };

  const project = (shift: Shift, op: Tap) => applyOps([shift], [{ ...op, id: 'preview', date: today, at: new Date().toISOString() } as DriverOp])[0];

  const mark = (shift: Shift, riders: ShiftRider[], status: Status) => {
    const ids = riders.map((rider) => rider.id);
    const op: Tap = { kind: 'status', ...onShift(shift), riders: ids, status, ...(kept(shift) ? { local: true } : {}) };
    tap(op);
    if (status === 'booked') return;
    const after = project(shift, op);
    tellNext(shift, after);
    const [from, to] = [currentStep(shift, chosen), currentStep(after, chosen)];
    if ('place' in from && (!('place' in to) || to.place.key !== from.place.key)) setChosen(null);
    const who = riders.length === 1 ? firstName(riders[0].name) : `${riders.length} riders`;
    const what = { boarded: 'boarded', missed: 'not here', told: 'not coming' }[status];
    const next = 'place' in from && 'place' in to && from.place.key !== to.place.key ? `. Next: ${to.place.name.split(',')[0]}` : '';
    say(status === 'boarded' ? 'ok' : 'warn', `${who} ${what}${next}`, () => {
      // Back to exactly what each rider was before.
      for (const was of ['booked', 'boarded', 'missed', 'told'] as const) {
        const back = riders.filter((rider) => rider.status === was).map((rider) => rider.id);
        if (back.length) tap({ kind: 'status', ...onShift(shift), riders: back, status: was, ...(kept(shift) ? { local: true } : {}) });
      }
    });
  };

  const start = (shift: Shift) => {
    if (running || block) return;
    buzz([40, 60, 40]);
    setChosen(null);
    tap({ kind: 'event', ...onShift(shift), event: 'on_the_way', ...(kept(shift) ? { local: true } : {}) });
    say('ok', 'Shift started');
    go('run');
  };

  const arrive = async (shift: Shift, place: Place) => {
    const riders = ridersAt(shift, place).filter((rider) => rider.status === 'booked' || rider.status === 'boarded');
    tap({ kind: 'arrive', ...onShift(shift), riders: riders.map((rider) => rider.id), ...(kept(shift) ? { local: true } : {}) });
    const key = `${shift.id}:${place.key}`;
    setTold((old) => ({ ...old, [key]: 'sending' }));
    const result = await ping(shift, riders, 'here');
    const count = result.told ?? 0;
    setTold((old) => ({ ...old, [key]: count }));
    if (!count) say('warn', result.status === 0 ? 'No signal, so riders were not told. Call them if they don’t come.' : 'No message went out. Call riders who don’t come.');
  };

  const drop = (shift: Shift, riders: ShiftRider[], place: Place) => {
    const op: Tap = { kind: 'drop', ...onShift(shift), riders: riders.map((rider) => rider.id), ...(kept(shift) ? { local: true } : {}) };
    tap(op);
    const after = project(shift, op);
    tellNext(shift, after);
    const to = currentStep(after, chosen);
    if (!('place' in to) || to.place.key !== place.key) setChosen(null);
    say('ok', `${riders.length === 1 ? firstName(riders[0].name) : `${riders.length} riders`} dropped at ${place.name.split(',')[0]}`, () => tap({ ...op, undo: true } as Tap));
  };

  const pass = (shift: Shift, place: Place, last: boolean) => {
    const op: Tap = { kind: 'event', ...onShift(shift), event: 'campus', campusKey: place.key };
    tap(op);
    setChosen(null);
    if (shift.leg === 'evening') {
      // Anyone still unticked was marked "not here" just before this.
      const gone = { ...shift, riders: shift.riders.map((rider) => (rider.campusKey === place.key && rider.status === 'booked' ? { ...rider, status: 'missed' as const } : rider)) };
      if (last) tellNext(gone, project(gone, op));
      say('ok', last ? 'Left campus. Drop-offs next' : `Left ${place.name}`);
    } else say('ok', `Arrived at ${place.name}`);
  };

  const finish = (shift: Shift) => {
    buzz([40, 60, 40]);
    tap({ kind: 'event', ...onShift(shift), event: 'arrived' });
    setChosen(null);
    say('ok', `Shift complete: ${boardedCount(shift)} of ${ridingCount(shift)} boarded`);
    go('shifts');
  };

  const saveCheck = (value: VanCheck) => {
    // A new brake or tyre fault holds the van at once, before the server answers.
    tap({ kind: 'check', check: holds ? { ...value, cleared_at: null } : value, coasterId });
    setSheet(null);
    buzz();
    if (allOk(value)) say('ok', 'Van check saved');
    else say('warn', online ? 'The office can see it now' : 'Saved. The office sees it when signal is back');
  };

  const removeWalkOn = async (rider: ShiftRider) => {
    const { error: failed } = await supabase.rpc('remove_walk_on', { p_rider: rider.id });
    if (failed) say('error', isOfflineError(failed.message) ? 'No signal. Try again in a moment.' : 'Could not remove them. Call the office.');
    else say('ok', `${firstName(rider.name)} removed`);
    void refresh();
  };

  const reportProblem = async (problemType: ProblemType) => {
    const shift = running ?? van;
    const notifyRiders = Boolean(running);
    const result = await driverApi('/api/driver/trip-status', { leg: shift?.leg ?? 'morning', kind: 'problem', problemType, notifyRiders, ...(shift?.source === 'run' ? { tripId: shift.id } : {}) });
    // Accidents and breakdowns also go in the office's safety log.
    if (problemType === 'accident' || problemType === 'breakdown') {
      const { error: logError } = await supabase.from('incidents').insert({ kind: problemType, note: `Reported from the driver app (${shift?.name ?? 'no shift'}).` });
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

  const logOut = async () => {
    if (waiting && !window.confirm(`${waiting} tap${waiting === 1 ? ' has' : 's have'} not been sent yet. They go out the next time you log in on this phone. Log out anyway?`)) return;
    forget();
    storageSet(ME_KEY, null);
    await supabase.auth.signOut();
    router.replace('/driver/login');
  };

  if (signInError) {
    return (
      <Shell sun={false}>
        <main className="mx-auto grid w-full max-w-lg flex-1 place-content-center gap-4 px-5 text-center">
          <h1 className="text-2xl font-bold">No connection</h1>
          <p className="text-lg text-[var(--d-muted)]">Your shifts could not load. Check your signal.</p>
          <button type="button" onClick={() => window.location.reload()} className="d-press min-h-16 rounded-2xl bg-[var(--d-gold)] px-8 text-lg font-extrabold text-[#06080c]">Try again</button>
        </main>
      </Shell>
    );
  }
  if (!driver || !loaded) return <BrandLoader label="Loading your shifts" />;

  const sun = brightScreen(mode, new Date(clockTick));
  const vehicle = van?.coasterNumber ? `Coaster ${van.coasterNumber}` : null;
  const step = running ? currentStep(running, chosen) : null;
  const progress = running && step && (step.phase === 'stop' || step.phase === 'drop') ? stopProgress(running, step.place) : null;
  const walkOnShift = walkOn ? shifts.find((shift) => shift.id === walkOn.shiftId) : null;
  const sunButton = (
    <button
      type="button"
      onClick={toggleSun}
      aria-label={MODE_LABEL[mode]}
      title={MODE_LABEL[mode]}
      className={`d-press flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border-2 px-3 text-[14.5px] font-bold ${mode === 'day' ? 'border-[var(--d-ink)] bg-[var(--d-gold)] text-[#06080c]' : 'border-[var(--d-line)]'}`}
    >
      <span aria-hidden="true">{mode === 'auto' ? 'Auto' : mode === 'day' ? 'Sun ON' : 'Dark'}</span>
      <Icon name={sun ? 'sun' : 'moon'} size={19} className={mode === 'day' ? '' : 'text-[var(--d-gold-text)]'} />
    </button>
  );
  const signal = waiting > 0 ? (
    <StatusPill tone="warn" icon="clock">{waiting} to send</StatusPill>
  ) : !online ? (
    <StatusPill tone="warn" icon="alert">No signal</StatusPill>
  ) : (
    <StatusPill tone="good" icon="check">Offline-ready</StatusPill>
  );

  return (
    <Shell sun={sun}>
      <Toast toast={toast} onClose={closeToast} />
      <header className="border-b-2 border-[var(--d-tab-edge)] bg-[var(--d-bar)]">
        <div className="mx-auto w-full max-w-lg px-4 pb-3.5 pt-[max(0.9rem,env(safe-area-inset-top))]">
          {shown === 'run' && running ? (
            <>
              <div className="flex items-center gap-3">
                <p className="min-w-0 flex-1 text-[20px] font-extrabold leading-tight">
                  {running.startsAt ? paddedTime(running.startsAt) : running.name} {running.leg === 'evening' ? 'Return' : 'Shift'} <span aria-hidden="true">·</span>{' '}
                  <span className="whitespace-nowrap">
                    {boardedCount(running)}/{ridingCount(running)} boarded
                  </span>
                </p>
                {sunButton}
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {progress && (
                  <p className="flex min-h-11 items-center gap-2.5 rounded-full border-2 border-[var(--d-gold)]/60 bg-[var(--d-gold-soft)] px-3.5 text-[15px] font-bold text-[var(--d-gold-text)]">
                    Stop {progress.index} of {progress.total}
                    {progress.total <= 6 && (
                      <span aria-hidden="true" className="flex items-center gap-1.5 max-[400px]:hidden">
                        {Array.from({ length: progress.total }, (_, index) => (
                          <span key={index} className={`h-2 w-2 rounded-full ${index < progress.index ? 'bg-[var(--d-gold)]' : 'bg-[var(--d-line)]'}`} />
                        ))}
                      </span>
                    )}
                  </p>
                )}
                <button type="button" onClick={() => go('logs')} className="d-press d-edge ml-auto flex min-h-11 items-center gap-1.5 rounded-xl border-2 border-[var(--d-line)] px-3 text-[15px] font-bold">
                  <Icon name="undo" size={18} /> Undo
                </button>
                <button type="button" onClick={() => setSheet('problem')} className="d-press d-edge flex min-h-11 items-center gap-1.5 rounded-xl border-2 border-[var(--d-bad-line)] bg-[var(--d-bad-soft)] px-3 text-[15px] font-bold text-[var(--d-bad-text)]">
                  <Icon name="alert" size={18} /> Delay
                </button>
              </div>
            </>
          ) : (
            <div className="flex items-center gap-3">
              <span className="drv-emblem shrink-0">
                <Emblem width={50} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[17.5px] font-extrabold leading-tight">{shown === 'logs' ? `Van & Logs${vehicle ? ` · ${vehicle}` : ''}` : `${driver.full_name}${vehicle ? ` · ${vehicle}` : ''}${van?.seats ? ` (${van.seats} seats)` : ''}`}</p>
                <p className="mt-2">{signal}</p>
              </div>
              {sunButton}
            </div>
          )}
          {shown === 'run' && running && (sharing === 'on' || waiting > 0 || !online) && (
            <p className="mt-2.5 flex flex-wrap gap-2">
              {sharing === 'on' && <StatusPill tone="good" icon="gps">Students see the van</StatusPill>}
              {(waiting > 0 || !online) && signal}
            </p>
          )}
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-lg flex-1 flex-col px-4 pb-[calc(6.5rem+env(safe-area-inset-bottom))] pt-5">
        {error && (
          <p role="alert" className="mb-4 rounded-2xl bg-[var(--d-bad-soft)] px-4 py-3 text-base font-semibold text-[var(--d-bad-text)]">
            {error === 'offline' ? 'No signal. This is the last list this phone has.' : 'Could not load your shifts. Call the office.'}
          </p>
        )}
        {!online && (
          <p role="status" className="mb-4 flex items-center gap-2 rounded-2xl bg-[var(--d-gold-soft)] px-4 py-3 text-base font-semibold text-[var(--d-gold-text)]">
            <Icon name="clock" size={20} className="shrink-0" /> No signal. Keep going: your taps are saved and go out later.
          </p>
        )}
        {(sharing === 'denied' || sharing === 'unavailable') && (
          <p role="status" className="mb-4 flex items-center gap-2 rounded-2xl bg-[var(--d-gold-soft)] px-4 py-2.5 text-base font-semibold text-[var(--d-gold-text)]">
            <Icon name="pin" size={20} className="shrink-0" />
            {sharing === 'denied' ? 'Location is off. Allow it in your phone settings so students can see the van.' : 'Finding your location…'}
          </p>
        )}

        {shown === 'shifts' && (
          <ShiftsTab date={today} shifts={shifts} check={check} block={block} onAllOk={() => saveCheck(GOOD)} onDefect={() => setSheet('defect')} onStart={start} onContinue={() => go('run')} officeTel={OFFICE.tel} />
        )}
        {shown === 'run' &&
          (running ? (
            <RunTab
              shift={running}
              date={today}
              chosen={chosen}
              waitMinutes={waitMinutes}
              told={told}
              actions={{
                onArrive: (place) => void arrive(running, place),
                onMark: (riders, status) => mark(running, riders, status),
                onDrop: (riders, place) => drop(running, riders, place),
                onPass: (place, last) => pass(running, place, last),
                onFinish: () => finish(running),
                onChoose: (key) => {
                  setChosen(key);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                },
                onWalkOn: (place) => setWalkOn({ shiftId: running.id, place }),
                onPast: () => go('logs'),
              }}
            />
          ) : (
            <section className="d-rise flex flex-1 flex-col items-center justify-center gap-3 py-10 text-center">
              <Icon name="wheel" size={54} className="text-[var(--d-muted)]" />
              <h1 className="text-2xl font-bold">No run going</h1>
              <p className="text-[17px] text-[var(--d-muted)]">
                {nextShift(shifts) ? `Next: ${nextShift(shifts)!.startsAt ? paddedTime(nextShift(shifts)!.startsAt!) : nextShift(shifts)!.name}` : shifts.length ? 'All of today’s shifts are done.' : 'No shifts today.'}
              </p>
              <button type="button" onClick={() => go('shifts')} className="d-press d-edge mt-3 min-h-14 rounded-2xl border-2 border-[var(--d-gold)] px-7 text-[17px] font-bold text-[var(--d-gold-text)]">
                See today’s shifts
              </button>
            </section>
          ))}
        {shown === 'logs' && (
          <LogsTab
            supabase={supabase}
            driverId={driver.id}
            today={today}
            shifts={shifts}
            check={check}
            vehicle={vehicle}
            waiting={waiting}
            online={online}
            syncedAt={syncedAt}
            office={OFFICE}
            expensesKey={expenses}
            onSwitch={(shift, rider, status) => mark(shift, [rider], status)}
            onRemoveWalkOn={(_shift, rider) => void removeWalkOn(rider)}
            onWalkOn={(shift) => setWalkOn({ shiftId: shift.id, place: null })}
            onFuel={() => setSheet('fuel')}
            onTomorrow={() => setSheet('tomorrow')}
            onLeave={() => setSheet('leave')}
            onDefect={() => setSheet('defect')}
            onLogOut={() => void logOut()}
          />
        )}
      </main>

      <TabBar tab={shown} onChange={go} running={Boolean(running)} />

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
            setExpenses((value) => value + 1);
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
      {walkOnShift && (
        <WalkOnSheet
          supabase={supabase}
          shift={walkOnShift}
          place={walkOn?.place ?? null}
          onClose={closeWalkOn}
          onAdded={(name) => {
            setWalkOn(null);
            buzz([40, 60, 40]);
            say('ok', `${firstName(name)} is on board. The office can see it`);
            void refresh();
          }}
        />
      )}
    </Shell>
  );
}

function Shell({ sun, children }: { sun: boolean; children: ReactNode }) {
  return (
    <div className="drv flex min-h-screen flex-col bg-[var(--d-bg)] text-[var(--d-ink)]" data-sun={sun || undefined}>
      {children}
    </div>
  );
}
