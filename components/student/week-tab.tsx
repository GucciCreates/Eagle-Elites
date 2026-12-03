'use client';

import { useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import Icon from '@/components/ui/icons';
import TimeSelect from '@/components/time-select';
import { CardHead, Glyph, GhostButton, inputClass, Notice, PrimaryButton, Sheet, Switch } from '@/components/student/ui';
import type { DaysOff, SeatPause } from '@/components/student/use-days-off';
import { addDays, getPakistanDateForWeekday, getPakistanTime } from '@/lib/date/pakistan';
import { formatClock } from '@/lib/settings/operations';
import { canChangeTime, DAYS, formatTime, fromScheduleRows, getNextWeekStart, type Holiday, type PickupPoint, type WeeklySchedule, type WeeklyScheduleRow } from '@/lib/dashboard/student';
import type { TimeOption } from '@/lib/time-options';
import { daysBetween } from '@/lib/student/trip-live';
import { skipWindow } from '@/lib/student/days-off';


type Say = (tone: 'ok' | 'warn' | 'error', text: string, undo?: () => void) => void;
type DayForm = { on: boolean; stop: string; pickup: string; dropoff: string };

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
  schedules,
  onSchedules,
  pickupPoints,
  timeOptions,
  canEditWeek,
  nextWeekRange,
  daysOff,
  holidays,
  classDays,
  onClassDays,
  changeOpen,
  setChangeOpen,
  say,
}: {
  supabase: SupabaseClient;
  demo: boolean;
  studentId: string;
  schedules: WeeklySchedule[];
  onSchedules: (rows: WeeklySchedule[]) => void;
  pickupPoints: PickupPoint[];
  timeOptions: { arrival: TimeOption[]; departure: TimeOption[] };
  /** Next week's plan is set on Sundays. */
  canEditWeek: boolean;
  nextWeekRange: string;
  daysOff: DaysOff;
  holidays: Holiday[];
  classDays: string[];
  onClassDays: (days: string[]) => Promise<boolean>;
  changeOpen: boolean;
  setChangeOpen: (open: boolean) => void;
  say: Say;
}) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-2 lg:items-start lg:gap-5">
      <h1 className="sr-only">My week</h1>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
        <NextWeek
          supabase={supabase}
          demo={demo}
          studentId={studentId}
          schedules={schedules}
          onSchedules={onSchedules}
          pickupPoints={pickupPoints}
          timeOptions={timeOptions}
          canEdit={canEditWeek}
          range={nextWeekRange}
          onChange={() => setChangeOpen(true)}
          say={say}
        />
        <ClassDays initial={classDays} onSave={onClassDays} />
      </div>
      <div className="order-first grid grid-cols-[minmax(0,1fr)] gap-4 lg:order-none">
        {daysOff.skipsReady && <NotRiding daysOff={daysOff} holidays={holidays} say={say} />}
        {daysOff.pausesReady && <PauseSeat daysOff={daysOff} say={say} />}
      </div>

      {changeOpen && (
        <ChangeTime
          supabase={supabase}
          demo={demo}
          studentId={studentId}
          schedules={schedules}
          onSchedules={onSchedules}
          timeOptions={timeOptions}
          onClose={() => setChangeOpen(false)}
          say={say}
        />
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- next week */

function NextWeek({
  supabase,
  demo,
  studentId,
  schedules,
  onSchedules,
  pickupPoints,
  timeOptions,
  canEdit,
  range,
  onChange,
  say,
}: {
  supabase: SupabaseClient;
  demo: boolean;
  studentId: string;
  schedules: WeeklySchedule[];
  onSchedules: (rows: WeeklySchedule[]) => void;
  pickupPoints: PickupPoint[];
  timeOptions: { arrival: TimeOption[]; departure: TimeOption[] };
  canEdit: boolean;
  range: string;
  onChange: () => void;
  say: Say;
}) {
  const saved = new Map(schedules.map((row) => [row.day_of_week, row]));
  const defaultStop = schedules[0]?.pickup_point_id ?? pickupPoints[0]?.id ?? '';
  const [form, setForm] = useState<Record<string, DayForm>>(() =>
    Object.fromEntries(
      DAYS.map((day) => {
        const row = saved.get(day);
        return [day, { on: Boolean(row), stop: row?.pickup_point_id ?? defaultStop, pickup: row?.arrival_time ?? '', dropoff: row?.departure_time ?? '' }];
      }),
    ),
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const set = (day: string, patch: Partial<DayForm>) => setForm((current) => ({ ...current, [day]: { ...current[day], ...patch } }));
  const onDays = DAYS.filter((day) => form[day].on);
  const incomplete = onDays.filter((day) => !form[day].stop || !form[day].pickup || !form[day].dropoff);

  const save = async () => {
    if (incomplete.length) {
      setError(`Choose a stop and both times for ${incomplete.join(', ')}.`);
      return;
    }
    setSaving(true);
    setError('');
    const weekStart = getNextWeekStart();
    const rows = onDays.map((day) => ({
      student_id: studentId,
      week_start: weekStart,
      day_of_week: day,
      pickup_point_id: form[day].stop,
      morning_departure: form[day].pickup,
      evening_departure: form[day].dropoff,
    }));
    if (demo) {
      onSchedules(
        rows.map((row) => ({
          id: `demo-${row.day_of_week}`,
          day_of_week: row.day_of_week,
          arrival_time: row.morning_departure,
          departure_time: row.evening_departure,
          change_count: 0,
          last_changed_at: new Date().toISOString(),
          pickup_point_id: row.pickup_point_id,
          pickup_points: { name: pickupPoints.find((point) => point.id === row.pickup_point_id)?.name ?? '' },
        })),
      );
      setSaving(false);
      say('ok', 'Next week saved');
      return;
    }
    const { error: upsertError } = await supabase.from('weekly_schedules').upsert(rows, { onConflict: 'student_id,week_start,day_of_week' });
    if (upsertError) {
      setSaving(false);
      setError(/not an available option/.test(upsertError.message) ? 'One of the times is no longer offered. Please pick again.' : 'Could not save your week. Please try again.');
      return;
    }
    const { data } = await supabase.from('weekly_schedules').select('*, pickup_points(name)').eq('student_id', studentId).eq('week_start', weekStart);
    if (data) onSchedules(fromScheduleRows(data as WeeklyScheduleRow[]));
    setSaving(false);
    say('ok', 'Next week saved');
  };

  const selectClass = `${inputClass} min-h-11 rounded-xl px-3 text-[15px]`;

  return (
    <section aria-labelledby="next-week-title" className="st-card st-rise p-5 sm:p-6">
      <CardHead
        id="next-week-title"
        title="Next week"
        hint={canEdit ? `${range} · save before Sunday ends` : `${range} · you can set it on Sunday`}
        action={
          schedules.length > 0 ? (
            <button type="button" onClick={onChange} className="st-press flex min-h-10 items-center gap-1.5 whitespace-nowrap rounded-xl border border-[var(--st-line-strong)] px-3 text-sm font-semibold">
              <Icon name="clock" size={16} /> Change a time
            </button>
          ) : undefined
        }
      />
      <ul className="divide-y divide-[var(--st-line)]">
        {DAYS.map((day) => {
          const row = form[day];
          const isSaved = saved.has(day);
          return (
            <li key={day} className="py-3">
              <div className="flex min-h-11 items-center gap-3">
                <span className={`min-w-0 flex-1 text-[15px] font-semibold ${row.on ? '' : 'text-[var(--st-muted)]'}`}>{day}</span>
                {!canEdit && isSaved && (
                  <span className="ee-mono text-sm text-zinc-300">
                    {formatTime(saved.get(day)!.arrival_time)} · {formatTime(saved.get(day)!.departure_time)}
                  </span>
                )}
                {canEdit ? (
                  <Switch
                    checked={row.on}
                    label={`Riding on ${day}`}
                    // Saved days can't be removed; use "not riding" days instead.
                    disabled={isSaved}
                    onChange={(on) => set(day, { on })}
                  />
                ) : (
                  !isSaved && <span className="text-sm text-[var(--st-muted)]">Not riding</span>
                )}
              </div>
              {canEdit && row.on && (
                <div className="st-rise mt-2 grid grid-cols-2 gap-2">
                  <label className="col-span-2 text-xs font-semibold text-[var(--st-muted)]">
                    Stop
                    <select value={row.stop} onChange={(event) => set(day, { stop: event.target.value })} className={`${selectClass} mt-1`}>
                      <option value="">Choose…</option>
                      {pickupPoints.map((point) => (
                        <option key={point.id} value={point.id}>
                          {point.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="text-xs font-semibold text-[var(--st-muted)]">
                    Pickup
                    <TimeSelect id={`pickup-${day}`} value={row.pickup} onChange={(value) => set(day, { pickup: value })} options={timeOptions.arrival} placeholder="Time…" className={`${selectClass} mt-1`} />
                  </label>
                  <label className="text-xs font-semibold text-[var(--st-muted)]">
                    Return
                    <TimeSelect id={`return-${day}`} value={row.dropoff} onChange={(value) => set(day, { dropoff: value })} options={timeOptions.departure} placeholder="Time…" className={`${selectClass} mt-1`} />
                  </label>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {canEdit && (
        <div className="mt-3 grid gap-3">
          {error && <Notice tone="error">{error}</Notice>}
          {schedules.length > 0 && <p className="text-xs text-[var(--st-muted)]">Saved days stay on. To miss one, mark it as a day you won&apos;t ride.</p>}
          <PrimaryButton onClick={() => void save()} disabled={saving || onDays.length === 0} busy={saving}>
            {saving ? 'Saving…' : 'Save my week'}
          </PrimaryButton>
        </div>
      )}
      {!canEdit && schedules.length === 0 && (
        <p className="mt-2 rounded-2xl bg-white/[0.03] px-4 py-3 text-sm text-[var(--st-muted)]">Nothing set for next week yet. Come back on Sunday to choose your days and times.</p>
      )}
    </section>
  );
}

/* ---------------------------------------------------------------- change a time */

function ChangeTime({
  supabase,
  demo,
  studentId,
  schedules,
  onSchedules,
  timeOptions,
  onClose,
  say,
}: {
  supabase: SupabaseClient;
  demo: boolean;
  studentId: string;
  schedules: WeeklySchedule[];
  onSchedules: (rows: WeeklySchedule[]) => void;
  timeOptions: { arrival: TimeOption[]; departure: TimeOption[] };
  onClose: () => void;
  say: Say;
}) {
  const open = schedules.filter((row) => row.change_count < 1);
  const [day, setDay] = useState(open[0]?.day_of_week ?? '');
  const [which, setWhich] = useState<'arrival' | 'departure'>('arrival');
  const [time, setTime] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const row = schedules.find((item) => item.day_of_week === day);

  const save = async () => {
    if (!row || !time) return;
    const weekStart = getNextWeekStart();
    const current = which === 'arrival' ? row.arrival_time : row.departure_time;
    const { allowed, reason } = canChangeTime(getPakistanDateForWeekday(weekStart, day), current);
    if (!allowed) {
      setError(reason);
      return;
    }
    setSaving(true);
    setError('');
    const patch = { [which === 'arrival' ? 'morning_departure' : 'evening_departure']: time, change_count: 1, last_changed_at: new Date().toISOString() };
    if (!demo) {
      const { error: updateError } = await supabase.from('weekly_schedules').update(patch).eq('student_id', studentId).eq('week_start', weekStart).eq('day_of_week', day);
      if (updateError) {
        setSaving(false);
        setError(/not an available option/.test(updateError.message) ? 'That time is no longer offered. Please pick another.' : 'Could not change the time. Please try again.');
        return;
      }
    }
    onSchedules(
      schedules.map((item) =>
        item.day_of_week === day ? { ...item, change_count: 1, ...(which === 'arrival' ? { arrival_time: time } : { departure_time: time }) } : item,
      ),
    );
    setSaving(false);
    say('ok', `${day} ${which === 'arrival' ? 'pickup' : 'return'} changed to ${formatTime(time)}`);
    onClose();
  };

  return (
    <Sheet title="Change a time" subtitle="Once per day, at least 8 hours before the trip." onClose={onClose}>
      {open.length === 0 ? (
        <Notice tone="info">You&apos;ve used the change for every day this week. Message the office if something urgent comes up.</Notice>
      ) : (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
          <div>
            <p className="mb-2 text-sm font-semibold text-zinc-300">Day</p>
            <div className="flex flex-wrap gap-2">
              {schedules.map((item) => (
                <button
                  key={item.day_of_week}
                  type="button"
                  aria-pressed={day === item.day_of_week}
                  disabled={item.change_count >= 1}
                  onClick={() => setDay(item.day_of_week)}
                  className={`st-press min-h-11 rounded-xl border px-3.5 text-sm font-semibold disabled:opacity-40 ${day === item.day_of_week ? 'border-[var(--st-gold)] bg-[var(--st-gold-soft)] text-[var(--st-gold-text)]' : 'border-[var(--st-line-strong)]'}`}
                >
                  {item.day_of_week.slice(0, 3)}
                </button>
              ))}
            </div>
          </div>
          <div role="group" aria-label="Which trip" className="grid grid-cols-2 gap-1 rounded-2xl bg-[var(--st-raised)] p-1">
            {(['arrival', 'departure'] as const).map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={which === value}
                onClick={() => {
                  setWhich(value);
                  setTime('');
                }}
                className={`st-press min-h-11 rounded-xl text-[15px] font-semibold ${which === value ? 'bg-[var(--st-gold)] text-[#06080c]' : 'text-[var(--st-muted)]'}`}
              >
                {value === 'arrival' ? 'Pickup' : 'Return'}
              </button>
            ))}
          </div>
          {row && (
            <p className="text-sm text-[var(--st-muted)]">
              Now: <span className="ee-mono text-white">{formatTime(which === 'arrival' ? row.arrival_time : row.departure_time)}</span>
            </p>
          )}
          <label className="text-sm font-semibold text-zinc-300">
            New time
            <TimeSelect id="change-time" value={time} onChange={setTime} options={which === 'arrival' ? timeOptions.arrival : timeOptions.departure} className={`${inputClass} mt-2`} />
          </label>
          {error && <Notice tone="error">{error}</Notice>}
          <PrimaryButton onClick={() => void save()} disabled={!time || saving} busy={saving}>
            {saving ? 'Saving…' : 'Change time'}
          </PrimaryButton>
        </div>
      )}
    </Sheet>
  );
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
    <section aria-labelledby="not-riding-title" className="st-card st-rise-2 p-5 sm:p-6">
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
    <section aria-labelledby="pause-title" className="st-card st-rise-3 p-5 sm:p-6">
      <CardHead
        id="pause-title"
        title="Pause my seat"
        hint="Away for holidays or exams? We'll keep your seat and skip you on those days."
      />
      {daysOff.pauses.length > 0 && (
        <ul className="mb-4 grid gap-2">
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
      <GhostButton onClick={() => setOpen(true)} className="w-full">
        <Glyph name="pause" size={18} /> Pause my seat
      </GhostButton>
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
      <CardHead id="class-days-title" title="Class days" hint="Helps us plan vans around your timetable." />
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
        {DAYS.map((day) => {
          const on = days.includes(day);
          return (
            <button
              key={day}
              type="button"
              aria-pressed={on}
              onClick={() => setDays((list) => (on ? list.filter((item) => item !== day) : [...list, day]))}
              className={`st-press min-h-12 rounded-xl border text-sm font-semibold ${on ? 'border-[var(--st-gold)] bg-[var(--st-gold-soft)] text-[var(--st-gold-text)]' : 'border-[var(--st-line-strong)] text-zinc-300'}`}
            >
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
