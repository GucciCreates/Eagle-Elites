'use client';

import { useEffect, useRef, useState } from 'react';
import Icon from '@/components/ui/icons';
import RideTimes from '@/components/student/ride-times';
import { GhostButton, inputClass, Notice, PrimaryButton, Switch } from '@/components/student/ui';
import { addDays, weekStartOf } from '@/lib/date/pakistan';
import { formatTime, type PickupPoint } from '@/lib/dashboard/student';
import { isoWeekday } from '@/lib/schedule-cutoffs';
import {
  bookingRange,
  dayLabel,
  emptyDay,
  fitPlan,
  isComplete,
  offGroups,
  RIDE_WEEKDAYS,
  shortDay,
  WEEKDAY_NAMES,
  weekLine,
  type BookingResult,
  type DayPlan,
  type RideKind,
  type RideLists,
  type Term,
  type WeekPlan,
} from '@/lib/student/bookings';

export type BookRequest = { kind: RideKind; from: string; plan: WeekPlan; replaceChanged: boolean };
export type BookAnswer = { ok: true; result: BookingResult } | { ok: false; error: string };

const KINDS: { key: RideKind; label: string }[] = [
  { key: 'day', label: 'Day' },
  { key: 'week', label: 'Week' },
  { key: 'month', label: 'Month' },
  { key: 'semester', label: 'Semester' },
];
const CHOSEN = 'border-[var(--st-gold)] bg-[var(--st-gold-soft)] text-[var(--st-gold-text)]';
const STEPS = ['Your times', 'How long', 'Confirm'];

/**
 * Booking rides in three steps: the times for each weekday, how long they
 * last (a day, a week, a month or the semester), and a last look at what
 * changes. The database works out the days; nothing is saved before Confirm.
 */
