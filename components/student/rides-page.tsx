'use client';

import { useState, type ReactNode } from 'react';
import { Glyph, Sheet } from '@/components/onboarding/photo-ui';
import RoadCard, { type RoadStop } from '@/components/brand/road-card';
import AskOffice from '@/components/student/ask-office';
import DaySheet from '@/components/student/day-sheet';
import VanCard from '@/components/student/van-card';
import type { useToast } from '@/components/ui/toast';
import { addDays, weekStartOf } from '@/lib/date/pakistan';
import {
  canUndo, choiceOn, closesAt, DAYS_AHEAD, dayWord, inPlan, isAway, isRideDay, isValid, legState, longDate, nextRideDay, NOT_COMING, rideWeek, shortDate, stopOf, timeById, vanOn,
  weekdayName, weekdayNumber, withoutRides, type Choice, type Kind, type Now, type RideData,
} from '@/lib/rides';
import { formatClock } from '@/lib/settings/operations';
import type { HomeStop } from '@/lib/student/use-rides';

const KINDS = [['arrival', 'Arrival'], ['departure', 'Departure']] as const;

/** Minutes from `now` to a cutoff `{ date, time }` in Pakistan wall-clock time. */
function minutesUntil(at: { date: string; time: string }, now: Now) {
  const toUtc = (d: string, t: string) => Date.parse(`${d}T${t.slice(0, 5)}:00Z`);
  return Math.round((toUtc(at.date, at.time) - toUtc(now.date, now.time)) / 60_000);
}

/** Quiet urgency note only when a deadline is within 2 hours. */
function soonNote(at: { date: string; time: string }, now: Now) {
  const mins = minutesUntil(at, now);
  if (mins <= 0 || mins > 120) return null;
  if (mins < 60) return `${mins} min left`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m ? `${h} h ${m} min left` : `${h} h left`;
}

