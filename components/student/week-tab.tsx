'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import TimeSelect from '@/components/time-select';
import { CardHead, Glyph, GhostButton, inputClass, Notice, PrimaryButton, Sheet } from '@/components/student/ui';
import type { DaysOff, SeatPause } from '@/components/student/use-days-off';
import { addDays, getPakistanDate, getPakistanDateForWeekday, getPakistanTime, getPakistanWeekStart, weekdayOf } from '@/lib/date/pakistan';
import Icon from '@/components/ui/icons';
import { dayStatus, onWeekday, openReturnTimes, pickupOpen, returnOpen, type Cutoffs, type DayStatus } from '@/lib/schedule-cutoffs';
import { formatClock } from '@/lib/settings/operations';
import { DAYS, formatTime, fromScheduleRows, getNextWeekStart, paddedTime, type Holiday, type PickupPoint, type WeeklySchedule, type WeeklyScheduleRow } from '@/lib/dashboard/student';
import type { TimeOption } from '@/lib/time-options';
import { daysBetween } from '@/lib/student/trip-live';
import { skipWindow } from '@/lib/student/days-off';
import { copyableDays } from '@/lib/student/copy-week';
import type { Run } from '@/lib/runs/plan';
import { hhmm, runOptions, type RunOption } from '@/lib/runs/timetable';
import { shownStop } from '@/lib/stops';


type Say = (tone: 'ok' | 'warn' | 'error', text: string, undo?: () => void) => void;

const short = (iso: string) => {
  const date = new Date(`${iso}T12:00:00Z`);
  return {
    day: date.toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' }),
    num: date.toLocaleDateString('en-GB', { day: 'numeric', timeZone: 'UTC' }),
    month: date.toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' }),
  };
};
const pretty = (iso: string) => {
  const { day, num, month } = short(iso);
  return `${day} ${num} ${month}`;
};

type Week = 'this' | 'next';
type TimeLists = { arrival: TimeOption[]; departure: TimeOption[] };
/** The office's runs, and the campus (route) this rider goes to. */
type RunLists = { runs: Run[]; campusId: string | null };

const weekStartOf = (week: Week) => (week === 'this' ? getPakistanWeekStart(0) : getNextWeekStart());
const datesOf = (week: Week) => DAYS.map((day) => getPakistanDateForWeekday(weekStartOf(week), day));
/** "14–19 Dec" */
const rangeOf = (week: Week) => {
  const dates = datesOf(week);
  const first = short(dates[0]);
  const last = short(dates[dates.length - 1]);
  return first.month === last.month ? `${first.num}–${last.num} ${last.month}` : `${first.num} ${first.month} – ${last.num} ${last.month}`;
};
const rightNow = () => `${getPakistanDate()} ${getPakistanTime()}`;

export default function WeekTab({
  supabase,
  demo,
  studentId,
  campus,
  thisWeek,
  nextWeek,
  onThisWeek,
  onNextWeek,
  pickupPoints,
  timeOptions,
  runs,
  daysOff,
  holidays,
  classDays,
  onClassDays,
  changeOpen,
  setChangeOpen,
  addDate = null,
  onAddShown,
  extra,
  say,
}: {
  supabase: SupabaseClient;
  demo: boolean;
  studentId: string;
  /** The rider's campus, named on the return half of each day. */
  campus: string | null;
  thisWeek: WeeklySchedule[];
  nextWeek: WeeklySchedule[];
  onThisWeek: (rows: WeeklySchedule[]) => void;
  onNextWeek: (rows: WeeklySchedule[]) => void;
  pickupPoints: PickupPoint[];
  timeOptions: TimeLists;
  runs: RunLists;
  daysOff: DaysOff;
  holidays: Holiday[];
  classDays: string[];
  onClassDays: (days: string[]) => Promise<boolean>;
  /** Home's "Change a time" opens My week here; the rides card scrolls into view. */
  changeOpen: boolean;
  setChangeOpen: (open: boolean) => void;
  /** Home's "Add tomorrow's ride": open this day's add form in My rides. */
  addDate?: string | null;
  onAddShown?: () => void;
  /** "Need an extra day?", last on the page. */
  extra?: ReactNode;
  say: Say;
}) {
  const focused = useCallback(() => setChangeOpen(false), [setChangeOpen]);
  const defaultStop = [...thisWeek, ...nextWeek].find((row) => row.pickup_point_id)?.pickup_point_id ?? pickupPoints.find(shownStop)?.id ?? '';
  // Show next week once nothing this week can still be changed.
  const [week, setWeek] = useState<Week>(() => {
    const ahead = datesOf('this').filter((date) => date >= daysOff.today);
    if (addDate) return ahead.includes(addDate) ? 'this' : 'next';
    const now = rightNow();
    return ahead.some((date) => pickupOpen(date, now, daysOff.cutoffs) || returnOpen(date, now, daysOff.cutoffs, rowFor(thisWeek, date)?.departure_time)) ? 'this' : 'next';
  });
  const copyWeek = useCopyWeek({ supabase, demo, studentId, thisWeek, nextWeek, onNextWeek, timeOptions, runs, daysOff, holidays, defaultStop, say });

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,0.85fr)] lg:items-start lg:gap-5">
      <MyRides
        supabase={supabase}
        demo={demo}
        studentId={studentId}
        campus={campus}
        week={week}
        onWeek={setWeek}
        list={week === 'this' ? thisWeek : nextWeek}
        onList={week === 'this' ? onThisWeek : onNextWeek}
        defaultStop={defaultStop}
        copyWeek={week === 'next' ? copyWeek : null}
        pickupPoints={pickupPoints}
        timeOptions={timeOptions}
        runs={runs}
        daysOff={daysOff}
        holidays={holidays}
        focus={changeOpen}
        onFocused={focused}
        addDate={addDate}
        onAddShown={onAddShown}
        say={say}
      />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
        <DaysOffCard
          daysOff={daysOff}
          holidays={holidays}
          copyWeek={week === 'this' ? { ...copyWeek, copy: () => copyWeek.copy().then((done) => void (done && setWeek('next'))) } : null}
          say={say}
        />
        <ClassDays initial={classDays} onSave={onClassDays} />
        {extra}
      </div>
    </div>
  );
}

/* ------------------------------------------------------ copy this week to next */

type CopyWeek = { count: number; copying: boolean; copy: () => Promise<unknown> };

