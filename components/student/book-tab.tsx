'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import Icon from '@/components/ui/icons';
import BookingFlow from '@/components/student/booking-flow';
import RideTimes from '@/components/student/ride-times';
import { PhoneAlertsAsk } from '@/components/student/phone-alerts-row';
import { CardHead, Glyph, GhostButton, inputClass, Notice, PrimaryButton, Sheet } from '@/components/student/ui';
import type { Bookings } from '@/components/student/use-bookings';
import type { DaysOff, SeatPause } from '@/components/student/use-days-off';
import { addDays, getPakistanDate, getPakistanTime } from '@/lib/date/pakistan';
import { formatTime, paddedTime, type PickupPoint } from '@/lib/dashboard/student';
import { dayStatus, isoWeekday, pickupOpen, returnOpen, type DayStatus } from '@/lib/schedule-cutoffs';
import { formatClock } from '@/lib/settings/operations';
import { runOptions } from '@/lib/runs/timetable';
import {
  addMonths,
  dayLabel,
  emptyDay,
  firstOpenDay,
  fitPlan,
  isComplete,
  monthGrid,
  monthName,
  planOfRide,
  sameDay,
  usualWeek,
  WEEKDAY_NAMES,
  weekLine,
  type BookedRide,
  type BookingResult,
  type RideLists,
} from '@/lib/student/bookings';
import { daysBetween } from '@/lib/student/trip-live';

type Say = (tone: 'ok' | 'warn' | 'error', text: string, undo?: () => void) => void;
/** What another screen asked Book to open: the three steps, or one date. */
export type BookIntent = { kind: 'book' } | { kind: 'day'; date: string };

const rightNow = () => `${getPakistanDate()} ${getPakistanTime()}`;
const plural = (count: number, one: string) => `${count} ${one}${count === 1 ? '' : 's'}`;

