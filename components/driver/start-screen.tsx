'use client';

import { useState } from 'react';
import Icon, { type IconName } from '@/components/ui/icons';
import { Tile } from '@/components/driver/kit';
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
  { key: 'mirrors_horn_ok', label: 'Mirrors, horn', icon: 'mirror' },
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
  vehicleNumber,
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
}: {
  name: string;
  time: string;
  leg: TripLeg;
  onLegChange: (leg: TripLeg) => void;
  vehicleNumber: string | null;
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
}) {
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

  return (
    <div className="d-rise flex flex-1 flex-col gap-5">
      <div>
        <p className="text-lg text-[var(--d-muted)]">{greeting(time)}</p>
        <h1 className="text-[34px] font-extrabold leading-tight tracking-tight">{name}</h1>
      </div>

      <section aria-label="Today's trip" className="flex items-center gap-4 rounded-3xl border-2 border-[var(--d-line)] bg-[var(--d-card)] p-5">
        <div className="min-w-0 flex-1">
          <div role="group" aria-label="Which trip" className="inline-flex rounded-xl bg-[var(--d-raised)] p-1">
            {(['morning', 'evening'] as const).map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={leg === value}
                onClick={() => onLegChange(value)}
                className={`d-press min-h-10 rounded-lg px-3 text-sm font-bold ${leg === value ? 'bg-[var(--d-gold)] text-[#06080c]' : 'text-[var(--d-muted)]'}`}
              >
                {value === 'morning' ? 'Morning' : 'Evening'}
              </button>
            ))}
          </div>
          <p className="mt-3 text-2xl font-bold">
            {riderCount} student{riderCount === 1 ? '' : 's'}
          </p>
          {firstPickup && <p className="mt-0.5 text-base text-[var(--d-muted)]">{leg === 'morning' ? `First pickup ${firstPickup}` : `Leave campus ${firstPickup}`}</p>}
        </div>
        {vehicleNumber && (
          <span className="ee-mono shrink-0 rounded-xl border-2 border-[var(--d-ink)] px-3 py-2 text-center text-lg font-semibold leading-tight">
            {vehicleNumber}
          </span>
        )}
      </section>

      {needsCheck ? (
        <section aria-labelledby="van-check-title">
          <div className="mb-3 flex items-end justify-between gap-3">
            <h2 id="van-check-title" className="text-xl font-bold">
              {reporting ? 'Tap what is NOT OK' : 'Check your van'}
            </h2>
            {saving && <span className="text-sm text-[var(--d-muted)]">Saving…</span>}
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            {CHECK_ITEMS.map((item, index) => (
              <div key={item.key} className={index === CHECK_ITEMS.length - 1 ? 'col-span-2' : undefined}>
                <Tile
                  icon={item.icon}
                  label={item.label}
                  on={Boolean(marks[item.key])}
                  tone={marks[item.key] === 'bad' ? 'bad' : 'good'}
                  disabled={saving}
                  onClick={() => tap(item.key)}
                />
              </div>
            ))}
          </div>
          {reporting ? (
            <div className="mt-3 grid gap-2">
              <button
                type="button"
                disabled={saving || !CHECK_ITEMS.some((item) => marks[item.key] === 'bad')}
                onClick={() => void save(marks)}
                className="d-press min-h-16 rounded-2xl bg-[var(--d-bad-line)] text-lg font-bold text-white disabled:opacity-50"
              >
                Tell the office
              </button>
              <button type="button" onClick={() => { setReporting(false); setMarks({}); }} className="d-press min-h-12 text-base font-semibold text-[var(--d-muted)]">
                Cancel
              </button>
            </div>
          ) : (
            <button type="button" onClick={() => { setReporting(true); setMarks({}); }} className="d-press mt-3 flex min-h-12 w-full items-center justify-center gap-2 text-base font-semibold text-[var(--d-bad-text)]">
              <Icon name="alert" size={20} /> Something is not OK
            </button>
          )}
        </section>
      ) : checkAvailable && check ? (
        <section
          aria-label="Van check"
          className={`flex items-center gap-3 rounded-2xl border-2 p-4 ${problems.length ? 'border-[var(--d-bad-line)] bg-[rgba(248,113,113,0.1)]' : 'border-[var(--d-good)] bg-[var(--d-good-soft)]'}`}
        >
          <Icon name={problems.length ? 'alert' : 'check'} size={26} strokeWidth={2.4} className={problems.length ? 'text-[var(--d-bad-text)]' : 'text-[var(--d-good-text)]'} />
          <p className="min-w-0 flex-1 text-lg font-bold">
            {problems.length ? `Office told: ${problems.map((item) => item.label).join(', ')}` : 'Van checked'}
          </p>
          <button type="button" onClick={() => setEditing(true)} className="d-press min-h-11 rounded-xl px-3 text-base font-semibold text-[var(--d-muted)]">
            Change
          </button>
        </section>
      ) : null}

      <div className="mt-auto grid gap-3 pt-2">
        <p className="text-center text-base text-[var(--d-muted)]">
          {ready ? 'Students get a WhatsApp when you start' : `Tap all ${left} to check the van`}
        </p>
        <button
          type="button"
          onClick={onStart}
          disabled={!ready || starting}
          aria-busy={starting}
          className="d-press flex min-h-[84px] items-center justify-center gap-3 rounded-3xl bg-[var(--d-gold)] text-[26px] font-extrabold tracking-wide text-[#06080c] shadow-[0_14px_34px_rgba(232,187,64,0.25)] disabled:bg-[var(--d-line)] disabled:text-[var(--d-muted)] disabled:shadow-none"
        >
          <Icon name="play" size={28} fill="currentColor" strokeWidth={0} />
          {starting ? 'STARTING…' : 'START TRIP'}
        </button>
        <div className="grid grid-cols-3 gap-2">
          <SmallAction icon="fuel" label="Fuel" onClick={onFuel} />
          <SmallAction icon="calendar" label="Day off" onClick={onLeave} />
          <SmallAction icon="users" label="Tomorrow" onClick={onTomorrow} />
        </div>
      </div>
    </div>
  );
}

function SmallAction({ icon, label, onClick }: { icon: IconName; label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="d-press flex min-h-16 flex-col items-center justify-center gap-1 rounded-2xl border-2 border-[var(--d-line)] text-sm font-bold">
      <Icon name={icon} size={22} />
      {label}
    </button>
  );
}