/** "Copy this week to next": books next week's open days with this week's times. */
function useCopyWeek({
  supabase,
  demo,
  studentId,
  thisWeek,
  nextWeek,
  onNextWeek,
  timeOptions,
  runs,
  daysOff,
  holidays,
  defaultStop,
  say,
}: {
  supabase: SupabaseClient;
  demo: boolean;
  studentId: string;
  thisWeek: WeeklySchedule[];
  nextWeek: WeeklySchedule[];
  onNextWeek: (rows: WeeklySchedule[]) => void;
  timeOptions: TimeLists;
  runs: RunLists;
  daysOff: DaysOff;
  holidays: Holiday[];
  defaultStop: string;
  say: Say;
}): { count: number; copying: boolean; copy: () => Promise<boolean> } {
  const [copying, setCopying] = useState(false);
  const now = rightNow();
  const sameTime = (options: TimeOption[], date: string, time: string) => onWeekday(options, date).some((option) => option.time_value.slice(0, 5) === time.slice(0, 5));
  const sameRun = (leg: 'morning' | 'evening', date: string, ride: WeeklySchedule) => {
    const id = leg === 'morning' ? ride.morning_run_id : ride.evening_run_id;
    return id ? runOptions(runs.runs, leg, date, ride.pickup_point_id ?? defaultStop, runs.campusId).some((option) => option.run.id === id) : null;
  };
  const plan = thisWeek.length
    ? copyableDays({
        source: thisWeek,
        target: nextWeek,
        dates: datesOf('next'),
        isHoliday: (date) => holidays.some((holiday) => holiday.date === date),
        isOff: (date) => Boolean(daysOff.pausedOn(date)) || daysOff.skips.has(date),
        isOpen: (date) => pickupOpen(date, now, daysOff.cutoffs),
        offers: (date, pickup, dropoff, ride) => (sameRun('morning', date, ride) ?? sameTime(timeOptions.arrival, date, pickup)) && (sameRun('evening', date, ride) ?? sameTime(timeOptions.departure, date, dropoff)),
      })
    : null;
  const dayName = (date: string) => short(date).day;

  const copy = async () => {
    if (!plan?.copy.length) return false;
    setCopying(true);
    const saved = await Promise.all(
      plan.copy.map(async ({ date, ride }) => {
        if (demo) return { ...ride, id: `demo-${date}`, change_count: 0, last_changed_at: new Date().toISOString() };
        const { data, error } = await supabase
          .from('weekly_schedules')
          .insert({
            student_id: studentId,
            week_start: weekStartOf('next'),
            day_of_week: weekdayOf(date),
            pickup_point_id: ride.pickup_point_id ?? defaultStop,
            ...(ride.morning_run_id ? { morning_run_id: ride.morning_run_id } : { morning_departure: ride.arrival_time }),
            ...(ride.evening_run_id ? { evening_run_id: ride.evening_run_id } : { evening_departure: ride.departure_time }),
          })
          .select('*, pickup_points(name)')
          .single();
        return error || !data ? null : fromScheduleRows([data as WeeklyScheduleRow])[0];
      }),
    );
    setCopying(false);
    const done = saved.filter((row): row is WeeklySchedule => row !== null);
    if (done.length) onNextWeek([...nextWeek.filter((row) => !done.some((item) => item.day_of_week === row.day_of_week)), ...done]);
    const failed = plan.copy.length - done.length;
    const notes = [
      plan.notOffered.length ? `${plan.notOffered.map(dayName).join(', ')}: that time isn’t offered, pick another.` : '',
      failed ? `${failed} ${failed === 1 ? 'day' : 'days'} didn’t save. Try again.` : '',
    ].filter(Boolean);
    say(
      done.length === 0 ? 'error' : notes.length ? 'warn' : 'ok',
      `${done.length ? `Copied ${done.length} ${done.length === 1 ? 'day' : 'days'} from this week.` : 'Nothing copied.'}${notes.length ? ` ${notes.join(' ')}` : ''}`,
    );
    return done.length > 0;
  };

  return { count: plan?.copy.length ?? 0, copying, copy };
}

/* ---------------------------------------------------------------- my rides */

/** Both times, and the run each one comes from ('' = a plain time from the office's list). */
type DayDraft = { stop: string; pickup: string; dropoff: string; pickupRun: string; returnRun: string };

/**
 * My rides: for each day, pick a pickup and a return time from the office's
 * list (no pick = no ride). Change them as often as you like until the
 * cutoffs: pickup the evening before, return on the morning of the day.
 * One day is open at a time; the others are a line each until tapped.
 */