export default function BookTab({
  supabase,
  demo,
  studentId,
  campus,
  firstRide,
  rides,
  bookings,
  pickupPoints,
  lists,
  defaultStop,
  daysOff,
  intent,
  onIntent,
  onCantMakeIt,
  extra,
  say,
}: {
  supabase: SupabaseClient;
  demo: boolean;
  studentId: string;
  campus: string | null;
  /** The student's first riding day; nothing can be booked before it. */
  firstRide: string | null;
  rides: BookedRide[];
  bookings: Bookings;
  pickupPoints: PickupPoint[];
  lists: RideLists;
  defaultStop: string;
  daysOff: DaysOff;
  intent: BookIntent | null;
  onIntent: () => void;
  /** Today, or tomorrow after the cutoff: calling off goes through "Can't make it". */
  onCantMakeIt: ((date: string) => void) | null;
  /** "Need an extra day?", last on the page. */
  extra?: ReactNode;
  say: Say;
}) {
  const today = daysOff.today;
  const ahead = rides.filter((ride) => ride.date >= today);
  const [flow, setFlow] = useState(intent?.kind === 'book');
  const [done, setDone] = useState<BookingResult | null>(null);
  const [date, setDate] = useState(() => (intent?.kind === 'day' ? intent.date : (ahead.find((ride) => !daysOff.pausedOn(ride.date) && !daysOff.skips.has(ride.date) && !bookings.closedOn(ride.date))?.date ?? today)));
  const [editing, setEditing] = useState<string | null>(null);
  const dayCard = useRef<HTMLDivElement>(null);

  // Home can send the student here for one date, or straight into booking.
  useEffect(() => {
    if (!intent) return;
    if (intent.kind === 'day') dayCard.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    onIntent();
  }, [intent, onIntent]);

  const openFlow = () => {
    setDone(null);
    setFlow(true);
    window.scrollTo(0, 0);
  };

  if (flow)
    return (
      <BookingFlow
        today={today}
        earliest={firstOpenDay(today, getPakistanTime(), daysOff.cutoffs, firstRide)}
        initial={usualWeek(rides, bookings.last, today, defaultStop)}
        defaultStop={defaultStop}
        semesterOn={bookings.semesterOn}
        pickupPoints={pickupPoints}
        lists={lists}
        onPreview={bookings.preview}
        onBook={bookings.book}
        onClose={() => setFlow(false)}
        onDone={(result) => {
          setFlow(false);
          setDone(result);
          if (result.first) setDate(result.first);
          window.scrollTo(0, 0);
        }}
      />
    );

  const lastRide = ahead.at(-1)?.date ?? null;
  const saved = rides.find((ride) => ride.date === date) ?? null;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] lg:items-start lg:gap-5">
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
        {done ? (
          <section aria-label="Booked" className="st-card st-rise !border-emerald-400/30 p-5">
            <p role="status" className="flex items-center gap-2.5 text-[19px] font-bold tracking-tight">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[var(--st-good-soft)] text-[var(--st-good)]"><Icon name="check" size={20} strokeWidth={2.6} /></span>
              {done.last && done.last !== done.first ? `Booked until ${dayLabel(done.last)}` : done.first ? `Booked: ${dayLabel(done.first)}` : 'Booked'}
            </p>
            <p className="mt-2 text-[14.5px] leading-6 text-zinc-300">{plural(done.days, 'day')} booked. Tap any day below to change it.</p>
            <PhoneAlertsAsk supabase={supabase} studentId={studentId} demo={demo} say={say} />
          </section>
        ) : (
          <section aria-label="My booking" className="st-card st-rise p-5">
            <h2 className="text-[19px] font-bold tracking-tight">{lastRide ? (lastRide === ahead[0].date ? `Booked: ${dayLabel(lastRide)}` : `Booked until ${dayLabel(lastRide)}`) : 'Set your timetable'}</h2>
            <p className="mt-1 text-[14.5px] leading-6 text-zinc-300">{lastRide ? weekOf(ahead) : 'Choose your times once, and your seat is kept for a week, a month or the whole semester.'}</p>
            {bookings.ready === false ? (
              <p className="mt-3 text-[14px] leading-5 text-[var(--st-muted)]">Tap a day in the calendar to book it.</p>
            ) : (
              <PrimaryButton onClick={openFlow} className="mt-4">
                <Icon name="plus" size={19} /> Book a ride
              </PrimaryButton>
            )}
          </section>
        )}
        <Calendar rides={rides} date={date} onDate={setDate} daysOff={daysOff} closedOn={bookings.closedOn} lastRide={lastRide} semesterEnd={bookings.semesterOn(today)?.ends_on ?? null} />
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
        <div ref={dayCard} className="scroll-mb-28 scroll-mt-24">
          <DayCard
            key={date}
            date={date}
            saved={saved}
            campus={campus}
            closed={bookings.closedOn(date)}
            firstRide={firstRide}
            lists={lists}
            defaultStop={defaultStop}
            daysOff={daysOff}
            later={bookings.ready ? ahead.some((ride) => ride.date > date && isoWeekday(ride.date) === isoWeekday(date)) : false}
            onEdit={() => setEditing(date)}
            onStopWeekday={async () => {
              const result = await bookings.stopRides(date, isoWeekday(date));
              if (result.ok) say('warn', `No rides on ${WEEKDAY_NAMES[isoWeekday(date) - 1]}s from ${dayLabel(date)}.`);
              else say('error', result.error);
            }}
            onCantMakeIt={onCantMakeIt}
            say={say}
          />
        </div>
        <LongerBreaks daysOff={daysOff} bookings={bookings} canStop={Boolean(bookings.ready && lastRide && lastRide > today)} say={say} />
        {extra}
      </div>

      {editing && (
        <DaySheet
          date={editing}
          saved={rides.find((ride) => ride.date === editing) ?? null}
          start={usualWeek(rides, bookings.last, today, defaultStop)[isoWeekday(editing)] ?? usualWeek(rides, bookings.last, today, defaultStop)[1] ?? emptyDay(defaultStop)}
          defaultStop={defaultStop}
          pickupPoints={pickupPoints}
          lists={lists}
          daysOff={daysOff}
          later={bookings.ready ? ahead.some((ride) => ride.date > editing && isoWeekday(ride.date) === isoWeekday(editing)) : false}
          bookings={bookings}
          onClose={() => setEditing(null)}
          say={say}
        />
      )}
    </div>
  );
}

