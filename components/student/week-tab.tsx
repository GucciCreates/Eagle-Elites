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
import { DAYS, formatTime, fromScheduleRows, getNextWeekStart, type Holiday, type PickupPoint, type WeeklySchedule, type WeeklyScheduleRow } from '@/lib/dashboard/student';
import type { TimeOption } from '@/lib/time-options';
import { daysBetween } from '@/lib/student/trip-live';
import { skipWindow } from '@/lib/student/days-off';
import { copyableDays } from '@/lib/student/copy-week';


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

export default function WeekTab({
  supabase,
  demo,
  studentId,
  thisWeek,
  nextWeek,
  onThisWeek,
  onNextWeek,
  pickupPoints,
  timeOptions,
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
  thisWeek: WeeklySchedule[];
  nextWeek: WeeklySchedule[];
  onThisWeek: (rows: WeeklySchedule[]) => void;
  onNextWeek: (rows: WeeklySchedule[]) => void;
  pickupPoints: PickupPoint[];
  timeOptions: { arrival: TimeOption[]; departure: TimeOption[] };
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
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-2 lg:items-start lg:gap-5">
      <h1 className="sr-only">My week</h1>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
        <MyRides
          supabase={supabase}
          demo={demo}
          studentId={studentId}
          thisWeek={thisWeek}
          nextWeek={nextWeek}
          onThisWeek={onThisWeek}
          onNextWeek={onNextWeek}
          pickupPoints={pickupPoints}
          timeOptions={timeOptions}
          daysOff={daysOff}
          holidays={holidays}
          focus={changeOpen}
          onFocused={focused}
          addDate={addDate}
          onAddShown={onAddShown}
          say={say}
        />
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
        {(daysOff.skipsReady || daysOff.pausesReady) && (
          <div className="st-card st-rise-2 divide-y divide-[var(--st-line)] px-5 sm:px-6">
            {daysOff.skipsReady && <NotRiding daysOff={daysOff} holidays={holidays} say={say} />}
            {daysOff.pausesReady && <PauseSeat daysOff={daysOff} say={say} />}
          </div>
        )}
        <ClassDays initial={classDays} onSave={onClassDays} />
        {extra}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- my rides */

type Week = 'this' | 'next';
type DayDraft = { stop: string; pickup: string; dropoff: string };

/**
 * My rides: for each day, pick a pickup and a return time from the office's
 * list (no pick = no ride). Change them as often as you like until the
 * cutoffs: pickup the evening before, return on the morning of the day.
 */
function MyRides({
  supabase,
  demo,
  studentId,
  thisWeek,
  nextWeek,
  onThisWeek,
  onNextWeek,
  pickupPoints,
  timeOptions,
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
  thisWeek: WeeklySchedule[];
  nextWeek: WeeklySchedule[];
  onThisWeek: (rows: WeeklySchedule[]) => void;
  onNextWeek: (rows: WeeklySchedule[]) => void;
  pickupPoints: PickupPoint[];
  timeOptions: { arrival: TimeOption[]; departure: TimeOption[] };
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
  const now = `${getPakistanDate()} ${getPakistanTime()}`;
  const weekStarts: Record<Week, string> = { this: getPakistanWeekStart(0), next: getNextWeekStart() };
  const datesOf = (week: Week) => DAYS.map((day) => getPakistanDateForWeekday(weekStarts[week], day)).filter((date) => date >= today);
  // Show next week once nothing this week can still be changed.
  const thisWeekOpen = datesOf('this').some((date) => pickupOpen(date, now, cutoffs) || returnOpen(date, now, cutoffs, rowFor(thisWeek, date)?.departure_time));
  const [week, setWeek] = useState<Week>(() =>
    addDate ? (datesOf('this').includes(addDate) ? 'this' : 'next') : thisWeekOpen ? 'this' : 'next',
  );
  const section = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!focus) return;
    section.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    section.current?.focus({ preventScroll: true });
    onFocused();
  }, [focus, onFocused]);

  const list = week === 'this' ? thisWeek : nextWeek;
  const setList = week === 'this' ? onThisWeek : onNextWeek;
  const defaultStop = [...thisWeek, ...nextWeek].find((row) => row.pickup_point_id)?.pickup_point_id ?? pickupPoints[0]?.id ?? '';
  const dates = datesOf(week);
  const serviceDays = dates.filter((date) => !holidays.some((holiday) => holiday.date === date));
  const booked = serviceDays.filter((date) => rowFor(list, date)).length;
  const sameTime = (options: TimeOption[], date: string, time: string) => onWeekday(options, date).some((option) => option.time_value.slice(0, 5) === time.slice(0, 5));
  const plan =
    week === 'next' && thisWeek.length > 0
      ? copyableDays({
          source: thisWeek,
          target: nextWeek,
          dates,
          isHoliday: (date) => holidays.some((holiday) => holiday.date === date),
          isOff: (date) => Boolean(daysOff.pausedOn(date)) || daysOff.skips.has(date),
          isOpen: (date) => pickupOpen(date, now, cutoffs),
          offers: (date, pickup, dropoff) => sameTime(timeOptions.arrival, date, pickup) && sameTime(timeOptions.departure, date, dropoff),
        })
      : null;
  const [copying, setCopying] = useState(false);
  // A tapped day pill: scroll to that day and open it (n changes on every tap).
  const [jump, setJump] = useState<{ date: string; n: number } | null>(null);
  const dayName = (date: string) => short(date).day;

  /** "Same as this week": books next week's open days with this week's times. */
  const copyWeek = async () => {
    if (!plan?.copy.length) return;
    setCopying(true);
    const saved = await Promise.all(
      plan.copy.map(async ({ date, ride }) => {
        if (demo) return { ...ride, id: `demo-${date}`, change_count: 0, last_changed_at: new Date().toISOString() };
        const { data, error } = await supabase
          .from('weekly_schedules')
          .insert({
            student_id: studentId,
            week_start: weekStarts.next,
            day_of_week: weekdayOf(date),
            pickup_point_id: ride.pickup_point_id ?? defaultStop,
            morning_departure: ride.arrival_time,
            evening_departure: ride.departure_time,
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
  };

  const range = (value: Week) => {
    const days = DAYS.map((day) => getPakistanDateForWeekday(weekStarts[value], day));
    const first = short(days[0]);
    const last = short(days[days.length - 1]);
    return first.month === last.month ? `${first.num}–${last.num} ${last.month}` : `${first.num} ${first.month} – ${last.num} ${last.month}`;
  };

  return (
    <section ref={section} tabIndex={-1} aria-labelledby="my-rides-title" className="st-card st-rise p-5 sm:p-6 outline-none">
      <CardHead id="my-rides-title" title="My rides" hint="Pick a pickup and a return time for each day you ride. No times, no seat." />
      <div role="group" aria-label="Which week" className="mb-4 grid grid-cols-2 gap-1 rounded-2xl bg-[var(--st-raised)] p-1">
        {(['this', 'next'] as const).map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={week === value}
            onClick={() => setWeek(value)}
            className={`st-press flex min-h-12 flex-col items-center justify-center rounded-xl leading-tight ${week === value ? 'bg-[var(--st-gold)] text-[#06080c]' : 'text-[var(--st-muted)]'}`}
          >
            <span className="text-[15px] font-semibold">{value === 'this' ? 'This week' : 'Next week'}</span>
            <span aria-hidden="true" className={`text-[11px] font-medium ${week === value ? 'text-[#06080c]/70' : ''}`}>
              {range(value)}
            </span>
          </button>
        ))}
      </div>
      {serviceDays.length > 0 && (
        <p className="mb-2 text-sm text-zinc-300">
          <span className="font-semibold text-white">{booked}</span> of {serviceDays.length} {serviceDays.length === 1 ? 'day' : 'days'} booked
        </p>
      )}
      {dates.length > 0 && (
        <ol aria-label="Jump to a day" className="-mx-1 mb-4 flex gap-1.5 overflow-x-auto px-1 py-1">
          {DAYS.map((day) => getPakistanDateForWeekday(weekStarts[week], day)).map((date) => {
            const past = date < today;
            const holiday = holidays.find((item) => item.date === date);
            const ride = rowFor(list, date);
            const off = Boolean(daysOff.pausedOn(date)) || daysOff.skips.has(date);
            const parts = short(date);
            const isToday = date === today;
            const state = holiday ? 'No service' : !ride ? 'No ride' : off ? 'Not riding' : `Pickup ${formatTime(ride.arrival_time)}`;
            return (
              <li key={date} className="min-w-[2.75rem] max-w-[4rem] flex-1">
                <button
                  type="button"
                  disabled={past}
                  onClick={() => setJump((current) => ({ date, n: (current?.n ?? 0) + 1 }))}
                  aria-label={`${isToday ? 'Today, ' : ''}${pretty(date)}: ${past ? 'past' : state}`}
                  className={`st-press flex min-h-[4.5rem] w-full flex-col items-center justify-center gap-0.5 rounded-2xl border leading-none disabled:opacity-35 ${
                    holiday
                      ? 'border-transparent bg-white/[0.03] text-[var(--st-muted)]'
                      : ride && !off
                        ? 'border-transparent bg-[var(--st-gold)] text-[#06080c]'
                        : ride
                          ? 'border-[var(--st-gold)]/40 bg-[var(--st-gold-soft)] text-[var(--st-gold-text)]'
                          : 'border-dashed border-[var(--st-line-strong)] text-zinc-300'
                  } ${isToday ? 'ring-2 ring-white/70 ring-offset-2 ring-offset-[var(--st-card)]' : ''}`}
                >
                  <span className="text-[10px] font-bold uppercase tracking-wider">{isToday ? 'Today' : parts.day}</span>
                  <span className={`text-lg font-bold tabular-nums ${holiday || off ? 'line-through decoration-2' : ''}`}>{parts.num}</span>
                  <span className="text-[10px] font-semibold tabular-nums opacity-80">
                    {holiday ? 'Off' : ride ? (off ? 'Skip' : formatTime(ride.arrival_time).replace(/\s?[AP]M$/i, '')) : '+'}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      )}
      {plan && plan.copy.length > 0 && (
        <button
          type="button"
          onClick={() => void copyWeek()}
          disabled={copying}
          className="st-press mb-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border border-[var(--st-gold)]/40 bg-[var(--st-gold-soft)] px-4 text-[15px] font-semibold text-[var(--st-gold-text)] disabled:opacity-60"
        >
          <Icon name="calendar" size={18} />
          {copying ? 'Copying…' : `Same as this week · ${plan.copy.length} ${plan.copy.length === 1 ? 'day' : 'days'}`}
        </button>
      )}
      {dates.length === 0 ? (
        <p className="rounded-2xl bg-white/[0.03] px-4 py-3 text-sm text-[var(--st-muted)]">No more ride days this week.</p>
      ) : (
        <ul className="grid gap-2">
          {dates.map((date) => (
            <DayRow
              key={`${week}-${date}`}
              supabase={supabase}
              demo={demo}
              studentId={studentId}
              weekStart={weekStarts[week]}
              date={date}
              now={now}
              cutoffs={cutoffs}
              saved={rowFor(list, date)}
              onSaved={(row) => setList([...list.filter((item) => item.day_of_week !== row.day_of_week), row])}
              defaultStop={defaultStop}
              pickupPoints={pickupPoints}
              timeOptions={timeOptions}
              holiday={holidays.find((holiday) => holiday.date === date) ?? null}
              note={daysOff.pausedOn(date) ? 'Seat paused' : daysOff.skips.has(date) ? 'Not riding' : null}
              autoAdd={date === addDate}
              onAutoAdded={onAddShown}
              jump={jump?.date === date ? jump.n : 0}
              say={say}
            />
          ))}
        </ul>
      )}
      <ul aria-label="When times close" className="mt-4 grid gap-2.5 rounded-2xl bg-[var(--st-raised)] p-3.5 text-xs leading-relaxed text-[var(--st-muted)]">
        <li className="flex gap-2.5">
          <Icon name="sun" size={16} className="mt-px shrink-0 text-[var(--st-gold)]" />
          <span>
            <span className="font-semibold text-zinc-200">Pickup</span> times close at {formatClock(cutoffs.pickup_cutoff)} the day before.
          </span>
        </li>
        <li className="flex gap-2.5">
          <Icon name="home" size={16} className="mt-px shrink-0 text-[var(--st-gold)]" />
          <span>
            <span className="font-semibold text-zinc-200">Return</span> times close at {formatClock(cutoffs.return_cutoff)} on the day ({formatClock(cutoffs.late_return_cutoff)} for returns from{' '}
            {formatClock(cutoffs.late_return_from)}).
          </span>
        </li>
        <li className="flex gap-2.5">
          <Icon name="calendar" size={16} className="mt-px shrink-0 text-[var(--st-gold)]" />
          <span>Can&apos;t make a day you picked? Tap it under Days you won&apos;t ride.</span>
        </li>
      </ul>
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
  pickupPoints,
  timeOptions,
  holiday,
  note,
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
  pickupPoints: PickupPoint[];
  timeOptions: { arrival: TimeOption[]; departure: TimeOption[] };
  holiday: Holiday | null;
  note: string | null;
  /** Open the add form and scroll here (from Home's "Add tomorrow's ride"). */
  autoAdd?: boolean;
  onAutoAdded?: () => void;
  /** Bumped when this day's pill is tapped: scroll here and open it. */
  jump?: number;
  say: Say;
}) {
  const row = useRef<HTMLLIElement>(null);
  const initial = (): DayDraft => ({ stop: saved?.pickup_point_id ?? defaultStop, pickup: saved?.arrival_time ?? '', dropoff: saved?.departure_time ?? '' });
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
  const editing = Boolean(saved) || adding;

  // A new tap on this day's pill opens it (once per tap, not on later changes).
  const [seenJump, setSeenJump] = useState(jump);
  if (jump !== seenJump) {
    setSeenJump(jump);
    if (jump && !holiday) {
      if (saved && (canPickup || canReturn)) setOpen(true);
      else if (!saved && canPickup) setAdding(true);
    }
  }
  useEffect(() => {
    if (jump) row.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [jump]);

  const dirty = saved
    ? draft.stop !== (saved.pickup_point_id ?? defaultStop) || draft.pickup !== saved.arrival_time || draft.dropoff !== saved.departure_time
    : adding;
  const label = pretty(date);
  const selectClass = `${inputClass} min-h-11 rounded-xl px-3 text-[15px]`;
  const stopName = pickupPoints.find((point) => point.id === draft.stop)?.name ?? saved?.pickup_points?.name ?? '';
  const isToday = date === daysOffToday(now);
  const parts = short(date);
  const status = dayStatus(date, now, cutoffs, Boolean(saved), saved?.departure_time);

  const save = async () => {
    if (!draft.stop || !draft.pickup || !draft.dropoff) {
      setError('Choose your stop and both times.');
      return;
    }
    if (saved && draft.dropoff !== saved.departure_time && !returnOpen(date, now, cutoffs, saved.departure_time, draft.dropoff)) {
      setError('That return time has closed for today.');
      return;
    }
    setSaving(true);
    setError('');
    const fields = { pickup_point_id: draft.stop, morning_departure: draft.pickup, evening_departure: draft.dropoff };
    const key = { student_id: studentId, week_start: weekStart, day_of_week: weekdayOf(date) };
    let result: { data: unknown; error: { message: string } | null } = { data: null, error: null };
    if (!demo) {
      if (saved) {
        // Send only what changed: the pickup closes the evening before, the return later.
        const patch: Record<string, string> = {};
        if (draft.stop !== (saved.pickup_point_id ?? defaultStop)) patch.pickup_point_id = draft.stop;
        if (draft.pickup !== saved.arrival_time) patch.morning_departure = draft.pickup;
        if (draft.dropoff !== saved.departure_time) patch.evening_departure = draft.dropoff;
        result = await supabase.from('weekly_schedules').update(patch).match(key).select('*, pickup_points(name)').single();
      } else {
        result = await supabase.from('weekly_schedules').insert({ ...key, ...fields }).select('*, pickup_points(name)').single();
      }
    }
    setSaving(false);
    if (result.error) {
      const message = result.error.message;
      setError(
        /not an available option/.test(message)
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
        };
    onSaved(row);
    setAdding(false);
    setOpen(false);
    say('ok', saved ? `${label} updated` : `${label} added: pickup ${formatTime(draft.pickup)}, return ${formatTime(draft.dropoff)}`);
  };

  return (
    <li
      ref={row}
      className={`scroll-mt-24 rounded-2xl border p-3 transition-colors ${
        isToday ? 'border-[var(--st-gold)]/40 bg-[var(--st-gold-soft)]' : editing && !holiday ? 'border-[var(--st-line-strong)] bg-white/[0.025]' : 'border-dashed border-[var(--st-line)]'
      }`}
    >
      <div className="flex items-start gap-3">
        <div
          aria-hidden="true"
          className={`flex w-11 shrink-0 flex-col items-center rounded-xl py-1.5 leading-none ${isToday ? 'bg-[var(--st-gold)] text-[#06080c]' : 'bg-[var(--st-raised)] text-zinc-200'}`}
        >
          <span className="text-[10px] font-bold uppercase tracking-wider">{isToday ? 'Today' : parts.day}</span>
          <span className="mt-1 text-lg font-bold tabular-nums">{parts.num}</span>
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="sr-only">{isToday ? `Today, ${label}` : label}</h3>
          {holiday ? (
            <div className="pt-1">
              <p className="text-[15px] font-semibold text-zinc-300">No service</p>
              <p className="text-xs text-[var(--st-muted)]">{holiday.reason}</p>
            </div>
          ) : editing ? (
            <>
              <dl className={`grid grid-cols-2 gap-2 ${note ? 'opacity-50' : ''}`}>
                <TimeCell label="Pickup" value={draft.pickup} closed={!canPickup} struck={Boolean(note)} />
                <TimeCell label="Return" value={draft.dropoff} closed={!canReturn} struck={Boolean(note)} />
              </dl>
              {stopName && (
                <p className="mt-1.5 flex items-center gap-1 truncate text-xs text-[var(--st-muted)]">
                  <Icon name="pin" size={13} className="shrink-0" />
                  <span className="truncate">{stopName}</span>
                </p>
              )}
            </>
          ) : (
            <div className="pt-1">
              <p className={`text-[15px] font-semibold ${canPickup ? 'text-zinc-200' : 'text-[var(--st-muted)]'}`}>No ride</p>
              {canPickup && <p className="text-xs text-[var(--st-muted)]">Pick times to get a seat.</p>}
            </div>
          )}
        </div>
      </div>
      {!holiday && !open && !adding && (
        <div className="mt-2.5 flex min-h-10 items-center justify-between gap-2 border-t border-[var(--st-line)] pt-2.5">
          {note ? <StatusPill status={{ tone: 'locked', text: note }} /> : <StatusPill status={status} />}
          {editing ? (
            (canPickup || canReturn) && (
              <GhostButton onClick={() => setOpen(true)} className="!min-h-10 !px-4 text-sm" aria-label={`Change ${label}`}>
                Change
              </GhostButton>
            )
          ) : (
            canPickup && (
              <GhostButton onClick={() => setAdding(true)} aria-label={`Add a ride on ${label}`} className="!min-h-10 shrink-0 !rounded-xl !border-yellow-300/35 !px-3.5 text-sm !text-[var(--st-gold-text)]">
                Add ride
              </GhostButton>
            )
          )}
        </div>
      )}
      {!holiday && (adding || open) && (canPickup || canReturn) && (
        <div className="st-rise mt-3 grid grid-cols-2 gap-2 rounded-xl bg-[var(--st-raised)] p-3">
          {canPickup ? (
            <label className="col-span-2 text-xs font-semibold text-[var(--st-muted)]">
              Stop
              <select value={draft.stop} onChange={(event) => set({ stop: event.target.value })} className={`${selectClass} mt-1`}>
                <option value="">Choose…</option>
                {pickupPoints.map((point) => (
                  <option key={point.id} value={point.id}>
                    {point.name}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <p className="col-span-2 text-xs text-[var(--st-muted)]">Pickup has closed for this day. You can still change the return.</p>
          )}
          {canPickup && (
            <label className="text-xs font-semibold text-[var(--st-muted)]">
              Pickup
              <TimeSelect id={`pickup-${date}`} value={draft.pickup} onChange={(value) => set({ pickup: value })} options={withCurrent(arrivals, timeOptions.arrival, saved?.arrival_time)} placeholder="Time…" className={`${selectClass} mt-1`} />
            </label>
          )}
          <label className={`text-xs font-semibold text-[var(--st-muted)] ${canPickup ? '' : 'col-span-2'}`}>
            Return
            {canReturn ? (
              <TimeSelect
                id={`return-${date}`}
                value={draft.dropoff}
                onChange={(value) => set({ dropoff: value })}
                options={withCurrent(returns, timeOptions.departure, saved?.departure_time)}
                placeholder="Time…"
                className={`${selectClass} mt-1`}
              />
            ) : (
              <span className="mt-1 block text-sm tabular-nums text-zinc-200">{formatTime(draft.dropoff)} (closed)</span>
            )}
          </label>
          {error && (
            <div className="col-span-2">
              <Notice tone="error">{error}</Notice>
            </div>
          )}
          <div className="col-span-2 mt-1 flex gap-2">
            <PrimaryButton onClick={() => void save()} disabled={saving || !dirty} busy={saving} className="flex-1">
              {saving ? 'Saving…' : saved ? 'Save changes' : 'Add this ride'}
            </PrimaryButton>
            <GhostButton
              onClick={() => {
                setDraft(initial());
                setAdding(false);
                setOpen(false);
                setError('');
              }}
            >
              Cancel
            </GhostButton>
          </div>
        </div>
      )}
    </li>
  );
}

const daysOffToday = (now: string) => now.slice(0, 10);

const STATUS_TONE: Record<DayStatus['tone'], string> = {
  open: 'bg-[var(--st-good-soft)] text-[var(--st-good-text)]',
  partial: 'bg-[var(--st-gold-soft)] text-[var(--st-gold-text)]',
  locked: 'bg-white/[0.05] text-[var(--st-muted)]',
};

function StatusPill({ status }: { status: DayStatus }) {
  return (
    <span className={`inline-flex min-w-0 items-center gap-1.5 truncate rounded-full px-2.5 py-1 text-xs font-semibold ${STATUS_TONE[status.tone]}`}>
      {status.tone !== 'locked' && <Icon name="clock" size={13} className="shrink-0" />}
      <span className="truncate">{status.text}</span>
    </span>
  );
}

/** One labelled time: "Pickup / 7:15 AM". */
function TimeCell({ label, value, closed, struck }: { label: string; value: string; closed: boolean; struck: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-semibold uppercase tracking-wider text-[var(--st-muted)]">{label}</dt>
      <dd className={`text-[17px] font-semibold tabular-nums ${closed ? 'text-zinc-300' : 'text-white'} ${struck ? 'line-through' : ''}`}>{value ? formatTime(value) : '—'}</dd>
    </div>
  );
}


/** Keep the student's current return in the list even after it has closed, so the select shows it. */
function withCurrent(open: TimeOption[], all: TimeOption[], current: string | undefined) {
  if (!current || open.some((option) => option.time_value.slice(0, 5) === current)) return open;
  const option = all.find((item) => item.time_value.slice(0, 5) === current);
  return option ? [option, ...open] : open;
}

/* ---------------------------------------------------------------- not riding */

function NotRiding({ daysOff, holidays, say }: { daysOff: DaysOff; holidays: Holiday[]; say: Say }) {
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
    <section aria-labelledby="not-riding-title" className="py-5">
      <CardHead id="not-riding-title" title="Days you won't ride" hint={`Tap a day so the van doesn't wait. Tomorrow closes at ${formatClock(daysOff.cutoff)}.`} />
      <ul aria-label="Next two weeks" className="-mx-1 flex snap-x gap-2 overflow-x-auto px-1 pb-1">
        {days.map(({ date, locked }) => {
          const { day, num, month } = short(date);
          const holiday = holidayOn.get(date);
          const paused = daysOff.pausedOn(date);
          const skipped = daysOff.skips.has(date);
          const state = holiday ? 'Off' : paused ? 'Paused' : skipped ? 'Not riding' : locked ? 'Locked' : month;
          return (
            <li key={date} className="shrink-0 snap-start">
              <button
                type="button"
                aria-pressed={skipped}
                aria-label={`${day} ${num} ${month}: ${holiday ? `no service, ${holiday}` : paused ? 'seat paused' : skipped ? 'not riding' : 'riding'}`}
                disabled={Boolean(holiday) || Boolean(paused) || locked || busy === date}
                onClick={() => void toggle(date)}
                className={`st-press flex w-[62px] flex-col items-center rounded-2xl border py-2.5 text-center disabled:cursor-not-allowed ${
                  holiday || paused
                    ? 'border-sky-300/15 bg-[var(--st-info-soft)] text-[var(--st-info-text)]'
                    : skipped
                      ? 'border-red-300/40 bg-[var(--st-bad-soft)] text-[var(--st-bad-text)]'
                      : 'border-[var(--st-line-strong)] hover:border-yellow-300/30'
                } ${locked ? 'opacity-45' : ''}`}
              >
                <span className="text-[11px] uppercase tracking-[0.12em] text-[var(--st-muted)]">{day}</span>
                <span className="mt-0.5 text-lg font-bold">{num}</span>
                <span className="text-[10px] font-semibold">{state}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/* ---------------------------------------------------------------- pause */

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
    <section aria-labelledby="pause-title" className="py-4">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <h2 id="pause-title" className="text-[15px] font-semibold">
            Away for longer?
          </h2>
          <p className="text-sm text-[var(--st-muted)]">We keep your seat and skip you on those days.</p>
        </div>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="st-press flex min-h-11 shrink-0 items-center gap-2 rounded-xl border border-[var(--st-line-strong)] px-3 text-sm font-semibold"
        >
          <Glyph name="pause" size={16} /> Pause my seat
        </button>
      </div>
      {daysOff.pauses.length > 0 && (
        <ul className="mt-3 grid gap-2">
          {daysOff.pauses.map((pause) => {
            const started = pause.start_date < daysOff.earliest;
            return (
              <li key={pause.id} className="flex flex-wrap items-center gap-3 rounded-2xl bg-[var(--st-info-soft)] px-4 py-3">
                <Glyph name="pause" size={18} className="text-[var(--st-info-text)]" />
                <div className="min-w-0 flex-1">
                  <p className="text-[15px] font-semibold">
                    {pretty(pause.start_date)} – {pretty(pause.end_date)}
                  </p>
                  <p className="text-xs text-[var(--st-muted)]">
                    {daysBetween(pause.start_date, pause.end_date)} days{pause.reason ? ` · ${pause.reason}` : ''}
                  </p>
                </div>
                {(!started || pause.end_date >= daysOff.earliest) && (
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
    </section>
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