function MyRides({
  supabase,
  demo,
  studentId,
  campus,
  week,
  onWeek,
  list,
  onList,
  defaultStop,
  copyWeek,
  pickupPoints,
  timeOptions,
  runs,
  daysOff,
  holidays,
  focus,
  onFocused,
  addDate,
  onAddShown,
  say,
}: {
  supabase: SupabaseClient;
  demo: boolean;
  studentId: string;
  campus: string | null;
  week: Week;
  onWeek: (week: Week) => void;
  list: WeeklySchedule[];
  onList: (rows: WeeklySchedule[]) => void;
  defaultStop: string;
  copyWeek: CopyWeek | null;
  pickupPoints: PickupPoint[];
  timeOptions: TimeLists;
  runs: RunLists;
  daysOff: DaysOff;
  holidays: Holiday[];
  focus: boolean;
  onFocused: () => void;
  addDate: string | null;
  onAddShown?: () => void;
  say: Say;
}) {
  const today = daysOff.today;
  const cutoffs = daysOff.cutoffs;
  const now = rightNow();
  const section = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!focus) return;
    section.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    section.current?.focus({ preventScroll: true });
    onFocused();
  }, [focus, onFocused]);

  const dates = datesOf(week).filter((date) => date >= today);
  const offOn = (date: string) => (daysOff.pausedOn(date) ? ('paused' as const) : daysOff.skips.has(date) ? ('skipped' as const) : null);
  // The day that's open: the one tapped last, otherwise the first one that still runs.
  const [picked, setPicked] = useState<{ date: string; n: number } | null>(null);
  const firstUp = dates.find((date) => rowFor(list, date) && !offOn(date) && !holidays.some((holiday) => holiday.date === date)) ?? null;
  const openDate = picked && dates.includes(picked.date) ? picked.date : firstUp;
  const pick = (date: string) => setPicked((current) => ({ date, n: (current?.n ?? 0) + 1 }));

  return (
    <section ref={section} tabIndex={-1} aria-labelledby="my-rides-title" className="grid scroll-mt-24 grid-cols-[minmax(0,1fr)] gap-4 outline-none">
      <h2 id="my-rides-title" className="sr-only">My rides</h2>
      <div role="group" aria-label="Which week" className="st-rise grid grid-cols-2 gap-1 rounded-full border border-[var(--st-line)] bg-[var(--st-card)] p-[5px]">
        {(['this', 'next'] as const).map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={week === value}
            onClick={() => onWeek(value)}
            className={`st-press min-h-11 truncate rounded-full px-2 text-[15px] font-semibold ${week === value ? 'bg-[var(--st-gold)] text-[#06080c]' : 'text-[var(--st-muted)]'}`}
          >
            {value === 'this' ? 'This week' : 'Next week'}
            {week === value && <span className="max-[359px]:hidden"> ({rangeOf(value)})</span>}
          </button>
        ))}
      </div>

      <ol aria-label="Jump to a day" className="st-rise grid grid-cols-6 gap-2 sm:gap-3">
        {datesOf(week).map((date) => {
          const past = date < today;
          const holiday = holidays.find((item) => item.date === date);
          const ride = rowFor(list, date);
          const off = ride ? offOn(date) : null;
          const parts = short(date);
          const isToday = date === today;
          const state = holiday ? 'No service' : !ride ? 'No ride' : off === 'paused' ? 'Seat paused' : off ? 'Not riding' : `Pickup ${formatTime(ride.arrival_time)}`;
          return (
            <li key={date}>
              <button
                type="button"
                disabled={past}
                aria-current={date === openDate ? 'true' : undefined}
                onClick={() => pick(date)}
                aria-label={`${isToday ? 'Today, ' : ''}${pretty(date)}: ${past ? 'past' : state}`}
                className={`st-press flex min-h-[84px] w-full flex-col items-center justify-center gap-1 rounded-[14px] border leading-none disabled:opacity-35 ${
                  off
                    ? 'border-yellow-300/35 bg-[var(--st-gold-soft)] shadow-[0_0_18px_rgba(232,187,64,0.14)]'
                    : date === openDate
                      ? 'border-[var(--st-line-strong)] bg-[#262e3b]'
                      : 'border-[var(--st-line)] bg-[var(--st-card)]'
                }`}
              >
                <span className={`text-[13px] font-medium ${isToday ? 'text-[var(--st-gold-text)]' : date === openDate && !off ? 'text-white' : 'text-[var(--st-muted)]'}`}>{isToday ? 'Today' : parts.day}</span>
                <span className={`text-[21px] font-bold tabular-nums ${off ? 'text-[var(--st-gold-text)]' : holiday ? 'text-[var(--st-muted)]' : 'text-white'}`}>{parts.num}</span>
                <span className="flex h-4 items-center text-[11px] font-semibold">
                  {holiday ? (
                    <span className="text-[var(--st-muted)]">Off</span>
                  ) : off ? (
                    <span className="rounded-md bg-yellow-300/20 px-1.5 py-0.5 text-[var(--st-gold-text)]">{off === 'paused' ? 'Pause' : 'Skip'}</span>
                  ) : ride ? (
                    <span className={`h-2.5 w-2.5 rounded-full ${past ? 'bg-zinc-500' : 'bg-emerald-500'}`} />
                  ) : (
                    <span className="text-[15px] text-[var(--st-muted)]">{past ? '–' : '+'}</span>
                  )}
                </span>
              </button>
            </li>
          );
        })}
      </ol>

      {copyWeek && copyWeek.count > 0 && (
        <button
          type="button"
          onClick={() => void copyWeek.copy()}
          disabled={copyWeek.copying}
          className="st-press st-rise flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-[var(--st-gold)]/40 bg-[var(--st-gold-soft)] px-4 text-[15px] font-semibold text-[var(--st-gold-text)] disabled:opacity-60"
        >
          <Glyph name="copy" size={17} />
          {copyWeek.copying ? 'Copying…' : `Same as this week · ${copyWeek.count} ${copyWeek.count === 1 ? 'day' : 'days'}`}
        </button>
      )}

      {dates.length === 0 ? (
        <p className="st-card px-4 py-4 text-sm text-[var(--st-muted)]">No more ride days this week.</p>
      ) : (
        <ul className="grid gap-3">
          {dates.map((date) => (
            <DayRow
              key={`${week}-${date}`}
              supabase={supabase}
              demo={demo}
              studentId={studentId}
              weekStart={weekStartOf(week)}
              date={date}
              now={now}
              cutoffs={cutoffs}
              saved={rowFor(list, date)}
              onSaved={(row) => onList([...list.filter((item) => item.day_of_week !== row.day_of_week), row])}
              defaultStop={defaultStop}
              campus={campus}
              pickupPoints={pickupPoints}
              timeOptions={timeOptions}
              runs={runs}
              holiday={holidays.find((holiday) => holiday.date === date) ?? null}
              off={offOn(date)}
              pausedText={officePause(daysOff.pausedOn(date))}
              expanded={date === openDate}
              onExpand={() => pick(date)}
              autoAdd={date === addDate}
              onAutoAdded={onAddShown}
              jump={picked?.date === date ? picked.n : 0}
              say={say}
            />
          ))}
        </ul>
      )}
      <p className="px-1 text-[13px] leading-5 text-[var(--st-muted)]">
        Pickup times close at {formatClock(cutoffs.pickup_cutoff)} the day before. Return times close at {formatClock(cutoffs.return_cutoff)} on the day, or {formatClock(cutoffs.late_return_cutoff)} for returns from{' '}
        {formatClock(cutoffs.late_return_from)}.
      </p>
    </section>
  );
}

const rowFor = (rows: WeeklySchedule[], date: string) => rows.find((row) => row.day_of_week === weekdayOf(date)) ?? null;

