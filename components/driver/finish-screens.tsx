'use client';

import Icon, { type IconName } from '@/components/ui/icons';
import type { TripLeg } from '@/lib/ops/trip-messages';

/** Everyone picked up (or dropped off): one button to finish. */
export function ArriveScreen({ leg, onBoard, onFinish, busy, onProblem }: { leg: TripLeg; onBoard: number; onFinish: () => void; busy: boolean; onProblem: () => void }) {
  const morning = leg === 'morning';
  return (
    <div className="d-rise flex flex-1 flex-col items-center justify-center gap-4 text-center">
      <span className="d-pop grid h-28 w-28 place-items-center rounded-full border-2 border-[var(--d-gold)] bg-[rgba(232,187,64,0.14)] text-[var(--d-gold)]">
        <Icon name={morning ? 'flag' : 'home'} size={54} strokeWidth={1.8} />
      </span>
      <h1 className="text-[30px] font-extrabold tracking-tight">{morning ? 'Drive to campus' : 'All dropped off'}</h1>
      {morning && <p className="text-lg text-[var(--d-muted)]">{onBoard} student{onBoard === 1 ? '' : 's'} on board</p>}
      <button
        type="button"
        onClick={onFinish}
        disabled={busy}
        aria-busy={busy}
        className="d-press mt-6 min-h-[88px] w-full rounded-[26px] bg-[var(--d-gold)] text-[26px] font-extrabold text-[#06080c] disabled:opacity-60"
      >
        {morning ? 'WE ARRIVED' : 'FINISH TRIP'}
      </button>
      <button type="button" onClick={onProblem} className="d-press mt-3 flex min-h-[56px] w-full items-center justify-center gap-2 rounded-2xl border-2 border-[var(--d-bad-line)] text-lg font-bold text-[var(--d-bad-text)]">
        <Icon name="alert" size={22} /> Problem on the road
      </button>
    </div>
  );
}

/** The trip is finished. */
export function DoneScreen({
  leg,
  picked,
  absent,
  nextTrip,
  onNext,
}: {
  leg: TripLeg;
  picked: number;
  absent: number;
  nextTrip: string | null;
  onNext: (() => void) | null;
}) {
  return (
    <div className="d-rise flex flex-1 flex-col items-center justify-center gap-3 text-center">
      <span className="d-pop grid h-32 w-32 place-items-center rounded-full bg-[var(--d-good)] text-[var(--d-good-ink)]">
        <Icon name="check" size={66} strokeWidth={3} />
      </span>
      <h1 className="mt-3 text-[34px] font-extrabold tracking-tight">Trip done</h1>
      <div className="mt-1 flex flex-wrap justify-center gap-2.5">
        <span className="rounded-2xl bg-[var(--d-good-soft)] px-4 py-2.5 text-lg font-bold text-[var(--d-good-text)]">
          {picked} {leg === 'morning' ? 'picked up' : 'dropped off'}
        </span>
        {leg === 'morning' && absent > 0 && <span className="rounded-2xl bg-[var(--d-card)] px-4 py-2.5 text-lg font-bold">{absent} not coming</span>}
      </div>
      {nextTrip && <p className="mt-4 text-lg text-[var(--d-muted)]">{nextTrip}</p>}
      {onNext && (
        <button type="button" onClick={onNext} className="d-press mt-6 min-h-16 w-full rounded-[22px] border-2 border-[var(--d-line)] text-xl font-bold">
          Go to return trip
        </button>
      )}
    </div>
  );
}

/** No students assigned for today. */
export function NoTripScreen({ name, actions }: { name: string; actions: { icon: IconName; label: string; onClick: () => void }[] }) {
  return (
    <div className="d-rise flex flex-1 flex-col gap-5">
      <h1 className="text-[34px] font-extrabold leading-tight tracking-tight">{name}</h1>
      <section className="flex flex-col items-center gap-3 rounded-3xl border-2 border-dashed border-[var(--d-line)] px-5 py-10 text-center">
        <Icon name="calendar" size={44} className="text-[var(--d-muted)]" />
        <p className="text-2xl font-bold">No trip today</p>
        <p className="text-base text-[var(--d-muted)]">If you expected one, call the office.</p>
      </section>
      <div className="grid gap-2.5">
        {actions.map((action) => (
          <button
            key={action.label}
            type="button"
            onClick={action.onClick}
            className="d-press flex min-h-16 items-center gap-3 rounded-2xl border-2 border-[var(--d-line)] bg-[var(--d-card)] px-4 text-lg font-bold"
          >
            <Icon name={action.icon} size={24} className="text-[var(--d-gold)]" />
            {action.label}
          </button>
        ))}
      </div>
    </div>
  );
}