/** The next ride, the two deadlines, and the week. */
export default function RidesPage({ data, home, now, startsOn, name, locked, note, alerts, save, say, children }: {
  data: RideData;
  home: HomeStop | null;
  now: Now;
  /** First day they ride, set by the office. */
  startsOn: string | null;
  /** For the message to the office. */
  name: string;
  /** Why nothing can be changed now, for example without internet. */
  locked: string | null;
  note: ReactNode;
  /** The question about alerts, under the next ride so the ride stays first. */
  alerts: ReactNode;
  save: (date: string, every: boolean, choice: Choice) => Promise<string | null>;
  say: ReturnType<typeof useToast>['say'];
  /** The fee line at the bottom. */
  children: ReactNode;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const [leaving, setLeaving] = useState<Choice | null>(null);
  const [busy, setBusy] = useState(false);
  const next = nextRideDay(data, now, startsOn);
  const thisWeek = weekStartOf(now.date);
  const [{ week, from }, setWeek] = useState<{ week: string; from?: 'left' | 'right' }>(() => ({ week: weekStartOf(next ?? now.date) }));
  const monday = week < thisWeek ? thisWeek : week;

  const store = async (date: string, every: boolean, choice: Choice, text: string) => {
    const before = choiceOn(data, date);
    setBusy(true);
    const problem = await save(date, every, choice);
    setBusy(false);
    if (problem) return say('error', problem);
    setEditing(null);
    setLeaving(null);
    const undo = async () => {
      const failed = await save(date, false, before!);
      say(failed ? 'error' : 'ok', failed ?? 'Changed back');
    };
    say('ok', text, !every && before && canUndo(data, date, before, choice, now) ? () => void undo() : undefined);
  };

  const when = next ? dayWord(next, now.date) : '';
  const near = when === 'today' || when === 'tomorrow';
  const choice = next ? choiceOn(data, next) : null;
  const away = choice !== null && isAway(choice);
  const usual = next ? data.week.get(weekdayNumber(next)) : undefined;
  const state = (kind: Kind) => (next ? legState(data, kind, next, now) : 'gone');
  const canChange = state('arrival') === 'open' || state('departure') === 'open';

  /** Instead of changing something: says why it can't be done now. */
  const unlocked = (change: () => void) => () => (locked ? say('warn', locked) : change());
  const notComing = unlocked(() => {
    const rest = withoutRides(data, next!, now);
    if (canUndo(data, next!, choice!, rest, now)) void store(next!, false, rest, `Marked not coming ${near ? when : `on ${when}`}`);
    else setLeaving(rest);
  });
  const comingBack = unlocked(() => {
    if (usual && !isAway(usual) && isValid(data, usual, next!)) void store(next!, false, usual, `You’re coming ${near ? when : `on ${when}`}`);
    else setEditing(next);
  });

  return (
    <main className="sd-body">
      <h1 className="sr-only">Rides</h1>
      {note}
      {next ? (
        <>
          <section aria-label="Next ride">
            <RoadCard
              day={near ? <><b>{when === 'today' ? 'Today' : 'Tomorrow'}</b>, {longDate(next)}</> : <b>{longDate(next)}</b>}
              stops={choice && !away ? roadStops(data, next, choice, state('arrival') === 'gone') : []}
            >
              {away && <h2 className="mt-1">You’re not coming</h2>}
              {!choice && <h2 className="mt-1">Choose your times</h2>}
            </RoadCard>
          </section>
          {KINDS.filter(([kind]) => state(kind) !== 'gone').map(([kind]) => <VanCard key={kind} data={data} date={next} choice={choice} kind={kind} />)}
          <div className="sd-two">
            {canChange && <button type="button" className="ee-btn ee-btn-ink" onClick={unlocked(() => setEditing(next))}>{choice ? 'Change' : 'Choose times'}</button>}
            {choice && !away && <button type="button" className="ee-btn ee-btn-secondary" disabled={busy} onClick={notComing}>{choice.arrival && state('arrival') === 'gone' ? 'No ride home' : 'Not coming'}</button>}
            {away && state('arrival') === 'open' && <button type="button" className="ee-btn ee-btn-secondary" disabled={busy} onClick={comingBack}>I’m coming</button>}
          </div>
          <div>
            <dl className="sd-rows sd-until">
              {/* A ride that has left needs no deadline. */}
              {KINDS.filter(([kind]) => !(choice?.[kind] && state(kind) === 'gone')).map(([kind]) => {
                const at = closesAt(data.settings, kind, next, timeById(data, choice?.[kind] ?? null));
                const open = state(kind) === 'open';
                const soon = open ? soonNote(at, now) : null;
                return (
                  <div key={kind}>
                    <dt>Change {kind}{open && ' until'}</dt>
                    <dd className={open ? undefined : 'sd-none'}>
                      {open ? (
                        <>
                          {formatClock(at.time)} {dayWord(at.date, now.date)}
                          {soon && <span className="sd-soon"> · {soon}</span>}
                        </>
                      ) : `Closed at ${formatClock(at.time)}`}
                    </dd>
                  </div>
                );
              })}
            </dl>
            <AskOffice row name={name} ride={rideInWords(data, next, choice)} />
          </div>
          {alerts}
        </>
      ) : (
        <section className="sd-card"><h2>No rides coming up</h2><p className="sd-sub mt-1">The office will add them here.</p><div className="mt-3.5"><AskOffice name={name} /></div></section>
      )}
      {!next && alerts}

      <section className="sd-card" aria-labelledby="my-week">
        <div className="sd-week-head">
          <div className="flex items-center gap-2">
            <h3 id="my-week">My week</h3>
            {monday > thisWeek && (
              <button
                type="button"
                className="sd-jump sd-appear"
                onClick={() => setWeek({ week: thisWeek, from: 'left' })}
              >
                This week
              </button>
            )}
          </div>
          <div className="sd-nav">
            <button type="button" aria-label="Week before" disabled={monday <= thisWeek} onClick={() => setWeek({ week: addDays(monday, -7), from: 'left' })}><Glyph name="chevron" size={18} className="rotate-180" /></button>
            <span aria-live="polite">{shortDate(monday)} to {shortDate(addDays(monday, Math.max(4, ...data.settings.days.map((day) => day - 1))))}</span>
            <button type="button" aria-label="Week after" disabled={addDays(monday, 13) > addDays(now.date, DAYS_AHEAD)} onClick={() => setWeek({ week: addDays(monday, 7), from: 'right' })}><Glyph name="chevron" size={18} /></button>
          </div>
        </div>
        <ul key={monday} className="sd-days sd-move" data-from={from}>
          {rideWeek(data.settings, monday).map((date) => {
            const notYet = Boolean(startsOn && date < startsOn);
            const rides = isRideDay(data, date) && !notYet;
            const open = rides && KINDS.some(([kind]) => legState(data, kind, date, now) !== 'gone');
            const past = rides && date < now.date;
            const rowChoice = rides && !past ? choiceOn(data, date) : null;
            const tone = !rowChoice ? 'warn' : isAway(rowChoice) ? 'off' : isValid(data, rowChoice, date) ? 'good' : 'bad';
            return (
              <li key={date}>
                <button type="button" data-past={past || undefined} disabled={!open} onClick={unlocked(() => setEditing(date))}>
                  <DayName date={date} today={now.date}>{rides && !past && <span className="sd-status-dot" data-tone={tone} aria-hidden="true" />}</DayName>
                  {!past && <span>{notYet ? 'Before your first ride' : !rides ? data.holidays.get(date) : <DayLine data={data} date={date} choice={rowChoice} home={home} />}</span>}
                  {rides && <DayEnd open={open} past={past} />}
                </button>
              </li>
            );
          })}
        </ul>
      </section>
      {children}

      {editing && <DaySheet date={editing} data={data} home={home} now={now} busy={busy} onClose={() => setEditing(null)} onSave={(every, picked) => void store(editing, every, picked, `${every ? 'Every ' : ''}${weekdayName(editing)} is saved`)} />}
      {leaving && (
        <Sheet title={`Not coming ${near ? when : `on ${when}`}?`} subtitle="It’s past the time to change, so you can’t undo this." onClose={() => setLeaving(null)}>
          <div className="sd-sheet">
            <button type="button" className="ee-btn ee-btn-ink" disabled={busy} onClick={() => void store(next!, false, leaving, `Marked not coming ${near ? when : `on ${when}`}`)}>Yes, not coming</button>
            <button type="button" className="ee-btn ee-btn-secondary" onClick={() => setLeaving(null)}>Keep my ride</button>
          </div>
        </Sheet>
      )}
    </main>
  );
}

/** The next ride in one line, for the message to the office. */
function rideInWords(data: RideData, date: string, choice: Choice | null) {
  if (!choice || isAway(choice)) return null;
  const [arrival, departure, stop] = [timeById(data, choice.arrival), timeById(data, choice.departure), stopOf(data, choice)];
  return [longDate(date), arrival && `arrival ${formatClock(arrival.time)}${stop ? ` from ${stop.name}` : ''}`, departure && inPlan(data, departure, date) && `departure ${formatClock(departure.time)}`].filter(Boolean).join(', ');
}

/** The day in order: when to be at the stop, the arrival, then the ride home. */
function roadStops(data: RideData, date: string, choice: Choice, left: boolean): RoadStop[] {
  const [arrival, departure, stop] = [timeById(data, choice.arrival), timeById(data, choice.departure), stopOf(data, choice)];
  const again = 'The office changed this time. Please choose again.';
  const arrivalOffered = isValid(data, { ...choice, departure: null });
  const departureOffered = isValid(data, { ...NOT_COMING, departure: choice.departure }, date);
  return [
    ...(arrival && stop && arrivalOffered && !left ? [{ name: <>Be at {stop.name}<span className="sr-only"> by </span></>, time: formatClock(stop.time), pickup: true }] : []),
    { name: 'Arrival', time: arrival ? formatClock(arrival.time) : null, note: arrival && (!arrivalOffered ? again : left ? 'This ride has left' : null), past: left },
    { name: 'Departure', time: departure && inPlan(data, departure, date) ? formatClock(departure.time) : null, note: departure && (!inPlan(data, departure, date) ? 'Other times this day. Please choose yours.' : !departureOffered ? again : vanOn(data, date, choice.departure) ? null : 'The office will arrange your van home') },
  ];
}

/** "Thu, 10 Dec" at the start of a row in a week list. */
export function DayName({ date, today, children }: { date: string; today: string; children?: ReactNode }) {
  return (
    <span>
      <b>{weekdayName(date, 'short')}</b>{children}
      <small data-today={date === today || undefined}>{date === today ? 'Today' : shortDate(date)}</small>
    </span>
  );
}

/** The end of a row: an arrow where a tap changes the day, or why it can't be changed. */
export function DayEnd({ open, past }: { open: boolean; past: boolean }) {
  if (open) return <span className="sd-go"><span className="sr-only">Change</span><Glyph name="chevron" size={16} /></span>;
  return <small>{past ? 'Done' : 'Closed'}</small>;
}

/** A day in the week list. */
function DayLine({ data, date, choice, home }: { data: RideData; date: string; choice: Choice | null; home: HomeStop | null }) {
  if (!choice) return <b>Choose your times</b>;
  if (isAway(choice)) return <b className="sd-none">Not coming</b>;
  if (!isValid(data, choice, date)) return <b className="sd-off">Choose again</b>;
  const arrival = timeById(data, choice.arrival);
  const departure = timeById(data, choice.departure);
  const stop = stopOf(data, choice);
  return (
    <>
      <span className="block">{arrival ? <><span className="sd-clock">{formatClock(arrival.time)}</span> <span className="sd-sub">arrival</span></> : <span className="sd-none">No arrival</span>}</span>
      {stop && stop.id !== home?.id && <small>from {stop.name}</small>}
      <span className="block">{departure ? <><span className="sd-clock">{formatClock(departure.time)}</span> <span className="sd-sub">departure</span></> : <span className="sd-none">No departure</span>}</span>
    </>
  );
}
