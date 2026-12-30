'use client';

import { useState } from 'react';
import { formatClock } from '@/lib/settings/operations';
import type { RideStop, RideTime } from '@/lib/rides';
import type { HomeStop } from '@/lib/student/use-rides';

type Value = string | null;

/** Buttons where one is picked. */
export function Chips<T extends Value>({ label, options, value, onPick }: { label: string; options: { value: T; text: string; small?: string }[]; value: T | undefined; onPick: (value: T) => void }) {
  return (
    <div role="group" aria-label={label} className="sd-chips">
      {options.map((option) => (
        <button key={String(option.value)} type="button" aria-pressed={option.value === value} onClick={() => onPick(option.value)}>
          {option.small && <span className="block">{option.small}</span>}
          {option.text}
        </button>
      ))}
    </div>
  );
}

/** Where they get on: their own stop when the arrival goes there, any other from a list. */
export function StopPicker({ arrival, name, home, value, onPick }: { arrival: RideTime; name: string; home: HomeStop | null; value: string | null; onPick: (stop: string) => void }) {
  const [elsewhere, setElsewhere] = useState(false);
  const own = arrival.stops.find((stop) => stop.id === home?.id);
  const label = `Where you get on, ${name}`;

  if (own && own.id === value && !elsewhere) {
    return (
      <div role="group" aria-label={label}>
        <h3>Where you get on</h3>
        <p className="sd-stop">
          <span>
            {own.name}
            <small>Your stop</small>
          </span>
          <b>{formatClock(own.time)}</b>
        </p>
        {arrival.stops.length > 1 && <button type="button" className="sd-link" onClick={() => setElsewhere(true)}>Get on somewhere else</button>}
      </div>
    );
  }

  const near = arrival.stops.filter((stop) => home?.area && stop.area === home.area);
  const options = (stops: RideStop[]) => stops.map((stop) => <option key={stop.id} value={stop.id}>{formatClock(stop.time)} · {stop.name}</option>);
  return (
    <div role="group" aria-label={label}>
      {home && !own ? <p className="sd-warn"><b>The {name} doesn’t stop at {home.name}.</b> Choose where you’ll get on.</p> : <h3>{home ? 'Where you get on' : label}</h3>}
      <select className="mt-2" aria-label={`Stop, ${name}`} value={value ?? ''} autoFocus={elsewhere} onChange={(event) => onPick(event.target.value)}>
        {!value && <option value="" disabled>Choose a stop</option>}
        {near.length > 0 && near.length < arrival.stops.length ? (
          <>
            <optgroup label="Your area">{options(near)}</optgroup>
            <optgroup label="Other areas">{options(arrival.stops.filter((stop) => !near.includes(stop)))}</optgroup>
          </>
        ) : options(arrival.stops)}
      </select>
    </div>
  );
}