export default function BookingFlow({
  today,
  earliest,
  initial,
  defaultStop,
  semesterOn,
  pickupPoints,
  lists,
  onPreview,
  onBook,
  onClose,
  onDone,
}: {
  today: string;
  /** First day that can still be booked. */
  earliest: string;
  /** The times to start from (last booking, or last week). */
  initial: WeekPlan;
  defaultStop: string;
  /** The semester a booking from this date runs to the end of; null when the office hasn't set it. */
  semesterOn: (from: string) => Term | null;
  pickupPoints: PickupPoint[];
  lists: RideLists;
  onPreview: (request: BookRequest) => Promise<BookAnswer>;
  onBook: (request: BookRequest) => Promise<BookAnswer>;
  onClose: () => void;
  onDone: (result: BookingResult) => void;
}) {
  // Times that are no longer offered start empty, so the student picks a new one.
  const sample = (weekday: number) => addDays(weekStartOf(today), 6 + weekday);
  const [plan, setPlan] = useState<WeekPlan>(() => Object.fromEntries(Object.entries(initial).flatMap(([key, day]) => (day && RIDE_WEEKDAYS.includes(Number(key)) ? [[key, fitPlan(day, sample(Number(key)), lists)]] : []))));
  const days = RIDE_WEEKDAYS.filter((weekday) => plan[weekday]);
  const [open, setOpen] = useState<number | null>(() => RIDE_WEEKDAYS.find((weekday) => plan[weekday] && !isComplete(plan[weekday])) ?? null);
  const [step, setStep] = useState(0);
  const semester = semesterOn(earliest);
  const [kind, setKind] = useState<RideKind>(semester ? 'semester' : 'month');
  const [from, setFrom] = useState(semester && semester.starts_on > earliest ? semester.starts_on : earliest);
  const [replaceChanged, setReplaceChanged] = useState(false);
  const [preview, setPreview] = useState<BookingResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const top = useRef<HTMLDivElement>(null);

  // Each step starts at its top, and screen readers hear its name.
  const shown = useRef(step);
  useEffect(() => {
    if (shown.current === step) return;
    shown.current = step;
    window.scrollTo(0, 0);
    top.current?.focus({ preventScroll: true });
  }, [step]);

  const setDay = (weekday: number, day: DayPlan | undefined) => {
    setError('');
    setPlan((current) => {
      const next = { ...current };
      if (day) next[weekday] = day;
      else delete next[weekday];
      return next;
    });
  };
  const toggleDay = (weekday: number) => {
    if (plan[weekday]) {
      setDay(weekday, undefined);
      if (open === weekday) setOpen(null);
      return;
    }
    // A new day starts with the times already chosen, when they run that day.
    const like = days.map((item) => plan[item]!).find(isComplete);
    const day = like ? fitPlan(like, sample(weekday), lists) : emptyDay(defaultStop);
    setDay(weekday, day);
    if (!isComplete(day) || open === null) setOpen(weekday);
  };
  const copyToAll = (weekday: number) => {
    const day = plan[weekday];
    if (!isComplete(day)) return;
    const next = { ...plan };
    for (const item of days) if (item !== weekday) next[item] = fitPlan(day, sample(item), lists);
    setPlan(next);
    setError('');
    setOpen(days.find((item) => !isComplete(next[item])) ?? null);
  };
  const toHowLong = () => {
    if (!days.length) return setError('Choose the days you ride.');
    const missing = days.find((weekday) => !isComplete(plan[weekday]));
    if (missing) {
      setOpen(missing);
      return setError(`Choose your stop, pickup and return for ${WEEKDAY_NAMES[missing - 1]}.`);
    }
    setError('');
    setStep(1);
  };

  const request = (): BookRequest | null => {
    if (kind !== 'day') return { kind, from, plan, replaceChanged };
    // One date: that weekday's times, or the first day's when they run then too.
    const weekday = isoWeekday(from);
    const day = plan[weekday] ?? fitPlan(plan[days[0]]!, from, lists);
    return isComplete(day) ? { kind, from, plan: { [weekday]: day }, replaceChanged } : null;
  };
  const look = async (changed: boolean) => {
    const asked = request();
    if (!asked) return setError(`Your times don’t run on a ${WEEKDAY_NAMES[isoWeekday(from) - 1]}. Go back and add that day.`);
    setBusy(true);
    setError('');
    const answer = await onPreview({ ...asked, replaceChanged: changed });
    setBusy(false);
    if (!answer.ok) return setError(answer.error);
    setPreview(answer.result);
    setStep(2);
  };
  const confirm = async () => {
    const asked = request();
    if (!asked) return;
    setBusy(true);
    setError('');
    const answer = await onBook(asked);
    setBusy(false);
    if (answer.ok) onDone(answer.result);
    else setError(answer.error);
  };

  const back = () => {
    setError('');
    if (step === 0) onClose();
    else setStep(step - 1);
  };

  return (
    <section aria-labelledby="book-step" className="mx-auto grid w-full max-w-2xl grid-cols-[minmax(0,1fr)] gap-4">
      <div ref={top} tabIndex={-1} className="flex items-center gap-3 outline-none">
        <button type="button" onClick={back} aria-label={step === 0 ? 'Close booking' : 'Back'} className="st-press grid h-11 w-11 shrink-0 place-items-center rounded-full border border-[var(--st-line)] bg-[var(--st-card)]">
          <Icon name={step === 0 ? 'close' : 'arrow-left'} size={19} />
        </button>
        <div className="min-w-0 flex-1">
          <p className="text-[13px] text-[var(--st-muted)]">Step {step + 1} of 3</p>
          <h2 id="book-step" className="text-[19px] font-bold leading-tight tracking-tight">{STEPS[step]}</h2>
        </div>
        <div aria-hidden="true" className="flex gap-1.5">
          {STEPS.map((name, index) => (
            <span key={name} className={`h-1.5 w-6 rounded-full ${index <= step ? 'bg-[var(--st-gold)]' : 'bg-[var(--st-line-strong)]'}`} />
          ))}
        </div>
      </div>

      {step === 0 && (
        <>
          <div className="st-card st-rise p-4">
            <h3 className="text-[15.5px] font-semibold">Which days do you ride?</h3>
            <div className="mt-3 grid grid-cols-6 gap-1.5">
              {RIDE_WEEKDAYS.map((weekday) => (
                <button key={weekday} type="button" aria-pressed={Boolean(plan[weekday])} aria-label={WEEKDAY_NAMES[weekday - 1]} onClick={() => toggleDay(weekday)} className={`st-press min-h-12 rounded-xl border text-[14.5px] font-semibold ${plan[weekday] ? CHOSEN : 'border-[var(--st-line-strong)] text-zinc-300'}`}>
                  {WEEKDAY_NAMES[weekday - 1].slice(0, 3)}
                </button>
              ))}
            </div>
          </div>
          {days.length > 0 && (
            <ul className="grid gap-2.5">
              {days.map((weekday) => {
                const day = plan[weekday]!;
                const done = isComplete(day);
                const name = WEEKDAY_NAMES[weekday - 1];
                return (
                  <li key={weekday} className="st-card overflow-hidden">
                    <button type="button" aria-expanded={open === weekday} onClick={() => setOpen(open === weekday ? null : weekday)} className="st-press flex min-h-[60px] w-full items-center justify-between gap-3 px-4 py-2.5 text-left">
                      <span className="min-w-0">
                        <span className="block text-[15.5px] font-semibold">{name}</span>
                        <span className={`block truncate text-[13.5px] ${done ? 'text-[var(--st-muted)]' : 'text-[var(--st-gold-text)]'}`}>{done ? `${formatTime(day.pickup)}, back ${formatTime(day.dropoff)}` : 'Choose your times'}</span>
                      </span>
                      <span className="shrink-0 text-[14px] font-semibold text-[var(--st-gold-text)]">{open === weekday ? 'Close' : done ? 'Change' : 'Open'}</span>
                    </button>
                    {open === weekday && (
                      <div className="border-t border-[var(--st-line)] bg-[var(--st-raised)] p-4">
                        <RideTimes id={`day-${weekday}`} date={sample(weekday)} plan={day} onChange={(next) => setDay(weekday, next)} pickupPoints={pickupPoints} lists={lists} />
                        {done && days.length > 1 && (
                          <GhostButton onClick={() => copyToAll(weekday)} className="mt-3 w-full">
                            Same for all days
                          </GhostButton>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {error && <Notice tone="error">{error}</Notice>}
          <PrimaryButton onClick={toHowLong}>Next</PrimaryButton>
        </>
      )}

      {step === 1 && (
        <>
          <div role="radiogroup" aria-label="Book for" className="st-rise grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {KINDS.map((item) => {
              const off = item.key === 'semester' && !semester;
              return (
                <button
                  key={item.key}
                  type="button"
                  role="radio"
                  aria-checked={kind === item.key}
                  disabled={off}
                  onClick={() => {
                    setKind(item.key);
                    setError('');
                    if (item.key !== 'semester' && from > earliest && from === semester?.starts_on) setFrom(earliest);
                  }}
                  className={`st-press min-h-[76px] rounded-2xl border px-4 text-left disabled:opacity-50 ${kind === item.key ? CHOSEN : 'border-[var(--st-line-strong)]'}`}
                >
                  <span className="block text-[16.5px] font-bold">{item.label}</span>
                  <span className="mt-0.5 block text-[13px] text-[var(--st-muted)]">{item.key === 'day' ? 'One date' : item.key === 'week' ? 'This or next week' : item.key === 'month' ? 'One month' : semester ? `Until ${shortDay(semester.ends_on)}` : 'Not set yet'}</span>
                </button>
              );
            })}
          </div>
          {!semester && <p className="px-1 text-[13.5px] leading-5 text-[var(--st-muted)]">The office hasn’t set your semester dates yet. Book a month for now and renew it later.</p>}
          <div className="st-card st-rise-2 p-4">
            {kind === 'week' ? (
              <WeekChoice today={today} earliest={earliest} from={from} onFrom={setFrom} />
            ) : (
              <label className="block text-[15.5px] font-semibold">
                {kind === 'day' ? 'Which day?' : 'Starting on'}
                <input type="date" min={earliest} max={addDays(today, 200)} value={from} onChange={(event) => { if (event.target.value) setFrom(event.target.value); setError(''); }} className={`${inputClass} mt-2 [color-scheme:dark]`} />
              </label>
            )}
            <RangeLine kind={kind} from={from < earliest ? earliest : from} semester={semesterOn(from)} />
          </div>
          {error && <Notice tone="error">{error}</Notice>}
          <PrimaryButton
            onClick={() => {
              if (kind !== 'week' && from < earliest) return setError(`The first day you can book is ${dayLabel(earliest)}.`);
              if (kind === 'day' && isoWeekday(from) === 7) return setError('There are no rides on Sundays.');
              setReplaceChanged(false);
              void look(false);
            }}
            disabled={busy}
            busy={busy}
          >
            {busy ? 'Checking…' : 'Next'}
          </PrimaryButton>
        </>
      )}

      {step === 2 && preview && (
        <>
          <Summary plan={request()?.plan ?? plan} kind={kind} preview={preview} />
          {(preview.kept.length > 0 || replaceChanged) && (
            <div className="st-card st-rise-2 flex items-center justify-between gap-4 p-4">
              <p className="min-w-0 text-[14.5px] leading-5">
                <span className="block font-semibold">Change those days too</span>
                <span className="text-[13.5px] text-[var(--st-muted)]">Days you changed yourself stay as they are, unless you turn this on.</span>
              </p>
              <Switch
                label="Change the days I changed myself too"
                checked={replaceChanged}
                disabled={busy}
                onChange={(value) => {
                  setReplaceChanged(value);
                  void look(value);
                }}
              />
            </div>
          )}
          {error && <Notice tone="error">{error}</Notice>}
          <PrimaryButton onClick={() => void confirm()} disabled={busy} busy={busy}>
            {busy ? 'One moment…' : 'Confirm booking'}
          </PrimaryButton>
          <p className="px-1 text-center text-[13.5px] text-[var(--st-muted)]">Your monthly fee stays the same. You can change any day later.</p>
        </>
      )}
    </section>
  );
}

function WeekChoice({ today, earliest, from, onFrom }: { today: string; earliest: string; from: string; onFrom: (date: string) => void }) {
  // This week only while a day of it can still be booked.
  const first = weekStartOf(earliest) === weekStartOf(today) ? weekStartOf(today) : weekStartOf(earliest);
  const weeks = [first, addDays(first, 7)];
  const name = (week: string) => (week === weekStartOf(today) ? 'This week' : week === addDays(weekStartOf(today), 7) ? 'Next week' : 'Week after');
  const chosen = weekStartOf(from) === weeks[1] ? weeks[1] : weeks[0];
  return (
    <div role="radiogroup" aria-label="Which week" className="grid grid-cols-2 gap-2.5">
      {weeks.map((week) => (
        <button key={week} type="button" role="radio" aria-checked={chosen === week} onClick={() => onFrom(week < earliest ? earliest : week)} className={`st-press min-h-14 rounded-xl border px-3.5 text-left ${chosen === week ? CHOSEN : 'border-[var(--st-line-strong)]'}`}>
          <span className="block text-[15px] font-semibold">{name(week)}</span>
          <span className="block text-[13px] text-[var(--st-muted)]">{shortDay(week)} to {shortDay(addDays(week, 5))}</span>
        </button>
      ))}
    </div>
  );
}

function RangeLine({ kind, from, semester }: { kind: RideKind; from: string; semester: Term | null }) {
  const range = bookingRange(kind, from, semester);
  if (!range || kind === 'day' || kind === 'week') return null;
  return (
    <p className="mt-3 text-[14.5px] text-zinc-300">
      {kind === 'semester' ? 'The same week again and again, ' : ''}
      {dayLabel(range.from)} to {dayLabel(range.to)}
    </p>
  );
}

const some = (dates: string[]) => `${dates.slice(0, 3).map(dayLabel).join(', ')}${dates.length > 3 ? ` and ${dates.length - 3} more` : ''}`;
const count = (value: number, one: string, many = `${one}s`) => `${value} ${value === 1 ? one : many}`;

/** The last look: how many rides, which days are left out, and what changes in rides already booked. */
function Summary({ plan, kind, preview }: { plan: WeekPlan; kind: RideKind; preview: BookingResult }) {
  const days = Object.entries(plan).flatMap(([key, day]) => (day ? [{ weekday: Number(key), day }] : []));
  const notes = [
    ...(preview.changed.length ? [{ key: 'changed', text: `New times on ${count(preview.changed.length, 'day')} you already booked: ${some(preview.changed)}` }] : []),
    ...(preview.removed.length ? [{ key: 'removed', text: `No ride any more on ${count(preview.removed.length, 'day')}: ${some(preview.removed)}` }] : []),
    ...(preview.kept.length ? [{ key: 'kept', text: `${count(preview.kept.length, 'day')} you changed yourself ${preview.kept.length === 1 ? 'stays' : 'stay'} as ${preview.kept.length === 1 ? 'it is' : 'they are'}: ${some(preview.kept)}` }] : []),
    ...(preview.closed.length ? [{ key: 'closed', text: `Already closed for changes: ${some(preview.closed)}` }] : []),
  ];
  const off = offGroups(preview.off);
  return (
    <div className="st-card st-rise overflow-hidden">
      <div className="p-5 ![background:radial-gradient(ellipse_at_92%_0%,rgba(232,187,64,0.2),transparent_52%)]">
        <p className="text-[34px] font-extrabold leading-tight tracking-tight">{kind === 'day' && preview.days === 1 ? 'One day' : count(preview.days, 'day')}</p>
        <p className="mt-0.5 text-[15px] text-zinc-300">{preview.first && preview.last ? (preview.first === preview.last ? dayLabel(preview.first) : `${dayLabel(preview.first)} to ${dayLabel(preview.last)}`) : 'All of these days are off'}</p>
      </div>
      <dl className="grid gap-2 border-t border-[var(--st-line)] px-5 py-4 text-[14.5px]">
        <div className="flex justify-between gap-4"><dt className="shrink-0 text-[var(--st-muted)]">Pickup</dt><dd className="text-right font-semibold">{weekLine(days.map(({ weekday, day }) => ({ weekday, time: day.pickup })))}</dd></div>
        <div className="flex justify-between gap-4"><dt className="shrink-0 text-[var(--st-muted)]">Return</dt><dd className="text-right font-semibold">{weekLine(days.map(({ weekday, day }) => ({ weekday, time: day.dropoff })))}</dd></div>
      </dl>
      {off.length > 0 && (
        <div className="border-t border-[var(--st-line)] px-5 py-4">
          <h3 className="text-[13.5px] font-medium text-[var(--st-muted)]">No ride on these days</h3>
          <ul className="mt-1.5 grid gap-1 text-[14.5px]">
            {off.slice(0, 8).map((group) => (
              <li key={`${group.reason}-${group.text}`} className="flex justify-between gap-4"><span className="min-w-0">{group.reason}</span><span className="shrink-0 text-zinc-300">{group.text}</span></li>
            ))}
            {off.length > 8 && <li className="text-[var(--st-muted)]">and {off.length - 8} more</li>}
          </ul>
        </div>
      )}
      {notes.length > 0 && (
        <div className="border-t border-[var(--st-line)] px-5 py-4">
          <h3 className="text-[13.5px] font-medium text-[var(--st-muted)]">What changes</h3>
          <ul className="mt-1.5 grid gap-1.5 text-[14.5px] leading-5">
            {notes.map((note) => <li key={note.key}>{note.text}</li>)}
          </ul>
        </div>
      )}
    </div>
  );
}