/** The booked week in one line, from the first full week ahead. */
function weekOf(ahead: BookedRide[]) {
  const usual = new Map<number, string>();
  for (const ride of [...ahead.filter((item) => !item.by_hand), ...ahead]) if (!usual.has(isoWeekday(ride.date))) usual.set(isoWeekday(ride.date), ride.arrival_time);
  return `Pickup ${weekLine([...usual].map(([weekday, time]) => ({ weekday, time })))}`;
}

/* ---------------------------------------------------------------- calendar */

function Calendar({ rides, date, onDate, daysOff, closedOn, lastRide, semesterEnd }: { rides: BookedRide[]; date: string; onDate: (date: string) => void; daysOff: DaysOff; closedOn: (date: string) => string | null; lastRide: string | null; semesterEnd: string | null }) {
  const today = daysOff.today;
  const thisMonth = `${today.slice(0, 7)}-01`;
  const [picked, setPicked] = useState<{ month: string; date: string }>({ month: `${date.slice(0, 7)}-01`, date });
  // A date chosen elsewhere (after booking, from Home) brings its month along.
  if (picked.date !== date) setPicked({ month: `${date.slice(0, 7)}-01`, date });
  const month = picked.month;
  const lastMonth = [addMonths(thisMonth, 2), lastRide, semesterEnd].filter((item): item is string => Boolean(item)).sort().at(-1)!.slice(0, 7);
  const byDate = new Map(rides.map((ride) => [ride.date, ride]));
  const move = (step: number) => setPicked({ month: addMonths(month, step), date });

  return (
    <section aria-labelledby="calendar-title" className="st-card st-rise-2 p-3 sm:p-5">
      <div className="flex items-center justify-between px-1">
        <h2 id="calendar-title" aria-live="polite" className="text-[16.5px] font-semibold">{monthName(month)}</h2>
        <div className="flex gap-2">
          <button type="button" onClick={() => move(-1)} disabled={month <= thisMonth} aria-label="Month before" className="st-press grid h-11 w-11 place-items-center rounded-full border border-[var(--st-line)] disabled:opacity-35"><Icon name="arrow-left" size={18} /></button>
          <button type="button" onClick={() => move(1)} disabled={month.slice(0, 7) >= lastMonth} aria-label="Next month" className="st-press grid h-11 w-11 place-items-center rounded-full border border-[var(--st-line)] disabled:opacity-35"><Icon name="arrow-right" size={18} /></button>
        </div>
      </div>
      <table className="mt-2 w-full table-fixed border-separate border-spacing-0.5 sm:border-spacing-1">
        <thead>
          <tr>
            {WEEKDAY_NAMES.map((name) => (
              <th key={name} scope="col" abbr={name} className="pb-1 text-center text-[12.5px] font-medium text-[var(--st-muted)]">{name.slice(0, 3)}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {monthGrid(month).map((week, index) => (
            <tr key={week.find(Boolean) ?? index}>
              {week.map((day, column) => {
                if (!day) return <td key={column} />;
                const ride = byDate.get(day);
                const closed = closedOn(day);
                const off = ride && (daysOff.pausedOn(day) ? 'seat paused' : daysOff.skips.has(day) ? 'not riding' : null);
                const past = day < today;
                const state = closed ? `no service, ${closed}` : !ride ? 'no ride' : (off ?? `pickup ${formatTime(ride.arrival_time)}`);
                const riding = ride && !closed && !off;
                return (
                  <td key={column} className="p-0">
                    <button
                      type="button"
                      disabled={past}
                      aria-pressed={day === date}
                      aria-current={day === today ? 'date' : undefined}
                      aria-label={`${dayLabel(day)}: ${past ? 'past' : state}`}
                      onClick={() => onDate(day)}
                      className={`st-press flex min-h-[50px] w-full flex-col items-center justify-center gap-1 rounded-xl border leading-none disabled:opacity-30 ${
                        day === date ? 'border-[var(--st-gold)] bg-[var(--st-gold-soft)]' : riding ? 'border-transparent bg-[#1c2530]' : 'border-transparent'
                      }`}
                    >
                      <span className={`text-[16px] tabular-nums ${day === today ? 'font-extrabold text-[var(--st-gold-text)]' : riding ? 'font-semibold text-white' : 'text-[var(--st-muted)]'} ${off && !closed ? 'line-through' : ''}`}>{Number(day.slice(8))}</span>
                      <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${riding ? 'bg-emerald-400' : off && !closed ? 'bg-[var(--st-gold)]' : closed ? 'bg-sky-400' : 'bg-transparent'}`} />
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p aria-hidden="true" className="mt-2 flex flex-wrap gap-x-4 gap-y-1 px-1 text-[12.5px] text-[var(--st-muted)]">
        {[['bg-emerald-400', 'Riding'], ['bg-[var(--st-gold)]', 'Not riding'], ['bg-sky-400', 'No service']].map(([dot, text]) => (
          <span key={text} className="flex items-center gap-1.5"><span className={`h-1.5 w-1.5 rounded-full ${dot}`} />{text}</span>
        ))}
      </p>
      <p className="mt-1.5 px-1 text-[13px] leading-5 text-[var(--st-muted)]">
        Pickups close at {formatClock(daysOff.cutoffs.pickup_cutoff)} the day before. Returns close at {formatClock(daysOff.cutoffs.return_cutoff)} on the day, or {formatClock(daysOff.cutoffs.late_return_cutoff)} from {formatClock(daysOff.cutoffs.late_return_from)}.
      </p>
    </section>
  );
}

/* ---------------------------------------------------------------- one day */

const PILL_TONE: Record<DayStatus['tone'], string> = {
  open: 'bg-emerald-400/[0.14] text-[var(--st-good)]',
  partial: 'bg-yellow-300/[0.16] text-[var(--st-gold-text)]',
  locked: 'bg-white/[0.07] text-zinc-300',
};

function DayCard({
  date,
  saved,
  campus,
  closed,
  firstRide,
  lists,
  defaultStop,
  daysOff,
  later,
  onEdit,
  onStopWeekday,
  onCantMakeIt,
  say,
}: {
  date: string;
  saved: BookedRide | null;
  campus: string | null;
  /** "Winter break", "Public holiday"; null on a normal day. */
  closed: string | null;
  firstRide: string | null;
  lists: RideLists;
  defaultStop: string;
  daysOff: DaysOff;
  /** The same weekday is booked in a later week too. */
  later: boolean;
  onEdit: () => void;
  onStopWeekday: () => Promise<void>;
  onCantMakeIt: ((date: string) => void) | null;
  say: Say;
}) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const now = rightNow();
  const { cutoffs, today } = daysOff;
  const pause = daysOff.pausedOn(date);
  const skipped = daysOff.skips.has(date);
  const canPickup = pickupOpen(date, now, cutoffs);
  const canReturn = returnOpen(date, now, cutoffs, saved?.departure_time);
  const status = dayStatus(date, now, cutoffs, Boolean(saved), saved?.departure_time);
  const weekday = WEEKDAY_NAMES[isoWeekday(date) - 1];
  const runName = (id: string | null | undefined) => lists.runs.find((run) => run.id === id)?.name;
  // Booked on a run that no longer goes that day or no longer serves this stop.
  const lost = (['morning', 'evening'] as const).filter((leg) => {
    const id = leg === 'morning' ? saved?.morning_run_id : saved?.evening_run_id;
    return Boolean(id && lists.runs.length && !runOptions(lists.runs, leg, date, saved?.pickup_point_id ?? defaultStop, lists.campusId).some((option) => option.run.id === id));
  });
  const off = Boolean(pause || skipped);

  const toggle = async () => {
    setBusy(true);
    const result = await daysOff.toggleSkip(date);
    setBusy(false);
    setAsking(false);
    if (!result.ok) return say('error', result.error);
    say(skipped ? 'ok' : 'warn', skipped ? `Riding on ${dayLabel(date)} again.` : `Not riding on ${dayLabel(date)}. Your seat is freed.`, () => void daysOff.toggleSkip(date));
  };

  const pill = closed ? null : off ? { tone: 'partial' as const, text: pause ? 'Seat paused' : 'Not riding' } : status;
  return (
    <section aria-labelledby="day-title" className="st-card st-rise overflow-hidden">
      <div className="flex min-h-[54px] items-center justify-between gap-3 border-b border-[var(--st-line)] bg-white/[0.035] px-4 py-2.5">
        <h2 id="day-title" className="shrink-0 text-[15.5px] font-semibold">{date === today ? 'Today' : dayLabel(date)}</h2>
        {pill && <span className={`inline-flex min-h-7 min-w-0 items-center rounded-lg px-2.5 text-[13px] font-medium leading-tight ${PILL_TONE[pill.tone]}`}>{pill.text}</span>}
      </div>
      <div className="p-4">
        {closed ? (
          <p className="text-[15px] leading-6 text-zinc-300">No service: {closed}</p>
        ) : !saved ? (
          <>
            <p className="text-[15px] text-zinc-300">{firstRide && date < firstRide ? `Your first riding day is ${dayLabel(firstRide)}.` : isoWeekday(date) === 7 ? 'No rides on Sundays.' : canPickup ? 'No ride booked.' : 'No ride booked, and pickup has closed.'}</p>
            {canPickup && isoWeekday(date) !== 7 && !(firstRide && date < firstRide) && (
              <GhostButton onClick={onEdit} className="mt-3 w-full text-[var(--st-gold-text)]">
                <Icon name="plus" size={18} /> Add a ride
              </GhostButton>
            )}
          </>
        ) : (
          <>
            <ol className={off ? 'opacity-55' : ''}>
              <TimelineStop time={saved.arrival_time} place={saved.pickup_points?.name ?? 'Your stop'} label={runName(saved.morning_run_id) ? `Pickup · ${runName(saved.morning_run_id)}` : 'Pickup'} line struck={off} />
              <TimelineStop time={saved.departure_time} place={campus ?? 'Campus'} label={runName(saved.evening_run_id) ? `Return · ${runName(saved.evening_run_id)}` : 'Return'} struck={off} />
            </ol>
            {lost.length > 0 && !off && (
              <p role="status" className="mb-3 rounded-xl bg-[var(--st-gold-soft)] px-3.5 py-2.5 text-[13.5px] leading-5 text-[var(--st-gold-text)]">
                {lost.map((leg) => runName(leg === 'morning' ? saved.morning_run_id : saved.evening_run_id) ?? 'Your run').join(' and ')} changed and no longer takes you from this stop. {canPickup || canReturn ? 'Please pick another.' : 'The office will move you.'}
              </p>
            )}
            {pause ? (
              <p className="text-[14px] leading-5 text-[var(--st-muted)]">{pause.office_hold === 'start' ? 'Your rides haven’t started yet.' : pause.office_hold === 'fee' ? 'Paused by the office until the fee is paid.' : `Your seat is paused until ${dayLabel(pause.end_date)}.`}</p>
            ) : (
              <div className="flex flex-wrap gap-2.5">
                {(canPickup || canReturn) && !skipped && (
                  <GhostButton onClick={onEdit} aria-label={`Change ${dayLabel(date)}`} className="min-w-[8rem] flex-1 text-[var(--st-gold-text)]">
                    <Glyph name="edit" size={18} /> {canPickup ? 'Change' : 'Change return'}
                  </GhostButton>
                )}
                {daysOff.skipsReady && date >= daysOff.earliest ? (
                  <GhostButton disabled={busy} onClick={() => (!skipped && later ? setAsking(true) : void toggle())} className="min-w-[8rem] flex-1">
                    {skipped ? 'I’m riding' : 'Not riding'}
                  </GhostButton>
                ) : (
                  onCantMakeIt && !skipped && (
                    <GhostButton onClick={() => onCantMakeIt(date)} className="min-w-[8rem] flex-1">
                      Can’t make it
                    </GhostButton>
                  )
                )}
                {!canPickup && !canReturn && !onCantMakeIt && <p className="text-sm text-[var(--st-muted)]">Times for this day have closed.</p>}
              </div>
            )}
          </>
        )}
      </div>
      {asking && (
        <Sheet title={`Not riding on ${dayLabel(date)}`} subtitle="Your seat is freed for that day" onClose={() => setAsking(false)}>
          <div className="grid gap-2.5">
            <PrimaryButton disabled={busy} onClick={() => void toggle()}>Only this day</PrimaryButton>
            <GhostButton
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                await onStopWeekday();
                setBusy(false);
                setAsking(false);
              }}
            >
              Every {weekday} from now on
            </GhostButton>
          </div>
        </Sheet>
      )}
    </section>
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

/** Add or change one date, and ask whether the same weekday changes from now on. */
function DaySheet({
  date,
  saved,
  start,
  defaultStop,
  pickupPoints,
  lists,
  daysOff,
  later,
  bookings,
  onClose,
  say,
}: {
  date: string;
  saved: BookedRide | null;
  /** The times a new day starts with. */
  start: ReturnType<typeof emptyDay>;
  defaultStop: string;
  pickupPoints: PickupPoint[];
  lists: RideLists;
  daysOff: DaysOff;
  later: boolean;
  bookings: Bookings;
  onClose: () => void;
  say: Say;
}) {
  const original = saved ? planOfRide(saved, defaultStop) : null;
  const [plan, setPlan] = useState(() => original ?? fitPlan(start, date, lists));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const now = rightNow();
  const canPickup = pickupOpen(date, now, daysOff.cutoffs);
  const weekday = WEEKDAY_NAMES[isoWeekday(date) - 1];
  const changed = !original || !sameDay(original, plan);
  // Which days a change is for; only asked when there are more to change.
  const asks = Boolean(saved && later && canPickup);

  const check = () => {
    if (!isComplete(plan)) return 'Choose your stop, your pickup and your return.';
    if (saved && plan.dropoff !== saved.departure_time && !returnOpen(date, now, daysOff.cutoffs, saved.departure_time, plan.dropoff)) return 'That return time has closed for today.';
    return '';
  };
  const save = async (all: boolean) => {
    const problem = check();
    if (problem) return setError(problem);
    setBusy(true);
    setError('');
    const result = all ? await bookings.saveFromNowOn(date, plan) : await bookings.saveDay(date, plan, saved);
    setBusy(false);
    if (!result.ok) return setError(result.error);
    say('ok', all ? `Every ${weekday} from ${dayLabel(date)} changed` : saved ? `${dayLabel(date)} changed` : `${dayLabel(date)} added: pickup ${formatTime(plan.pickup)}, return ${formatTime(plan.dropoff)}`);
    onClose();
  };

  return (
    <Sheet title={dayLabel(date)} subtitle={saved ? 'Change your times' : 'Add a ride'} onClose={onClose}>
      <RideTimes id={date} date={date} plan={plan} onChange={(next) => { setPlan(next); setError(''); }} pickupPoints={pickupPoints} lists={lists} live={{ now, cutoffs: daysOff.cutoffs, saved }} />
      {error && <div className="mt-3"><Notice tone="error">{error}</Notice></div>}
      <div className="mt-5 grid gap-2.5">
        {asks && <p className="text-[14.5px] font-semibold">Change only this day, or from now on?</p>}
        <PrimaryButton onClick={() => void save(false)} disabled={busy || !changed} busy={busy}>
          {busy ? 'Saving…' : asks ? 'Only this day' : saved ? 'Save' : 'Add this ride'}
        </PrimaryButton>
        {asks && (
          <GhostButton onClick={() => void save(true)} disabled={busy || !changed}>
            Every {weekday} from now on
          </GhostButton>
        )}
      </div>
    </Sheet>
  );
}

/* ---------------------------------------------------------- pause and stop */

/** "Away for longer?": pause the seat, or stop the booked rides. */
function LongerBreaks({ daysOff, bookings, canStop, say }: { daysOff: DaysOff; bookings: Bookings; canStop: boolean; say: Say }) {
  const [open, setOpen] = useState<'pause' | 'stop' | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  if (!daysOff.pausesReady && !canStop) return null;

  const end = async (pause: SeatPause) => {
    setBusy(pause.id);
    const started = pause.start_date < daysOff.earliest;
    const result = await daysOff.stopPause(pause);
    setBusy(null);
    if (!result.ok) say('error', result.error);
    else say('ok', started ? `Welcome back! You ride again from ${dayLabel(daysOff.earliest)}.` : 'Pause cancelled');
  };

  return (
    <section aria-labelledby="away-title" className="st-card st-rise-2 p-4 pt-[18px]">
      <CardHead id="away-title" title="Away for longer?" />
      <div className="-mt-1 grid gap-2.5">
        {daysOff.pausesReady && (
          <RowButton icon="calendar" label="Pause seat for exams or a break" onClick={() => setOpen('pause')} />
        )}
        {daysOff.pauses.map((pause) => {
          const started = pause.start_date < daysOff.earliest;
          return (
            <div key={pause.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-yellow-300/25 bg-[var(--st-gold-soft)] px-3.5 py-3">
              <Glyph name="pause" size={18} className="text-[var(--st-gold-text)]" />
              <div className="min-w-0 flex-1">
                <p className="text-[15px] font-semibold">{dayLabel(pause.start_date)} to {dayLabel(pause.end_date)}</p>
                <p className="text-[13px] text-zinc-300">{daysBetween(pause.start_date, pause.end_date)} days{pause.reason ? ` · ${pause.reason}` : ''}</p>
              </div>
              {!pause.office_hold && (!started || pause.end_date >= daysOff.earliest) && (
                <button type="button" onClick={() => void end(pause)} disabled={busy === pause.id} className="st-press min-h-11 rounded-xl border border-[var(--st-line-strong)] px-3 text-sm font-semibold disabled:opacity-50">
                  {started ? 'I’m back early' : 'Cancel'}
                </button>
              )}
            </div>
          );
        })}
        {canStop && <RowButton icon="close" label="Stop my rides" onClick={() => setOpen('stop')} />}
      </div>
      {open === 'pause' && <PauseSheet daysOff={daysOff} onClose={() => setOpen(null)} say={say} />}
      {open === 'stop' && <StopSheet daysOff={daysOff} bookings={bookings} onClose={() => setOpen(null)} say={say} />}
    </section>
  );
}

function RowButton({ icon, label, onClick }: { icon: 'calendar' | 'close'; label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="st-press flex min-h-12 w-full items-center gap-2.5 rounded-xl border border-[var(--st-line-strong)] px-3.5 text-left text-[15px] font-semibold text-zinc-200">
      <Icon name={icon} size={18} className="shrink-0 text-[var(--st-gold)]" />
      <span className="min-w-0 flex-1">{label}</span>
      <Glyph name="chevron" size={16} className="shrink-0 text-[var(--st-muted)]" />
    </button>
  );
}

function StopSheet({ daysOff, bookings, onClose, say }: { daysOff: DaysOff; bookings: Bookings; onClose: () => void; say: Say }) {
  const [from, setFrom] = useState(daysOff.earliest);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <Sheet title="Stop my rides" subtitle="Takes away every booked ride from this day on." onClose={onClose}>
      <label className="block text-sm font-semibold text-zinc-300">
        First day without a ride
        <input type="date" min={daysOff.earliest} value={from} onChange={(event) => event.target.value && setFrom(event.target.value)} className={`${inputClass} mt-2 [color-scheme:dark]`} />
      </label>
      <p className="mt-3 text-[14px] leading-5 text-[var(--st-muted)]">You can book again at any time. Leaving for good? Tell the office in Me, so your fee stops too.</p>
      {error && <div className="mt-3"><Notice tone="error">{error}</Notice></div>}
      <PrimaryButton
        className="mt-5"
        busy={busy}
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError('');
          const result = await bookings.stopRides(from < daysOff.earliest ? daysOff.earliest : from, null);
          setBusy(false);
          if (!result.ok) return setError(result.error);
          say('warn', result.days ? `${plural(result.days, 'ride day')} taken away.` : 'You had no rides booked after that day.');
          onClose();
        }}
      >
        {busy ? 'Stopping…' : `Stop from ${dayLabel(from)}`}
      </PrimaryButton>
    </Sheet>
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
    if (length < 1) return setError('The last day must be on or after the first day.');
    if (length > 121) return setError('A pause can be up to four months. Message the office for longer breaks.');
    setSaving(true);
    setError('');
    const result = await daysOff.addPause(start, end, reason);
    setSaving(false);
    if (!result.ok) return setError(result.error);
    say('ok', `Seat paused ${dayLabel(start)} to ${dayLabel(end)}`);
    onClose();
  };

  return (
    <Sheet title="Pause my seat" subtitle="No rides on these days. Your booking comes back after." onClose={onClose}>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
        <div className="grid grid-cols-2 gap-3">
          <label className="min-w-0 text-sm font-semibold text-zinc-300">
            First day away
            <input type="date" min={daysOff.earliest} value={start} onChange={(event) => event.target.value && setStart(event.target.value)} className={`${inputClass} mt-2 [color-scheme:dark]`} />
          </label>
          <label className="min-w-0 text-sm font-semibold text-zinc-300">
            Last day away
            <input type="date" min={start} value={end} onChange={(event) => event.target.value && setEnd(event.target.value)} className={`${inputClass} mt-2 [color-scheme:dark]`} />
          </label>
        </div>
        <p className="text-sm text-[var(--st-muted)]" aria-live="polite">{length > 0 ? `${plural(length, 'day')} · back on ${dayLabel(addDays(end, 1))}` : 'Choose your dates'}</p>
        <label className="text-sm font-semibold text-zinc-300">
          Reason <span className="font-normal text-[var(--st-muted)]">(optional)</span>
          <input value={reason} maxLength={300} onChange={(event) => setReason(event.target.value)} placeholder="Exams, travel…" className={`${inputClass} mt-2`} />
        </label>
        <p className="rounded-2xl bg-white/[0.03] px-4 py-3 text-[13px] leading-5 text-[var(--st-muted)]">A pause doesn’t change your monthly fee. For long breaks, message the office about fees.</p>
        {error && <Notice tone="error">{error}</Notice>}
        <PrimaryButton onClick={() => void save()} disabled={saving} busy={saving}>
          {saving ? 'Saving…' : 'Pause my seat'}
        </PrimaryButton>
      </div>
    </Sheet>
  );
}
