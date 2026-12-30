'use client';

import { useRef, useState } from 'react';
import { StopPicker } from '@/components/student/picks';
import Icon from '@/components/ui/icons';
import { addDays } from '@/lib/date/pakistan';
import { closesAt, isRideDay, legState, missingFrom, nth, stopFor, timeById, timesOf, toChoice, weekdayName, weekdayNumber, type Choice, type Draft, type Kind, type Now, type RideData } from '@/lib/rides';
import { formatClock } from '@/lib/settings/operations';
import type { HomeStop } from '@/lib/student/use-rides';

const NONE = 'none';
/** A Monday, only to name the weekdays. */
const MONDAY = '2026-12-21';

/** The first visit: an arrival and a departure for each day of the week, from the office's times. */
export default function FirstWeek({ data, home, now, onSave }: { data: RideData; home: HomeStop | null; now: Now; onSave: (week: Map<number, Choice>, text: string) => Promise<void> }) {
  const arrivals = timesOf(data, 'arrival');
  const [legs, setLegs] = useState<Map<number, Pick<Draft, Kind>>>(() => {
    const first = arrivals.find((time) => time.stops.some((stop) => stop.id === home?.id))?.id;
    return new Map(data.settings.days.map((day) => [day, { arrival: first, departure: undefined }]));
  });
  // One stop for each arrival that doesn't stop at their own.
  const [stops, setStops] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  // The days they changed themselves: copying the first day leaves those as they are.
  const [own, setOwn] = useState<ReadonlySet<number>>(new Set());
  const [copied, setCopied] = useState(false);
  const grid = useRef<HTMLDivElement>(null);

  const draftOf = (day: number): Draft => {
    const leg = legs.get(day) ?? { arrival: undefined, departure: undefined };
    return { ...leg, stop: leg.arrival ? stopFor(data, leg.arrival, home?.id ?? null, stops[leg.arrival]) : null };
  };
  const pick = (day: number, kind: Kind, value: string) => {
    const id = value === NONE ? null : value;
    const leg = { ...legs.get(day)!, [kind]: id };
    // Not coming usually means the whole day; the departure can still be changed.
    if (kind === 'arrival') leg.departure = id === null ? null : (leg.departure ?? undefined);
    setLegs(new Map(legs).set(day, leg));
    setOwn(new Set(own).add(day));
  };

  const [firstDay, ...otherDays] = data.settings.days;
  const first = legs.get(firstDay);
  /** The other days as the first one; undefined while there is nothing useful to copy. */
  const asFirst = () => {
    if (first?.arrival === undefined || first.departure === undefined || (first.arrival === null && first.departure === null)) return;
    const next = new Map(legs);
    for (const day of otherDays) {
      const leg = legs.get(day);
      next.set(day, own.has(day) ? { arrival: leg?.arrival === undefined ? first.arrival : leg.arrival, departure: leg?.departure === undefined ? first.departure : leg.departure } : first);
    }
    return otherDays.some((day) => (['arrival', 'departure'] as const).some((kind) => next.get(day)![kind] !== legs.get(day)?.[kind])) ? next : undefined;
  };
  const same = asFirst();

  const missing = data.settings.days.map((day) => missingFrom(draftOf(day)));
  const elsewhere = arrivals.filter((time) => stopFor(data, time.id, home?.id ?? null) === null && [...legs.values()].some((leg) => leg.arrival === time.id));

  const save = async () => {
    const week = new Map(data.settings.days.map((day) => [day, toChoice(draftOf(day))]));
    const tomorrow = addDays(now.date, 1);
    const late = isRideDay(data, tomorrow) && legState(data, 'arrival', tomorrow, now) !== 'open' && week.get(weekdayNumber(tomorrow))?.arrival;
    setBusy(true);
    await onSave(week, late ? `Your times are saved. Tomorrow’s arrival closed at ${formatClock(closesAt(data.settings, 'arrival', tomorrow).time)}, so it’s not included.` : 'Your times are saved');
    setBusy(false);
  };

  return (
    <main className="sd-body">
      <div>
        <h1>Your weekly times</h1>
        <p className="sd-sub mt-1">Choose once. You can change any day later.</p>
      </div>
      <section className="sd-card" aria-label="Times for each day">
        <div ref={grid} className="sd-week">
          <span />
          <b>Arrival</b>
          <b>Departure</b>
          {data.settings.days.map((day) => {
            const name = weekdayName(addDays(MONDAY, day - 1), 'short');
            return [
              <b key={name}>{name}</b>,
              ...(['arrival', 'departure'] as const).map((kind) => {
                const value = legs.get(day)?.[kind];
                return (
                  <select key={`${name} ${kind}`} aria-label={`${name}, ${kind}`} value={value === undefined ? '' : (value ?? NONE)} onChange={(event) => pick(day, kind, event.target.value)}>
                    {value === undefined && <option value="" disabled>Choose</option>}
                    {timesOf(data, kind).map((time) => <option key={time.id} value={time.id}>{formatClock(time.time)}</option>)}
                    <option value={NONE}>Not coming</option>
                  </select>
                );
              }),
              day === firstDay && same && (
                <button
                  key="same"
                  type="button"
                  className="sd-copy sd-appear"
                  onClick={() => {
                    setLegs(same);
                    setCopied(true);
                    // The button goes away, so the keyboard carries on at the next day.
                    grid.current?.querySelectorAll('select')[2]?.focus({ preventScroll: true });
                  }}
                >
                  <Icon name="copy" size={15} /> Copy {weekdayName(addDays(MONDAY, day - 1))} to the other days
                </button>
              ),
            ];
          })}
        </div>
        <p className="sr-only" role="status">{copied && !same ? 'Copied to the other days' : ''}</p>
      </section>
      {elsewhere.map((time) => (
        <StopPicker key={time.id} arrival={timeById(data, time.id)!} name={`${nth(arrivals.indexOf(time))} shift`} home={home} value={stops[time.id] ?? null} onPick={(stop) => setStops({ ...stops, [time.id]: stop })} />
      ))}
      <p className="sd-info">The office uses these times to arrange your van home.</p>
      <button type="button" className="ee-btn ee-btn-sun sd-save" disabled={busy || missing.some(Boolean)} onClick={() => void save()}>
        {busy ? 'Saving…' : missing.some((part) => part && part !== 'stop') ? 'Choose for every day' : missing.includes('stop') ? 'Choose a stop first' : 'Save my times'}
      </button>
    </main>
  );
}
