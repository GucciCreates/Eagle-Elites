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
        className="d-press d-big mt-6 min-h-[88px] w-full rounded-2xl bg-[var(--d-gold)] text-[26px] font-extrabold text-[#06080c] disabled:opacity-60"
      >
        {morning ? 'WE ARRIVED' : 'FINISH TRIP'}
      </button>
      <button type="button" onClick={onProblem} className="d-press mt-3 flex min-h-[56px] w-full items-center justify-center gap-2 rounded-2xl border-2 border-[var(--d-bad-line)] text-lg font-bold text-[var(--d-bad-text)]">
        <Icon name="alert" size={22} /> Problem on the road
      </button>
    </div>
  );
}

/** The trip is finished: what happened, what's next, and one button to get there. */
export function DoneScreen({
  leg,
  picked,
  absent,
  finishedAt,
  unsent,
  nextTrip,
  onProblem,
}: {
  leg: TripLeg;
  picked: number;
  absent: number;
  /** When "We arrived" was tapped, e.g. "7:52 AM". */
  finishedAt: string | null;
  /** Taps still waiting for signal. */
  unsent: number;
  /** The return trip still to come; null when the day is over. */
  nextTrip: { riders: number; starts: string | null; stops: string[]; onStart: () => void } | null;
  onProblem: () => void;
}) {
  const morning = leg === 'morning';
  return (
    <div className="d-rise flex flex-1 flex-col gap-4">
      <section aria-label="Trip summary" className="flex flex-col items-center rounded-[20px] border-2 border-[var(--d-line)] bg-[var(--d-card)] px-4 py-6 text-center">
        <span className="d-pop grid h-[104px] w-[104px] place-items-center rounded-full border-[6px] border-[var(--d-good)] p-1">
          <span className="grid h-full w-full place-items-center rounded-full bg-[var(--d-good)] text-[var(--d-good-ink)]">
            <Icon name="check" size={48} strokeWidth={2.8} />
          </span>
        </span>
        <h1 className="mt-5 text-[30px] font-extrabold leading-tight tracking-tight">{morning ? 'Morning trip complete' : 'Return trip complete'}</h1>
        <div className="mt-4 flex flex-wrap justify-center gap-2.5">
          <span className="inline-flex min-h-11 items-center gap-2 rounded-full border-2 border-[var(--d-good)] bg-[var(--d-good-soft)] px-3.5 text-[16px] font-bold text-[var(--d-good-text)]">
            <Icon name="users" size={20} /> {picked} {morning ? 'picked up' : 'dropped off'}
          </span>
          {morning && absent > 0 && (
            <span className="inline-flex min-h-11 items-center gap-2 rounded-full border-2 border-[var(--d-line)] bg-[var(--d-bg)] px-3.5 text-[16px] font-bold">
              <Icon name="minus-circle" size={20} /> {absent} not coming
            </span>
          )}
        </div>
        <p className="mt-4 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[15.5px] text-[var(--d-muted)]">
          {finishedAt && (
            <span className="inline-flex items-center gap-1.5">
              <Icon name="pin" size={17} /> {morning ? 'Reached campus' : 'Finished'} at {finishedAt}
            </span>
          )}
          <span className={`inline-flex items-center gap-1.5 ${unsent ? 'font-semibold text-[var(--d-gold-text)]' : ''}`}>
            <Icon name={unsent ? 'clock' : 'check'} size={17} /> {unsent ? `${unsent} tap${unsent === 1 ? '' : 's'} waiting to send` : 'All synced'}
          </span>
        </p>
      </section>

      {nextTrip ? (
        <section aria-label="Return trip" className="rounded-[20px] border-2 border-[var(--d-line)] bg-[var(--d-card)] p-4">
          <p className="text-[14.5px] uppercase tracking-[0.03em] text-[var(--d-muted)]">Upcoming schedule</p>
          <p className="mt-1 text-[18px] font-bold leading-snug">
            Return trip{nextTrip.starts ? ` · Starts ${nextTrip.starts}` : ''} · {nextTrip.riders} rider{nextTrip.riders === 1 ? '' : 's'} booked
          </p>
          {nextTrip.stops.length > 1 && (
            <ol aria-label="Stops" className="d-route mt-4">
              {nextTrip.stops.map((stop, index) => (
                <li key={`${stop}-${index}`} data-first={index === 0 || undefined}>
                  <span className="d-route-dot" aria-hidden="true" />
                  <span className="d-route-name">{stop}</span>
                </li>
              ))}
            </ol>
          )}
        </section>
      ) : (
        <p className="py-2 text-center text-lg text-[var(--d-muted)]">See you tomorrow</p>
      )}

      <div className="mt-auto grid gap-3">
        {nextTrip && (
          <button type="button" onClick={nextTrip.onStart} className="d-press d-big min-h-[88px] rounded-2xl bg-[var(--d-gold)] px-3 text-[22px] font-extrabold tracking-wide text-[#06080c]">
            SWITCH TO RETURN TRIP
          </button>
        )}
        <button type="button" onClick={onProblem} className="d-press d-big-plain flex min-h-[68px] items-center justify-center gap-2.5 rounded-2xl border-2 border-[var(--d-line)] bg-[var(--d-card)] px-3 text-[18px] font-bold">
          <Icon name="wrench" size={23} /> Report road or van issue
        </button>
      </div>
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