function DayRow({
  supabase,
  demo,
  studentId,
  weekStart,
  date,
  now,
  cutoffs,
  saved,
  onSaved,
  defaultStop,
  campus,
  pickupPoints,
  timeOptions,
  runs,
  holiday,
  off,
  pausedText = null,
  expanded,
  onExpand,
  autoAdd = false,
  onAutoAdded,
  jump = 0,
  say,
}: {
  supabase: SupabaseClient;
  demo: boolean;
  studentId: string;
  weekStart: string;
  date: string;
  now: string;
  cutoffs: Cutoffs;
  saved: WeeklySchedule | null;
  onSaved: (row: WeeklySchedule) => void;
  defaultStop: string;
  campus: string | null;
  pickupPoints: PickupPoint[];
  timeOptions: TimeLists;
  runs: RunLists;
  holiday: Holiday | null;
  /** Booked, but the rider isn't travelling: paused seat or a day marked "not riding". */
  off: 'paused' | 'skipped' | null;
  /** Why the office closed the day: rides not started yet, or an unpaid fee. */
  pausedText?: string | null;
  /** Show both times as a timeline; the other days are one line each. */
  expanded: boolean;
  onExpand: () => void;
  /** Open the add form and scroll here (from Home's "Add tomorrow's ride"). */
  autoAdd?: boolean;
  onAutoAdded?: () => void;
  /** Bumped when this day is tapped: scroll here, and open the form if it has no ride. */
  jump?: number;
  say: Say;
}) {
  const row = useRef<HTMLLIElement>(null);
  const initial = (): DayDraft => ({ stop: saved?.pickup_point_id ?? defaultStop, pickup: saved?.arrival_time ?? '', dropoff: saved?.departure_time ?? '', pickupRun: saved?.morning_run_id ?? '', returnRun: saved?.evening_run_id ?? '' });
  const [draft, setDraft] = useState<DayDraft>(initial);
  const [adding, setAdding] = useState(() => autoAdd && !saved);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!autoAdd) return;
    row.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    onAutoAdded?.();
  }, [autoAdd, onAutoAdded]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const set = (patch: Partial<DayDraft>) => setDraft((current) => ({ ...current, ...patch }));

  const canPickup = pickupOpen(date, now, cutoffs);
  const canReturn = returnOpen(date, now, cutoffs, saved?.departure_time);
  const arrivals = onWeekday(timeOptions.arrival, date);
  const returns = openReturnTimes(onWeekday(timeOptions.departure, date), date, now, cutoffs);

  // With runs, a ride is picked by run; a leg no run serves keeps the office's list of times.
  const morningRuns = runOptions(runs.runs, 'morning', date, draft.stop, runs.campusId);
  const returnRuns = runOptions(runs.runs, 'evening', date, draft.stop, runs.campusId);
  const openReturnRuns = returnRuns.filter((option) => option.run.id === saved?.evening_run_id || returnOpen(date, now, cutoffs, null, option.time));
  const runName = (id: string | null | undefined) => runs.runs.find((run) => run.id === id)?.name;
  // Booked on a run that no longer goes that day or no longer serves this stop.
  const lost = (['morning', 'evening'] as const).filter((leg) => {
    const id = leg === 'morning' ? saved?.morning_run_id : saved?.evening_run_id;
    return Boolean(id && runs.runs.length && !runOptions(runs.runs, leg, date, saved?.pickup_point_id ?? defaultStop, runs.campusId).some((option) => option.run.id === id));
  });
  const changeStop = (stop: string) => {
    const keep = (leg: 'morning' | 'evening', run: string, time: string) => {
      if (!run) return { run, time };
      const same = runOptions(runs.runs, leg, date, stop, runs.campusId).find((option) => option.run.id === run);
      return same ? { run, time: same.time } : { run: '', time: '' };
    };
    const pickup = keep('morning', draft.pickupRun, draft.pickup);
    const dropoff = keep('evening', draft.returnRun, draft.dropoff);
    set({ stop, pickup: pickup.time, pickupRun: pickup.run, dropoff: dropoff.time, returnRun: dropoff.run });
  };

  // A tap on a day without a ride opens its form (once per tap, not on later changes).
  const [seenJump, setSeenJump] = useState(jump);
  if (jump !== seenJump) {
    setSeenJump(jump);
    if (jump && !holiday && !saved && canPickup) setAdding(true);
  }
  useEffect(() => {
    if (jump) row.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [jump]);

  const dirty = saved
    ? draft.stop !== (saved.pickup_point_id ?? defaultStop) || draft.pickup !== saved.arrival_time || draft.dropoff !== saved.departure_time || draft.pickupRun !== (saved.morning_run_id ?? '') || draft.returnRun !== (saved.evening_run_id ?? '')
    : adding;
  const label = pretty(date);
  const selectClass = `${inputClass} min-h-11 rounded-xl px-3 text-[15px]`;
  const stopName = pickupPoints.find((point) => point.id === draft.stop)?.name ?? saved?.pickup_points?.name ?? '';
  const isToday = date === daysOffToday(now);
  const { day, num, month } = short(date);
  const title = `${isToday ? 'Today' : day} · ${num} ${month}`;
  const canChange = canPickup || canReturn;
  const editingNow = !holiday && (adding || open) && canChange;
  const status = dayStatus(date, now, cutoffs, Boolean(saved), saved?.departure_time);

  const save = async () => {
    if (!draft.stop || !draft.pickup || !draft.dropoff) {
      setError(morningRuns.length || returnRuns.length ? 'Choose your stop, your pickup and your return.' : 'Choose your stop and both times.');
      return;
    }
    if (saved && draft.dropoff !== saved.departure_time && !returnOpen(date, now, cutoffs, saved.departure_time, draft.dropoff)) {
      setError('That return time has closed for today.');
      return;
    }
    setSaving(true);
    setError('');
    // A run sets its own time; a plain time lets go of the run picked before.
    const morning = draft.pickupRun ? { morning_run_id: draft.pickupRun } : { morning_departure: draft.pickup, ...(saved?.morning_run_id ? { morning_run_id: null } : {}) };
    const evening = draft.returnRun ? { evening_run_id: draft.returnRun } : { evening_departure: draft.dropoff, ...(saved?.evening_run_id ? { evening_run_id: null } : {}) };
    const fields = { pickup_point_id: draft.stop, ...morning, ...evening };
    const key = { student_id: studentId, week_start: weekStart, day_of_week: weekdayOf(date) };
    let result: { data: unknown; error: { message: string } | null } = { data: null, error: null };
    if (!demo) {
      if (saved) {
        // Send only what changed: the pickup closes the evening before, the return later.
        const newStop = draft.stop !== (saved.pickup_point_id ?? defaultStop);
        const newPickup = draft.pickupRun !== (saved.morning_run_id ?? '') || (!draft.pickupRun && draft.pickup !== saved.arrival_time);
        const newReturn = draft.returnRun !== (saved.evening_run_id ?? '') || (!draft.returnRun && draft.dropoff !== saved.departure_time);
        const patch = { ...(newStop ? { pickup_point_id: draft.stop } : {}), ...(newPickup ? morning : {}), ...(newReturn ? evening : {}) };
        result = await supabase.from('weekly_schedules').update(patch).match(key).select('*, pickup_points(name)').single();
      } else {
        result = await supabase.from('weekly_schedules').insert({ ...key, ...fields }).select('*, pickup_points(name)').single();
      }
    }
    setSaving(false);
    if (result.error) {
      const message = result.error.message;
      setError(
        /does not (run that day|serve your stop|go to your campus)/.test(message)
          ? `${message.replace(/\.$/, '')}. Please pick another run.`
          : /not an available option/.test(message)
          ? 'That time isn’t offered on this day. Please pick another.'
          : /closed/i.test(message)
            ? 'This day has closed for changes. Message the office if it’s urgent.'
            : 'Could not save. Please try again.',
      );
      return;
    }
    const row = result.data
      ? fromScheduleRows([result.data as WeeklyScheduleRow])[0]
      : {
          id: saved?.id ?? `demo-${date}`,
          day_of_week: weekdayOf(date),
          arrival_time: draft.pickup,
          departure_time: draft.dropoff,
          change_count: (saved?.change_count ?? -1) + 1,
          last_changed_at: new Date().toISOString(),
          pickup_point_id: draft.stop,
          pickup_points: { name: stopName },
          morning_run_id: draft.pickupRun || null,
          evening_run_id: draft.returnRun || null,
        };
    onSaved(row);
    setAdding(false);
    setOpen(false);
    say('ok', saved ? `${label} updated` : `${label} added: pickup ${formatTime(draft.pickup)}, return ${formatTime(draft.dropoff)}`);
  };

  const cancel = () => {
    setDraft(initial());
    setAdding(false);
    setOpen(false);
    setError('');
  };
  const from = saved?.pickup_points?.name ?? stopName;
  const to = campus ?? 'Campus';

  return (
    <li ref={row} className={`st-card scroll-mt-24 scroll-mb-28 overflow-hidden ${off && !editingNow ? '!border-yellow-300/30 !bg-[#1b1a17]' : ''}`}>
      {holiday ? (
        <DayLine title={title} text={`No service: ${holiday.reason}`} pill={<Pill tone="locked">Off</Pill>} />
      ) : !saved && !adding ? (
        <div className="flex min-h-[60px] items-center justify-between gap-3 px-4 py-2.5">
          <h3 className="min-w-0 truncate text-[15.5px] font-semibold">
            {title}
            <span className="font-medium text-[var(--st-muted)]"> · No ride</span>
          </h3>
          {canPickup ? (
            <button
              type="button"
              onClick={() => setAdding(true)}
              aria-label={`Add a ride on ${label}`}
              className="st-press min-h-10 shrink-0 rounded-xl border border-yellow-300/40 px-3.5 text-sm font-semibold text-[var(--st-gold-text)]"
            >
              Add ride
            </button>
          ) : (
            <Pill tone="locked">Closed</Pill>
          )}
        </div>
      ) : off && !expanded ? (
        <button type="button" onClick={onExpand} aria-expanded="false" className="st-press w-full text-left">
          <DayLine title={title} text={off === 'paused' ? (pausedText ?? 'Paused (no pickup/return)') : 'Not riding'} pill={<Pill tone="partial">{off === 'paused' ? (pausedText ? 'Closed' : 'Seat paused') : 'Seat freed'}</Pill>} />
        </button>
      ) : saved && !expanded && !open ? (
        <button type="button" onClick={onExpand} aria-expanded="false" className="st-press flex w-full items-start justify-between gap-3 px-4 py-3.5 text-left">
          <span className="min-w-0">
            <span className="block text-[15.5px] font-semibold">{title}</span>
            <span className="mt-1 block truncate text-[14px] leading-6 text-[var(--st-muted)]">
              <span className="tabular-nums">{paddedTime(saved.arrival_time)}</span> · {from}
            </span>
            <span className="block truncate text-[14px] leading-6 text-[var(--st-muted)]">
              <span className="tabular-nums">{paddedTime(saved.departure_time)}</span> · {to}
            </span>
          </span>
          <Pill tone="locked">Booked</Pill>
        </button>
      ) : (
        <>
          <div className="flex min-h-[54px] items-center justify-between gap-3 border-b border-[var(--st-line)] bg-white/[0.035] px-4 py-2.5">
            <h3 className="shrink-0 text-[15.5px] font-semibold">{title}</h3>
            {off ? <Pill tone="partial">{off === 'paused' ? 'Seat paused' : 'Not riding'}</Pill> : <Pill tone={status.tone}>{status.text}</Pill>}
          </div>
          {saved && (
            <ol className={`px-4 pb-1 pt-4 ${off ? 'opacity-55' : ''}`}>
              <TimelineStop time={saved.arrival_time} place={from} label={runName(saved.morning_run_id) ? `Morning pickup · ${runName(saved.morning_run_id)}` : 'Morning pickup'} line struck={Boolean(off)} />
              <TimelineStop time={saved.departure_time} place={to} label={runName(saved.evening_run_id) ? `Campus return · ${runName(saved.evening_run_id)}` : 'Campus return'} struck={Boolean(off)} />
            </ol>
          )}
          {saved && !open && (
            <div className="px-4 pb-4 pt-1">
              {lost.length > 0 && !off && (
                <p role="status" className="mb-3 rounded-xl bg-[var(--st-gold-soft)] px-3.5 py-2.5 text-[13.5px] leading-5 text-[var(--st-gold-text)]">
                  {lost.map((leg) => runName(leg === 'morning' ? saved.morning_run_id : saved.evening_run_id) ?? 'Your run').join(' and ')} changed and no longer takes you from this stop. {canChange ? 'Please pick another.' : 'The office will move you.'}
                </p>
              )}
              {canChange ? (
                <button
                  type="button"
                  onClick={() => {
                    setDraft(initial());
                    setOpen(true);
                  }}
                  aria-label={`Change ${label}`}
                  className="st-press flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-[var(--st-line-strong)] bg-[var(--st-raised)] text-[15px] font-semibold text-[var(--st-gold-text)]"
                >
                  <Glyph name="edit" size={18} /> {canPickup ? 'Edit time' : 'Edit return'}
                </button>
              ) : (
                <p className="pb-1 text-sm text-[var(--st-muted)]">Times for this day have closed.</p>
              )}
            </div>
          )}
        </>
      )}
      {editingNow && (
        <div className="st-rise m-4 mt-3 grid grid-cols-2 gap-2 rounded-xl border border-[var(--st-line)] bg-[var(--st-raised)] p-3">
          {canPickup ? (
            <label className="col-span-2 text-xs font-semibold text-[var(--st-muted)]">
              Stop
              <select value={draft.stop} onChange={(event) => changeStop(event.target.value)} className={`${selectClass} mt-1`}>
                <option value="">Choose…</option>
                {pickupPoints.filter((point) => shownStop(point) || point.id === draft.stop).map((point) => (
                  <option key={point.id} value={point.id}>
                    {point.name}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <p className="col-span-2 text-xs text-[var(--st-muted)]">Pickup has closed for this day. You can still change the return.</p>
          )}
          {canPickup && morningRuns.length > 0 && (
            <RunSelect
              leg="morning"
              options={morningRuns}
              campusId={runs.campusId}
              value={draft.pickupRun}
              plain={saved && !saved.morning_run_id ? saved.arrival_time : null}
              onChange={(run, time) => set({ pickupRun: run, pickup: time })}
              className={selectClass}
            />
          )}
          {canPickup && morningRuns.length === 0 && (
            <label className="text-xs font-semibold text-[var(--st-muted)]">
              Pickup
              <TimeSelect id={`pickup-${date}`} value={draft.pickup} onChange={(value) => set({ pickup: value, pickupRun: '' })} options={withCurrent(arrivals, timeOptions.arrival, saved?.arrival_time)} placeholder="Time…" className={`${selectClass} mt-1`} />
            </label>
          )}
          {canReturn && returnRuns.length > 0 ? (
            <RunSelect
              leg="evening"
              options={openReturnRuns}
              campusId={runs.campusId}
              value={draft.returnRun}
              plain={saved && !saved.evening_run_id ? saved.departure_time : null}
              onChange={(run, time) => set({ returnRun: run, dropoff: time })}
              className={selectClass}
            />
          ) : (
          <label className={`text-xs font-semibold text-[var(--st-muted)] ${canPickup && morningRuns.length === 0 ? '' : 'col-span-2'}`}>
            Return
            {canReturn ? (
              <TimeSelect
                id={`return-${date}`}
                value={draft.dropoff}
                onChange={(value) => set({ dropoff: value, returnRun: '' })}
                options={withCurrent(returns, timeOptions.departure, saved?.departure_time)}
                placeholder="Time…"
                className={`${selectClass} mt-1`}
              />
            ) : (
              <span className="mt-1 block text-sm tabular-nums text-zinc-200">{formatTime(draft.dropoff)} (closed)</span>
            )}
          </label>
          )}
          {error && (
            <div className="col-span-2">
              <Notice tone="error">{error}</Notice>
            </div>
          )}
          <div className="col-span-2 mt-1 flex gap-2">
            <PrimaryButton onClick={() => void save()} disabled={saving || !dirty} busy={saving} className="flex-1">
              {saving ? 'Saving…' : saved ? 'Save changes' : 'Add this ride'}
            </PrimaryButton>
            <GhostButton onClick={cancel}>Cancel</GhostButton>
          </div>
        </div>
      )}
    </li>
  );
}

/**
 * One ride's runs, with this rider's own time on each. Morning runs also say
 * when they reach the campus, to match the day's first class.
 */
function RunSelect({ leg, options, campusId, value, plain, onChange, className }: { leg: 'morning' | 'evening'; options: RunOption[]; campusId: string | null; value: string; /** A time booked before runs: it stays until the rider picks a run. */ plain: string | null; onChange: (run: string, time: string) => void; className: string }) {
  const morning = leg === 'morning';
  const chosen = options.find((option) => option.run.id === value);
  const reaches = (option: RunOption) => (morning ? hhmm(option.run.stops.find((stop) => stop.kind === 'campus' && stop.placeId === campusId)?.time) : null);
  return (
    <label className="col-span-2 text-xs font-semibold text-[var(--st-muted)]">
      {morning ? 'Pickup' : 'Return'}
      <select
        value={chosen ? value : !value && plain ? 'plain' : ''}
        onChange={(event) => {
          const option = options.find((item) => item.run.id === event.target.value);
          onChange(option?.run.id ?? '', option?.time ?? (event.target.value === 'plain' ? (plain ?? '') : ''));
        }}
        className={`${className} mt-1`}
      >
        <option value="">{options.length ? 'Choose a run…' : 'All runs have closed'}</option>
        {plain && <option value="plain">{formatTime(plain)} · your time now</option>}
        {options.map((option) => (
          <option key={option.run.id} value={option.run.id}>
            {formatTime(option.time)} · {reaches(option) ? `campus ${formatTime(reaches(option)!)} · ` : ''}
            {option.run.name}
          </option>
        ))}
      </select>
      {chosen && <span className="mt-1.5 block font-medium">{morning ? `Be at your stop by ${formatTime(chosen.time)}.${reaches(chosen) ? ` Reaches your campus about ${formatTime(reaches(chosen)!)}.` : ''}` : `Be at the campus gate by ${formatTime(chosen.time)}.`}</span>}
    </label>
  );
}

const daysOffToday = (now: string) => now.slice(0, 10);

const PILL_TONE: Record<DayStatus['tone'], string> = {
  open: 'bg-emerald-400/[0.14] text-[var(--st-good)]',
  partial: 'bg-yellow-300/[0.16] text-[var(--st-gold-text)]',
  locked: 'bg-white/[0.07] text-zinc-300',
};

function Pill({ tone, children }: { tone: DayStatus['tone']; children: ReactNode }) {
  return <span className={`inline-flex min-h-7 min-w-0 shrink items-center rounded-lg px-2.5 text-[13px] font-medium leading-tight ${PILL_TONE[tone]}`}>{children}</span>;
}

/** A day with nothing to show but why: "Thu · 17 Dec · Paused (no pickup/return)". */
function DayLine({ title, text, pill }: { title: string; text: string; pill: ReactNode }) {
  return (
    <div className="flex min-h-[60px] items-center justify-between gap-3 px-4 py-3">
      <p className="min-w-0 text-[15.5px] font-semibold leading-snug">
        {title}
        <span className="font-medium text-[var(--st-muted)]"> · {text}</span>
      </p>
      <span className="shrink-0">{pill}</span>
    </div>
  );
}

/** One end of the day: a ringed dot on the gold line, the time and the place. */
function TimelineStop({ time, place, label, line = false, struck }: { time: string; place: string; label: string; line?: boolean; struck: boolean }) {
  return (
    <li className="relative pb-4 pl-9">
      {line && <span aria-hidden="true" className="absolute bottom-[-5px] left-[9px] top-5 w-0.5 bg-[var(--st-gold)]" />}
      <span aria-hidden="true" className="absolute left-0 top-0.5 grid h-5 w-5 place-items-center rounded-full border-2 border-[var(--st-gold)]">
        <span className="h-2.5 w-2.5 rounded-full bg-[var(--st-gold)]" />
      </span>
      <p className={`truncate text-[16px] font-semibold leading-6 ${struck ? 'line-through' : ''}`}>
        <span className="tabular-nums text-[var(--st-gold)]">{time ? paddedTime(time) : '—'}</span> · {place}
      </p>
      <p className="text-[13.5px] text-[var(--st-muted)]">{label}</p>
    </li>
  );
}

/** Keep the student's current return in the list even after it has closed, so the select shows it. */
function withCurrent(open: TimeOption[], all: TimeOption[], current: string | undefined) {
  if (!current || open.some((option) => option.time_value.slice(0, 5) === current)) return open;
  const option = all.find((item) => item.time_value.slice(0, 5) === current);
  return option ? [option, ...open] : open;
}

/* ---------------------------------------------------------------- days off */

const officePause = (pause: SeatPause | null) =>
  pause?.office_hold === 'start' ? 'Your rides haven’t started yet' : pause?.office_hold === 'fee' ? 'Paused by the office until the fee is paid' : null;

/** "Taking days off?": skip single days, pause the seat for longer, copy this week. */
function DaysOffCard({ daysOff, holidays, copyWeek, say }: { daysOff: DaysOff; holidays: Holiday[]; copyWeek: CopyWeek | null; say: Say }) {
  const canCopy = copyWeek && copyWeek.count > 0;
  if (!daysOff.skipsReady && !daysOff.pausesReady && !canCopy) return null;
  return (
    <section aria-labelledby="days-off-title" className="st-card st-rise-2 p-4 pt-[18px]">
      <h2 id="days-off-title" className="text-[16px] font-semibold">Taking days off?</h2>
      {daysOff.skipsReady && <SkipDays daysOff={daysOff} holidays={holidays} say={say} />}
      {daysOff.pausesReady && <PauseSeat daysOff={daysOff} say={say} />}
      {canCopy && (
        <button
          type="button"
          onClick={() => void copyWeek.copy()}
          disabled={copyWeek.copying}
          className="st-press mt-3 flex min-h-12 w-full items-center justify-center gap-2.5 rounded-xl border border-[var(--st-line-strong)] text-[15px] font-semibold text-zinc-200 disabled:opacity-60"
        >
          {copyWeek.copying ? 'Copying…' : 'Copy this week to next'}
          {!copyWeek.copying && <Icon name="arrow-right" size={18} />}
        </button>
      )}
    </section>
  );
}

function SkipDays({ daysOff, holidays, say }: { daysOff: DaysOff; holidays: Holiday[]; say: Say }) {
  const [busy, setBusy] = useState<string | null>(null);
  const holidayOn = new Map(holidays.map((holiday) => [holiday.date, holiday.reason]));
  const [now] = useState(() => getPakistanTime());
  const days = skipWindow(daysOff.today, now, daysOff.cutoff);

  const toggle = async (date: string) => {
    setBusy(date);
    const skipping = !daysOff.skips.has(date);
    const result = await daysOff.toggleSkip(date);
    setBusy(null);
    if (!result.ok) {
      say('error', result.error);
      return;
    }
    say(skipping ? 'warn' : 'ok', skipping ? `Not riding on ${pretty(date)}. Your seat is freed.` : `Riding on ${pretty(date)} again.`, () => void daysOff.toggleSkip(date));
  };

  return (
    <>
      <p className="mt-0.5 text-[13.5px] leading-5 text-[var(--st-muted)]">Tap a day so the van doesn&apos;t wait. Tomorrow closes at {formatClock(daysOff.cutoff)}.</p>
      <ul aria-label="Next two weeks" className="-mx-4 mt-3 flex snap-x scroll-px-4 gap-2 overflow-x-auto px-4 pb-1">
        {days.map(({ date, locked }) => {
          const { day, num, month } = short(date);
          const holiday = holidayOn.get(date);
          const paused = daysOff.pausedOn(date);
          const skipped = daysOff.skips.has(date);
          return (
            <li key={date} className="shrink-0 snap-start">
              <button
                type="button"
                aria-pressed={skipped}
                aria-label={`${day} ${num} ${month}: ${holiday ? `no service, ${holiday}` : paused ? 'seat paused' : skipped ? 'not riding' : 'riding'}`}
                disabled={Boolean(holiday) || Boolean(paused) || locked || busy === date}
                onClick={() => void toggle(date)}
                className={`st-press flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-[14.5px] font-medium disabled:cursor-not-allowed ${
                  holiday || paused
                    ? 'border-sky-300/20 bg-[var(--st-info-soft)] text-[var(--st-info-text)]'
                    : skipped
                      ? 'border-zinc-400/50 bg-[#2b3442] text-white'
                      : 'border-[var(--st-line-strong)] text-zinc-300 hover:border-yellow-300/30'
                } ${locked && !skipped ? 'opacity-45' : ''}`}
              >
                {skipped && <Glyph name="close" size={13} />}
                <span className={skipped ? 'line-through decoration-1' : ''}>
                  {day} <span className="tabular-nums">{num}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </>
  );
}

function PauseSeat({ daysOff, say }: { daysOff: DaysOff; say: Say }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  const stop = async (pause: SeatPause) => {
    setBusy(pause.id);
    const started = pause.start_date < daysOff.earliest;
    const result = await daysOff.stopPause(pause);
    setBusy(null);
    if (!result.ok) say('error', result.error);
    else say('ok', started ? `Welcome back! You ride again from ${pretty(daysOff.earliest)}.` : 'Pause cancelled');
  };

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="st-press mt-3 flex min-h-12 w-full items-center gap-2.5 rounded-xl border border-[var(--st-line-strong)] px-3.5 text-left text-[15px] font-semibold text-zinc-200">
        <Icon name="calendar" size={18} className="shrink-0 text-[var(--st-gold)]" />
        <span className="min-w-0 flex-1">Pause seat for exams or a break</span>
        <Glyph name="chevron" size={16} className="shrink-0 text-[var(--st-muted)]" />
      </button>
      {daysOff.pauses.length > 0 && (
        <ul aria-label="Your pauses" className="mt-2 grid gap-2">
          {daysOff.pauses.map((pause) => {
            const started = pause.start_date < daysOff.earliest;
            return (
              <li key={pause.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-yellow-300/25 bg-[var(--st-gold-soft)] px-3.5 py-3">
                <Glyph name="pause" size={18} className="text-[var(--st-gold-text)]" />
                <div className="min-w-0 flex-1">
                  <p className="text-[15px] font-semibold">
                    {pretty(pause.start_date)} – {pretty(pause.end_date)}
                  </p>
                  <p className="text-xs text-zinc-300">
                    {daysBetween(pause.start_date, pause.end_date)} days{pause.reason ? ` · ${pause.reason}` : ''}
                  </p>
                </div>
                {!pause.office_hold && (!started || pause.end_date >= daysOff.earliest) && (
                  <button
                    type="button"
                    onClick={() => void stop(pause)}
                    disabled={busy === pause.id}
                    className="st-press min-h-10 rounded-xl border border-[var(--st-line-strong)] px-3 text-sm font-semibold disabled:opacity-50"
                  >
                    {started ? "I'm back early" : 'Cancel'}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {open && <PauseSheet daysOff={daysOff} onClose={() => setOpen(false)} say={say} />}
    </>
  );
}

function PauseSheet({ daysOff, onClose, say }: { daysOff: DaysOff; onClose: () => void; say: Say }) {
  const [start, setStart] = useState(daysOff.earliest);
  const [end, setEnd] = useState(addDays(daysOff.earliest, 6));
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const length = end >= start ? daysBetween(start, end) : 0;

  const save = async () => {
    if (length < 1) {
      setError('The last day must be on or after the first day.');
      return;
    }
    if (length > 121) {
      setError('A pause can be up to four months. Message the office for longer breaks.');
      return;
    }
    setSaving(true);
    setError('');
    const result = await daysOff.addPause(start, end, reason);
    setSaving(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    say('ok', `Seat paused ${pretty(start)} – ${pretty(end)}`);
    onClose();
  };

  return (
    <Sheet title="Pause my seat" subtitle="You won't be planned on these days. Your seat stays yours." onClose={onClose}>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
        <div className="grid grid-cols-2 gap-3">
          <label className="text-sm font-semibold text-zinc-300">
            First day away
            <input type="date" min={daysOff.earliest} value={start} onChange={(event) => event.target.value && setStart(event.target.value)} className={`${inputClass} mt-2`} />
          </label>
          <label className="text-sm font-semibold text-zinc-300">
            Last day away
            <input type="date" min={start} value={end} onChange={(event) => event.target.value && setEnd(event.target.value)} className={`${inputClass} mt-2`} />
          </label>
        </div>
        <p className="text-sm text-[var(--st-muted)]" aria-live="polite">
          {length > 0 ? `${length} day${length === 1 ? '' : 's'} · back on ${pretty(addDays(end, 1))}` : 'Choose your dates'}
        </p>
        <label className="text-sm font-semibold text-zinc-300">
          Reason <span className="font-normal text-[var(--st-muted)]">(optional)</span>
          <input value={reason} maxLength={300} onChange={(event) => setReason(event.target.value)} placeholder="Winter break, exams…" className={`${inputClass} mt-2`} />
        </label>
        <p className="rounded-2xl bg-white/[0.03] px-4 py-3 text-xs leading-5 text-[var(--st-muted)]">
          A pause doesn&apos;t change your monthly fee. For long breaks, message the office about fees.
        </p>
        {error && <Notice tone="error">{error}</Notice>}
        <PrimaryButton onClick={() => void save()} disabled={saving} busy={saving}>
          {saving ? 'Saving…' : 'Pause my seat'}
        </PrimaryButton>
      </div>
    </Sheet>
  );
}

/* ---------------------------------------------------------------- class days */

function ClassDays({ initial, onSave }: { initial: string[]; onSave: (days: string[]) => Promise<boolean> }) {
  const [days, setDays] = useState(initial);
  const [saving, setSaving] = useState(false);
  const changed = days.slice().sort().join() !== initial.slice().sort().join();

  return (
    <section aria-labelledby="class-days-title" className="st-card st-rise-2 p-5 sm:p-6">
      <CardHead
        id="class-days-title"
        title="Class days"
        hint={days.length ? 'Helps us plan vans around your timetable.' : 'Tap the days you have classes. It helps us plan vans around your timetable.'}
      />
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-6 lg:grid-cols-3">
        {DAYS.map((day) => {
          const on = days.includes(day);
          return (
            <button
              key={day}
              type="button"
              aria-pressed={on}
              onClick={() => setDays((list) => (on ? list.filter((item) => item !== day) : [...list, day]))}
              className={`st-press flex min-h-12 items-center justify-center gap-1.5 rounded-xl border text-sm font-semibold ${on ? 'border-[var(--st-gold)] bg-[var(--st-gold-soft)] text-[var(--st-gold-text)]' : 'border-[var(--st-line-strong)] text-zinc-300'}`}
            >
              {on && <Icon name="check" size={15} />}
              {day.slice(0, 3)}
            </button>
          );
        })}
      </div>
      {changed && (
        <PrimaryButton
          className="st-rise mt-4"
          busy={saving}
          disabled={saving}
          onClick={async () => {
            setSaving(true);
            await onSave(days);
            setSaving(false);
          }}
        >
          {saving ? 'Saving…' : 'Save class days'}
        </PrimaryButton>
      )}
    </section>
  );
}
