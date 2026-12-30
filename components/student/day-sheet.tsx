'use client';

import { useState } from 'react';
import { Sheet } from '@/components/onboarding/photo-ui';
import { Chips, StopPicker } from '@/components/student/picks';
import { choiceOn, closesAt, draftFor, everyWeek, legState, longDate, missingFrom, nth, openTimes, stopFor, stopOf, timeById, timesOf, toChoice, weekdayName, weekdayNumber, type Choice, type Kind, type Now, type RideData } from '@/lib/rides';
import { formatClock } from '@/lib/settings/operations';
import type { HomeStop } from '@/lib/student/use-rides';

const NOT_COMING = { value: null, text: 'Not coming' };

/** One day's arrival and departure, saved for that day or for every week. */
export default function DaySheet({ date, data, home, now, busy, onSave, onClose }: {
  date: string;
  data: RideData;
  home: HomeStop | null;
  now: Now;
  busy: boolean;
  onSave: (every: boolean, choice: Choice) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(() => draftFor(data, date, now));
  /** This date has its own departure times, so it can't stand for every week. */
  const plan = data.plans?.get(date);
  const [wantsEvery, setEvery] = useState(() => !data.week.has(weekdayNumber(date)));
  const every = wantsEvery && !plan;
  const day = weekdayName(date);
  const current = choiceOn(data, date);
  const usual = data.week.get(weekdayNumber(date));
  const arrivals = timesOf(data, 'arrival');
  const arrival = timeById(data, draft.arrival ?? null);
  const missing = missingFrom(draft);
  const nextChoice = missing === null ? (every ? everyWeek(data, date, toChoice(draft), now) : toChoice(draft)) : null;
  const baseline = every ? usual : current;
  const unchanged = Boolean(
    nextChoice &&
    baseline &&
    baseline.arrival === nextChoice.arrival &&
    baseline.stop === nextChoice.stop &&
    baseline.departure === nextChoice.departure,
  );

  /** After the deadline: what it is now, and "not coming" while the van hasn't left. */
  const closed = (kind: Kind) => {
    const time = timeById(data, current?.[kind] ?? null);
    const stop = kind === 'arrival' && current ? stopOf(data, current) : undefined;
    const open = legState(data, kind, date, now) === 'closed';
    return (
      <>
        <p className="sd-warn mt-2">
          <b>Closed at {formatClock(closesAt(data.settings, kind, date, time).time)}.</b> {time ? `You’re on the ${formatClock(time.time)}${stop ? ` from ${stop.name}` : ''}.` : 'You’re not coming.'}
        </p>
        {open && time && (
          <>
            <Chips label={kind === 'arrival' ? 'Arrival' : 'Departure'} options={[{ value: time.id as string | null, text: formatClock(time.time) }, NOT_COMING]} value={draft[kind]} onPick={(id) => setDraft(kind === 'arrival' ? { ...draft, arrival: id, stop: id && current!.stop } : { ...draft, departure: id })} />
            {draft[kind] === null && <p className="sd-off mt-2 text-[15px]">You can’t change this back after you save.</p>}
          </>
        )}
      </>
    );
  };

  return (
    <Sheet title={longDate(date)} onClose={onClose}>
      <div className="sd-sheet">
        <div>
          <div className="sd-title"><h3>Arrival</h3>{legState(data, 'arrival', date, now) === 'open' && <p className="sd-sub">When you reach the university</p>}</div>
          {legState(data, 'arrival', date, now) !== 'open' ? closed('arrival') : (
            <Chips
              label="Arrival"
              options={[...arrivals.map((time, index) => ({ value: time.id as string | null, small: `${nth(index)} shift`, text: formatClock(time.time) })), NOT_COMING]}
              value={draft.arrival}
              onPick={(id) => setDraft({ ...draft, arrival: id, stop: stopFor(data, id, home?.id ?? null, draft.stop) })}
            />
          )}
        </div>
        {arrival && legState(data, 'arrival', date, now) === 'open' && (
          <div key={arrival.id} className="sd-appear"><StopPicker arrival={arrival} name={`${nth(arrivals.indexOf(arrival))} shift`} home={home} value={draft.stop} onPick={(stop) => setDraft({ ...draft, stop })} /></div>
        )}
        <div>
          <div className="sd-title"><h3>Departure</h3>{legState(data, 'departure', date, now) === 'open' && <p className="sd-sub">{plan ? `Other times this day: ${plan.name}` : 'When you want to go home'}</p>}</div>
          {legState(data, 'departure', date, now) !== 'open' ? closed('departure') : (
            <Chips label="Departure" options={[...(every ? timesOf(data, 'departure') : openTimes(data, 'departure', date, now)).map((time) => ({ value: time.id as string | null, text: formatClock(time.time) })), NOT_COMING]} value={draft.departure} onPick={(departure) => setDraft({ ...draft, departure })} />
          )}
        </div>
        <div className="sd-foot sd-foot-scope">
          {!plan && <Chips label="Change it for" options={[{ value: 'day', text: `Only this ${day}` }, { value: 'every', text: `Every ${day}` }]} value={every ? 'every' : 'day'} onPick={(value) => setEvery(value === 'every')} />}
          <button type="button" className="ee-btn ee-btn-sun sd-save" disabled={busy || missing !== null || unchanged} onClick={() => nextChoice && onSave(every, nextChoice)}>
            {busy ? 'Saving…' : missing ? `Choose ${missing === 'arrival' ? 'an' : 'a'} ${missing} first` : unchanged ? 'No changes' : 'Save'}
          </button>
        </div>
      </div>
    </Sheet>
  );
}
