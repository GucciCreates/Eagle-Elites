'use client';

import { useRef, useState, type ReactNode } from 'react';
import { Sheet } from '@/components/onboarding/photo-ui';
import DaySheet from '@/components/student/day-sheet';
import { Chips } from '@/components/student/picks';
import { DayEnd, DayName } from '@/components/student/rides-page';
import VanCard from '@/components/student/van-card';
import type { useToast } from '@/components/ui/toast';
import { weekStartOf } from '@/lib/date/pakistan';
import {
  canUndo, choiceOn, closesAt, dayWord, isRideDay, legState, longDate, movedFrom, nextDepartureDay, offered, openTimes, rideWeek, shortDate, timeById, vanOn, weekdayName, type Choice, type Now, type RideData,
} from '@/lib/rides';
import { formatClock } from '@/lib/settings/operations';
import type { HomeStop } from '@/lib/student/use-rides';

/** Only the ride home: one tap on a time saves it for that day. The usual week and arrivals are changed under Rides. */
export default function DeparturePage({ data, home, now, startsOn, locked, note, save, say }: {
  data: RideData;
  home: HomeStop | null;
  now: Now;
  /** First day they ride, set by the office. */
  startsOn: string | null;
  /** Why nothing can be changed now, for example without internet. */
  locked: string | null;
  note: ReactNode;
  save: (date: string, every: boolean, choice: Choice) => Promise<string | null>;
  say: ReturnType<typeof useToast>['say'];
}) {
  const [picked, setPicked] = useState<string | null>(null);
  /** The time just tapped, shown as chosen while it saves. */
  const [saving, setSaving] = useState<{ departure: string | null } | null>(null);
  const [asking, setAsking] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);

  const open = (date: string) => isRideDay(data, date) && !(startsOn && date < startsOn) && legState(data, 'departure', date, now) !== 'gone';
  const date = picked && open(picked) ? picked : nextDepartureDay(data, now, startsOn);
  const choice = date ? choiceOn(data, date) : null;
  const time = timeById(data, choice?.departure ?? null);
  const times = date ? openTimes(data, 'departure', date, now) : [];
  /** What they picked, when the office cancelled it for that day. */
  const original = date ? movedFrom(data, date) : null;
  const cancelled = date && data.moved?.has(`${date}|${original}`) ? timeById(data, original) : undefined;
  const plan = date ? data.plans?.get(date) : undefined;
  /** What they had isn't offered on this day: they pick again. */
  const again = Boolean(date && time && !offered(data, time, date));

  const word = date ? dayWord(date, now.date) : '';
  const near = word === 'today' || word === 'tomorrow';
  const when = date && !near ? `on ${weekdayName(date)}` : word;

  const store = async (every: boolean, next: Choice, text: string) => {
    const before = choice;
    setSaving({ departure: next.departure });
    const problem = await save(date!, every, next);
    setSaving(null);
    if (problem) return say('error', problem);
    setAsking(false);
    setChoosing(false);
    const undo = async () => {
      const failed = await save(date!, false, before!);
      say(failed ? 'error' : 'ok', failed ?? 'Changed back');
    };
    say('ok', text, !every && before && canUndo(data, date!, before, next, now) ? () => void undo() : undefined);
  };
  const goHome = (departure: string | null) => {
    if (locked) return say('warn', locked);
    if (saving || !choice || departure === choice.departure) return;
    void store(false, { ...choice, departure }, departure ? `Going home at ${formatClock(timeById(data, departure)!.time)} ${when}` : `No ride home ${when}`);
  };
  const show = (day: string) => {
    setPicked(day);
    window.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
    heading.current?.focus({ preventScroll: true });
  };

  if (!date) {
    return (
      <main className="sd-body">
        <h1 className="sr-only">Departure</h1>
        {note}
        <section className="sd-card"><h2>No departures coming up</h2><p className="sd-sub mt-1">The office will add them here.</p></section>
      </main>
    );
  }

  const closes = closesAt(data.settings, 'departure', date, time);
  const isOpen = legState(data, 'departure', date, now) === 'open';
  const weekDays = rideWeek(data.settings, date);
  return (
    <main className="sd-body">
      <h1 className="sr-only">Departure</h1>
      {note}
      {weekDays.length > 1 && (
        <div className="sd-daystrip ee-no-bar" role="group" aria-label="Switch day">
          {weekDays.map((day) => {
            const active = day === date;
            const available = open(day);
            return (
              <button
                key={day}
                type="button"
                disabled={!available}
                aria-pressed={active}
                onClick={() => setPicked(day)}
              >
                <span>{weekdayName(day, 'short')}</span>
                <small>{day.slice(8).replace(/^0/, '')}</small>
              </button>
            );
          })}
        </div>
      )}
      <section key={date} className="sd-card sd-appear" aria-label="Next departure">
        <p>{near ? <><b>{word === 'today' ? 'Today' : 'Tomorrow'}</b>, {longDate(date)}</> : <b>{longDate(date)}</b>}</p>
        <h2 ref={heading} tabIndex={-1} className="mt-1 outline-none">{choice && !isOpen ? `Going home at ${formatClock(time!.time)}` : 'When do you want to go home?'}</h2>
        {cancelled && time && <p className="sd-warn mt-3"><b>The {formatClock(cancelled.time)} departure is cancelled.</b> You now go at {formatClock(time.time)}.</p>}
        {!choice ? (
          <button type="button" className="ee-btn ee-btn-ink mt-3.5 w-full" onClick={() => (locked ? say('warn', locked) : setChoosing(true))}>Choose times</button>
        ) : isOpen ? (
          <>
            {again && <p className="sd-warn mt-3">{plan ? <><b>Other times this day: {plan.name}.</b> Please choose yours.</> : 'The office changed this time. Please choose again.'}</p>}
            <div className="mt-3.5">
              <Chips
                label="Departure"
                options={[...times.map((item) => ({ value: item.id as string | null, text: formatClock(item.time) })), { value: null, text: 'Not coming' }]}
                value={saving ? saving.departure : again ? undefined : choice.departure}
                onPick={goHome}
              />
            </div>
            <p className="sd-sub mt-3">Tap a time to save it for this {weekdayName(date)} only.</p>
          </>
        ) : (
          <>
            <p className="sd-warn mt-3"><b>Closed at {formatClock(closes.time)}.</b> {vanOn(data, date, choice.departure) ? 'Ask the office if you need another time.' : 'The office will arrange your van home.'}</p>
            <button type="button" className="ee-btn ee-btn-secondary mt-3 w-full" onClick={() => (locked ? say('warn', locked) : setAsking(true))}>No ride home</button>
          </>
        )}
      </section>
      <VanCard data={data} date={date} choice={choice} kind="departure" />
      {isOpen && <dl className="sd-rows sd-until"><div><dt>Change departure until</dt><dd>{formatClock(closes.time)} {dayWord(closes.date, now.date)}</dd></div></dl>}

      <section className="sd-card" aria-labelledby="my-departures">
        <div className="sd-spread flex-wrap !gap-y-0">
          <h3 id="my-departures">My departures</h3>
          <span className="sd-sub">{shortDate(rideWeek(data.settings, date)[0])} to {shortDate(rideWeek(data.settings, date).at(-1)!)}</span>
        </div>
        <ul key={weekStartOf(date)} className="sd-days mt-1">
          {rideWeek(data.settings, date).map((day) => {
            const notYet = Boolean(startsOn && day < startsOn);
            const rides = isRideDay(data, day) && !notYet;
            const past = rides && day < now.date;
            return (
              <li key={day}>
                <button type="button" data-past={past || undefined} disabled={!open(day)} aria-current={day === date ? 'date' : undefined} onClick={() => show(day)}>
                  <DayName date={day} today={now.date} />
                  {!past && <span>{notYet ? 'Before your first ride' : !rides ? data.holidays.get(day) : <Going data={data} date={day} choice={choiceOn(data, day)} />}</span>}
                  {rides && !(day === date && open(day)) && <DayEnd open={open(day)} past={past} />}
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      {choosing && <DaySheet date={date} data={data} home={home} now={now} busy={saving !== null} onClose={() => setChoosing(false)} onSave={(every, next) => void store(every, next, `${every ? 'Every ' : ''}${weekdayName(date)} is saved`)} />}
      {asking && (
        <Sheet title={`No ride home ${when}?`} subtitle="It’s past the time to change, so you can’t undo this." onClose={() => setAsking(false)}>
          <div className="sd-sheet">
            <button type="button" className="ee-btn ee-btn-ink" disabled={saving !== null} onClick={() => void store(false, { ...choice!, departure: null }, `No ride home ${when}`)}>Yes, no ride home</button>
            <button type="button" className="ee-btn ee-btn-secondary" onClick={() => setAsking(false)}>Keep my ride</button>
          </div>
        </Sheet>
      )}
    </main>
  );
}

function Going({ data, date, choice }: { data: RideData; date: string; choice: Choice | null }) {
  const time = timeById(data, choice?.departure ?? null);
  if (!choice) return <b>Choose your times</b>;
  if (!time) return <span className="sd-none">{choice.arrival ? 'No ride home' : 'Not coming'}</span>;
  return offered(data, time, date) ? <b>{formatClock(time.time)}</b> : <b className="sd-off">Choose again</b>;
}
