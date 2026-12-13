'use client';

import { useState } from 'react';
import Icon, { type IconName } from '@/components/ui/icons';
import { CheckTile } from '@/components/driver/kit';
import type { TripLeg } from '@/lib/ops/trip-messages';

export type VehicleCheck = {
  fuel_ok: boolean;
  tyres_ok: boolean;
  lights_ok: boolean;
  brakes_ok: boolean;
  mirrors_horn_ok: boolean;
  notes: string | null;
};
export type CheckKey = Exclude<keyof VehicleCheck, 'notes'>;

export const CHECK_ITEMS: { key: CheckKey; label: string; icon: IconName }[] = [
  { key: 'fuel_ok', label: 'Fuel', icon: 'fuel' },
  { key: 'tyres_ok', label: 'Tyres', icon: 'tyre' },
  { key: 'lights_ok', label: 'Lights', icon: 'bulb' },
  { key: 'brakes_ok', label: 'Brakes', icon: 'brake' },
  { key: 'mirrors_horn_ok', label: 'Mirrors & horn', icon: 'mirror' },
];

type Mark = 'ok' | 'bad';

function greeting(time: string) {
  if (time < '12:00') return 'Good morning';
  if (time < '17:00') return 'Good afternoon';
  return 'Good evening';
}

/** First screen of the day: check the van, then one big Start button. */
export default function StartScreen({
  name,
  time,
  leg,
  onLegChange,
  riderCount,
  firstPickup,
  check,
  checkAvailable,
  onSaveCheck,
  onStart,
  starting,
  onFuel,
  onLeave,
  onTomorrow,
  stops = [],
  morningDone = false,
}: {
  name: string;
  time: string;
  leg: TripLeg;
  onLegChange: (leg: TripLeg) => void;
  riderCount: number;
  firstPickup: string | null;
  check: VehicleCheck | null;
  /** False until the database update with vehicle checks is applied. */
  checkAvailable: boolean;
  onSaveCheck: (check: VehicleCheck) => Promise<boolean>;
  onStart: () => void;
  starting: boolean;
  onFuel: () => void;
  onLeave: () => void;
  onTomorrow: () => void;
  /** Students on this trip in order, for a look before starting. */
  stops?: { id: string; name: string; place: string | null; time: string | null }[];
  /** The morning trip is finished (for the day strip). */
  morningDone?: boolean;
}) {
  const [showStops, setShowStops] = useState(false);
  const [marks, setMarks] = useState<Partial<Record<CheckKey, Mark>>>({});
  const [reporting, setReporting] = useState(false);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);

  const needsCheck = checkAvailable && (!check || editing);
  const decided = CHECK_ITEMS.filter((item) => marks[item.key]).length;
  const left = CHECK_ITEMS.length - decided;
  const problems = check ? CHECK_ITEMS.filter((item) => !check[item.key]) : [];

  const save = async (next: Partial<Record<CheckKey, Mark>>) => {
    setSaving(true);
    const values = Object.fromEntries(CHECK_ITEMS.map((item) => [item.key, next[item.key] !== 'bad'])) as Omit<VehicleCheck, 'notes'>;
    const ok = await onSaveCheck({ ...values, notes: null });
    setSaving(false);
    if (ok) {
      setEditing(false);
      setReporting(false);
      setMarks({});
    }
  };

  const tap = (key: CheckKey) => {
    const next = { ...marks };
    const mark: Mark = reporting ? 'bad' : 'ok';
    if (next[key] === mark) delete next[key];
    else next[key] = mark;
    setMarks(next);
    // All five ticked OK: save straight away, no extra button to find.
    if (!reporting && CHECK_ITEMS.every((item) => next[item.key] === 'ok')) void save(next);
  };

  const ready = !needsCheck;
  const vanChecked = !checkAvailable || Boolean(check);
  const day: { label: string; state: 'done' | 'now' | 'next' }[] = [
    { label: 'Van check', state: vanChecked ? 'done' : 'now' },
    { label: 'Morning run', state: morningDone ? 'done' : leg === 'morning' && vanChecked ? 'now' : 'next' },
    { label: 'Return run', state: leg === 'evening' && vanChecked ? 'now' : 'next' },
  ];
  const firstPlace = stops[0]?.place?.split(',')[0] ?? null;
  // What each tile shows: the saved check, or the taps so far.
  const markOf = (key: CheckKey): Mark | undefined => (needsCheck ? marks[key] : check ? (check[key] ? 'ok' : 'bad') : undefined);

  return (
    <div className="d-rise flex flex-1 flex-col gap-5">
      <div>
        <h1 className="text-[28px] font-extrabold leading-tight tracking-tight">
          {greeting(time)}, {name}
        </h1>
        <p className="mt-0.5 text-[17px] text-[var(--d-muted)]">{ready ? `Ready for the ${leg === 'morning' ? 'morning' : 'return'} run` : 'Stage 1: Pre-trip inspection'}</p>
      </div>

      <ol aria-label="Your day" className="d-steps">
        {day.map((step, index) => (
          <li key={step.label} aria-current={step.state === 'now' ? 'step' : undefined} data-state={step.state}>
            {step.state === 'done' && <Icon name="check" size={15} strokeWidth={3} className="shrink-0" />}
            <span className="truncate">
              {step.state !== 'done' && `${index + 1}. `}
              {step.label}
            </span>
          </li>
        ))}
      </ol>

      <section aria-label="Today's trip" className="rounded-2xl border-2 border-[var(--d-gold)] bg-[var(--d-card)] p-4">
        <p className="text-[17px] leading-snug text-[var(--d-muted)]">
          <span className="font-bold text-[var(--d-ink)]">
            {riderCount} rider{riderCount === 1 ? '' : 's'}
          </span>
          {firstPickup && (
            <>
              {' · '}
              {leg === 'morning' ? 'First pickup' : 'Leave campus'} <span className="font-bold text-[var(--d-ink)]">{firstPickup}</span>
              {leg === 'morning' && firstPlace && <span> ({firstPlace})</span>}
            </>
          )}
        </p>
        <div role="group" aria-label="Which trip" className="mt-3 grid grid-cols-2 rounded-full border-2 border-[var(--d-line)] bg-[var(--d-bg)] p-[3px]">
          {(['morning', 'evening'] as const).map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={leg === value}
              onClick={() => onLegChange(value)}
              className={`d-press min-h-12 rounded-full text-[17px] font-bold ${leg === value ? 'bg-[var(--d-gold)] text-[#06080c]' : 'text-[var(--d-muted)]'}`}
            >
              {value === 'morning' ? 'Morning' : 'Return'}
            </button>
          ))}
        </div>
        {stops.length > 0 && (
          <button
            type="button"
            aria-expanded={showStops}
            onClick={() => setShowStops((open) => !open)}
            className="d-press -mb-2 mt-1.5 flex min-h-12 w-full items-center justify-center gap-2 text-base font-bold text-[var(--d-gold-text)]"
          >
            <Icon name="pin" size={18} />
            {showStops ? 'Hide stops' : `See the ${stops.length} stop${stops.length === 1 ? '' : 's'}`}
          </button>
        )}
        {showStops && stops.length > 0 && (
          <ol aria-label="Stops in order" className="d-rise mt-2 divide-y-2 divide-[var(--d-line)] border-t-2 border-[var(--d-line)]">
            {stops.map((stop, index) => (
              <li key={stop.id} className="flex min-h-14 items-center gap-3 py-2.5">
                <span className="ee-mono grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[var(--d-raised)] text-base font-semibold">{index + 1}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-lg font-bold">{stop.name}</span>
                  {stop.place && <span className="block truncate text-base text-[var(--d-muted)]">{stop.place}</span>}
                </span>
                {stop.time && <span className="ee-mono shrink-0 text-base font-semibold">{stop.time}</span>}
              </li>
            ))}
          </ol>
        )}
      </section>

      {checkAvailable && (
        <section aria-label="Van check">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 className="text-[13.5px] font-bold uppercase leading-snug min-[420px]:text-[15px] text-[var(--d-gold-text)]">{needsCheck && reporting ? 'Tap what is NOT OK' : '5-point vehicle safety check'}</h2>
            <p
              role="status"
              className={`shrink-0 rounded-full px-3 py-1 text-[13px] font-bold uppercase ${
                problems.length && !needsCheck ? 'bg-[rgba(248,113,113,0.16)] text-[var(--d-bad-text)]' : !needsCheck ? 'bg-[var(--d-good-soft)] text-[var(--d-good-text)]' : 'bg-[var(--d-raised)] text-[var(--d-muted)]'
              }`}
            >
              {saving ? 'Saving…' : needsCheck ? (reporting ? 'Reporting' : `${decided} of ${CHECK_ITEMS.length}`) : problems.length ? 'Office told' : 'All passed'}
            </p>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            {CHECK_ITEMS.map((item, index) => (
              <CheckTile
                key={item.key}
                icon={item.icon}
                label={item.label}
                mark={markOf(item.key)}
                disabled={saving}
                locked={!needsCheck}
                onClick={() => tap(item.key)}
                className={index === CHECK_ITEMS.length - 1 ? 'col-span-2' : ''}
              />
            ))}
          </div>
          {!needsCheck ? (
            <button type="button" onClick={() => setEditing(true)} className="d-press mt-1 min-h-11 w-full text-base font-semibold text-[var(--d-muted)]">
              Change the check
            </button>
          ) : reporting ? (
            <div className="mt-3 grid gap-2">
              <button
                type="button"
                disabled={saving || !CHECK_ITEMS.some((item) => marks[item.key] === 'bad')}
                onClick={() => void save(marks)}
                className="d-press min-h-16 rounded-2xl bg-[var(--d-bad-fill)] text-lg font-bold text-white disabled:opacity-50"
              >
                Tell the office
              </button>
              <button type="button" onClick={() => { setReporting(false); setMarks({}); }} className="d-press min-h-12 text-base font-semibold text-[var(--d-muted)]">
                Cancel
              </button>
            </div>
          ) : (
            <button type="button" onClick={() => { setReporting(true); setMarks({}); }} className="d-press mt-2.5 flex min-h-[54px] w-full items-center justify-center gap-2 rounded-2xl border-2 border-[var(--d-bad-line)] text-[17px] font-bold text-[var(--d-bad-text)]">
              <Icon name="alert" size={21} /> Something is not OK
            </button>
          )}
        </section>
      )}

      <div className="mt-auto grid gap-3 pt-1">
        {!ready && (
          <p className="text-center text-base text-[var(--d-muted)]">{left === CHECK_ITEMS.length ? `Tap all ${left} to check the van` : `Check ${left} more item${left === 1 ? '' : 's'}`}</p>
        )}
        <button
          type="button"
          onClick={onStart}
          disabled={!ready || starting}
          aria-busy={starting}
          className="d-press d-big flex min-h-[88px] items-center justify-center gap-3 rounded-2xl bg-[var(--d-gold)] px-3 text-[23px] font-extrabold tracking-wide text-[#06080c] disabled:bg-[var(--d-line)] disabled:text-[var(--d-muted)]"
        >
          {starting ? 'STARTING…' : `START ${leg === 'morning' ? 'MORNING' : 'RETURN'} TRIP`}
          {!starting && <Icon name="arrow-right" size={28} strokeWidth={2.4} />}
        </button>
        <div className="grid grid-cols-3 gap-2.5">
          <SmallAction icon="fuel" label="Log fuel" onClick={onFuel} />
          <SmallAction icon="calendar" label="Request leave" onClick={onLeave} />
          <SmallAction icon="list" label="Tomorrow’s list" onClick={onTomorrow} />
        </div>
      </div>
    </div>
  );
}

function SmallAction({ icon, label, onClick }: { icon: IconName; label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="d-press flex min-h-[78px] flex-col items-center justify-center gap-1.5 rounded-2xl border-2 border-[var(--d-line)] bg-[var(--d-card)] px-1 text-[14px] font-semibold leading-tight">
      <Icon name={icon} size={25} className="text-[var(--d-muted)]" />
      {label}
    </button>
  );
}
