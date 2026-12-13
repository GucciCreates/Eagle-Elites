'use client';

import { useState } from 'react';
import Icon from '@/components/ui/icons';
import { BigButton, CHECK_ITEMS, StatusPill } from '@/components/driver/kit';
import { paddedTime } from '@/lib/dashboard/student';
import { getPakistanTime } from '@/lib/date/pakistan';
import { activeShift, allOk, boardedCount, campusList, headcount, nextShift, ridingCount, routeLine, stopList, type Shift, type VanCheck } from '@/lib/driver/trip-flow';

const clockOf = (iso: string) => paddedTime(getPakistanTime(new Date(iso)));
const dayTitle = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short', timeZone: 'UTC' });

/** Tab 1: the van check in one tap, then every shift of the day in time order. */
export default function ShiftsTab({
  date,
  shifts,
  check,
  block,
  onAllOk,
  onDefect,
  onStart,
  onContinue,
  officeTel,
}: {
  date: string;
  shifts: Shift[];
  check: VanCheck | null;
  block: 'no_check' | 'held' | null;
  onAllOk: () => void;
  onDefect: () => void;
  onStart: (shift: Shift) => void;
  onContinue: () => void;
  officeTel: string;
}) {
  const running = activeShift(shifts);
  const next = nextShift(shifts);
  const vans = new Set(shifts.map((shift) => shift.coasterId));

  return (
    <div className="d-rise flex flex-1 flex-col gap-6">
      <VanStrip check={check} block={block} onAllOk={onAllOk} onDefect={onDefect} officeTel={officeTel} />

      {shifts.length === 0 ? (
        <section className="flex flex-col items-center gap-3 rounded-2xl border-2 border-dashed border-[var(--d-line)] px-5 py-12 text-center">
          <Icon name="shifts" size={44} className="text-[var(--d-muted)]" />
          <h2 className="text-2xl font-bold">No shifts today</h2>
          <p className="text-base text-[var(--d-muted)]">If you expected one, call the office.</p>
        </section>
      ) : (
        <section aria-labelledby="shifts-title">
          <h2 id="shifts-title" className="ee-mono border-b-2 border-[var(--d-line)]/70 pb-3 text-[16px] font-semibold uppercase tracking-[0.02em] text-[var(--d-muted)]">
            {shifts.length} shift{shifts.length === 1 ? '' : 's'} today · {dayTitle(date)}
            <span aria-hidden="true" className="ml-3 inline-block h-2 w-2 rounded-full bg-[var(--d-gold)] align-middle" />
          </h2>
          <ol className="mt-4 grid gap-3.5">
            {shifts.map((shift) => (
              <li key={shift.id}>
                {shift.finishedAt ? (
                  <DoneCard shift={shift} />
                ) : shift === running || (!running && shift === next) ? (
                  <MainCard shift={shift} running={shift === running} block={block} showVan={vans.size > 1} onStart={() => onStart(shift)} onContinue={onContinue} onAllOk={onAllOk} />
                ) : (
                  <LaterCard shift={shift} showVan={vans.size > 1} canStart={!running && !block} onStart={() => onStart(shift)} />
                )}
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}

function VanStrip({ check, block, onAllOk, onDefect, officeTel }: { check: VanCheck | null; block: 'no_check' | 'held' | null; onAllOk: () => void; onDefect: () => void; officeTel: string }) {
  const faults = check ? CHECK_ITEMS.filter((item) => !check[item.key]).map((item) => item.label) : [];
  if (block === 'held') {
    return (
      <section aria-label="Van check" role="alert" className="rounded-2xl border-2 border-[var(--d-bad-line)] bg-[var(--d-bad-soft)] p-4">
        <p className="flex items-center gap-2.5 text-[19px] font-extrabold text-[var(--d-bad-text)]">
          <Icon name="alert" size={24} className="shrink-0" /> Van on hold: {faults.join(', ')}
        </p>
        <p className="mt-1.5 text-[16px] leading-snug">Don’t drive it. The office has to clear it, then START opens by itself.</p>
        <a href={officeTel} className="d-press d-edge mt-3 flex min-h-[54px] items-center justify-center gap-2 rounded-xl border-2 border-[var(--d-bad-line)] text-[17px] font-bold text-[var(--d-bad-text)]">
          <Icon name="phone" size={20} /> Call the office
        </a>
      </section>
    );
  }
  return (
    <section aria-label="Van check" className="d-card flex items-center gap-3 rounded-2xl border-2 border-[var(--d-line)] bg-[var(--d-card)] p-3">
      {!check ? (
        <button type="button" onClick={onAllOk} className="d-press flex min-h-[54px] min-w-0 flex-1 items-center gap-3 rounded-full border-2 border-[var(--d-gold)] bg-[var(--d-gold-soft)] pl-3 pr-4 text-left text-[16px] font-bold leading-tight text-[var(--d-gold-text)]">
          <Switch on={false} /> Van check: tap if all OK
        </button>
      ) : (
        <p role="status" className={`flex min-h-[54px] min-w-0 flex-1 items-center gap-3 rounded-full border-2 pl-3 pr-4 text-[16px] font-bold leading-tight ${allOk(check) || check.cleared_at ? 'border-[var(--d-good)] bg-[var(--d-good-soft)] text-[var(--d-good-text)]' : 'border-[var(--d-gold)] bg-[var(--d-gold-soft)] text-[var(--d-gold-text)]'}`}>
          {allOk(check) ? (
            <>
              <Switch on /> <span className="[text-wrap:balance]">Van check: All OK</span>
              <Icon name="check" size={19} strokeWidth={2.6} className="-ml-1.5 shrink-0" />
            </>
          ) : (
            <>
              <Icon name={check.cleared_at ? 'check' : 'alert'} size={22} className="shrink-0" />
              <span className="min-w-0">{check.cleared_at ? `Cleared by the office: ${faults.join(', ')}` : `Office told: ${faults.join(', ')}`}</span>
            </>
          )}
        </p>
      )}
      <button type="button" onClick={onDefect} className="d-press d-edge min-h-[54px] shrink-0 rounded-xl border-2 border-[var(--d-line)] px-3 text-[15px] font-bold leading-tight">
        Report
        <br />
        defect
      </button>
    </section>
  );
}

function Switch({ on }: { on: boolean }) {
  return (
    <span aria-hidden="true" className={`relative h-[26px] w-[46px] shrink-0 rounded-full border-2 ${on ? 'border-[var(--d-good)] bg-[var(--d-good)]' : 'border-[var(--d-gold-text)]'}`}>
      <span className={`absolute top-1/2 h-4 w-4 -translate-y-1/2 rounded-full ${on ? 'right-[3px] bg-white' : 'left-[3px] bg-[var(--d-gold-text)]'}`} />
    </span>
  );
}

const Title = ({ shift }: { shift: Shift }) => (
  <>
    {shift.name} <span aria-hidden="true">·</span> {routeLine(shift)}
  </>
);

function DoneCard({ shift }: { shift: Shift }) {
  return (
    <article className="rounded-2xl border-2 border-[var(--d-good)]/40 bg-[var(--d-good-soft)] px-4 py-4">
      <h3 className="text-[18px] font-bold leading-snug text-[var(--d-muted)]">
        {shift.startsAt && <span className="ee-mono">{paddedTime(shift.startsAt)} · </span>}
        <Title shift={shift} />
      </h3>
      <p className="mt-1.5 flex items-start gap-1.5 text-[15.5px] font-semibold text-[var(--d-good-text)]">
        <Icon name="check" size={18} strokeWidth={2.6} className="mt-0.5 shrink-0" />
        <span>
          Completed · {boardedCount(shift)}/{ridingCount(shift)} boarded
        {shift.finishedAt && ` · ${shift.leg === 'morning' ? 'Arrived' : 'Finished'} ${clockOf(shift.finishedAt)}`}
        </span>
      </p>
    </article>
  );
}

function MainCard({ shift, running, block, showVan, onStart, onContinue, onAllOk }: { shift: Shift; running: boolean; block: 'no_check' | 'held' | null; showVan: boolean; onStart: () => void; onContinue: () => void; onAllOk: () => void }) {
  const [open, setOpen] = useState(false);
  const stops = stopList(shift);
  const empty = stops.filter((item) => item.people === 0);
  const riding = shift.riders.filter((rider) => rider.status === 'booked' || rider.status === 'boarded');
  const confirmed = riding.filter((rider) => rider.confirmed).length;
  const first = shift.leg === 'morning' ? stops.find((item) => item.people > 0)?.place : campusList(shift).find((place) => headcount(shift, place) > 0);
  const time = shift.startsAt ? paddedTime(shift.startsAt) : null;

  return (
    <article className="rounded-2xl border-[3px] border-[var(--d-gold)] bg-[var(--d-raised)] p-4 shadow-[0_0_26px_rgba(232,187,64,0.14)]">
      <div className="flex items-center justify-between gap-3">
        <p className="ee-mono text-[21px] font-semibold">{time ?? 'Today'}</p>
        <span className="rounded-lg bg-[var(--d-gold)] px-3 py-1.5 text-[14px] font-extrabold uppercase text-[#06080c]">{running ? 'Running' : block ? 'Next' : 'Next / Ready'}</span>
      </div>
      <h3 className="mt-2 text-[20px] font-bold leading-snug">
        <Title shift={shift} />
      </h3>
      {showVan && shift.coasterNumber && <p className="mt-1 text-[15px] font-semibold text-[var(--d-gold-text)]">Van {shift.coasterNumber}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        <StatusPill tone="quiet" className="!rounded-full !text-[var(--d-ink)]">{riding.length} Riding</StatusPill>
        {confirmed > 0 && <StatusPill tone="good" icon="check" className="!rounded-full">{confirmed} Confirmed</StatusPill>}
        {riding.length - confirmed > 0 && <StatusPill tone="warn" className="!rounded-full">{riding.length - confirmed} Unconfirmed ?</StatusPill>}
      </div>
      <p className="mt-3 text-[15.5px] leading-snug text-[var(--d-muted)]">
        {stops.length - empty.length} active stop{stops.length - empty.length === 1 ? '' : 's'}
        {empty.length > 0 && ` · ${empty.length} auto-skipped: ${empty.map((item) => item.place.name).join(', ')} (0 riding)`}
      </p>
      {first && (
        <p className="ee-mono mt-1 text-[15px] text-[var(--d-muted)]">
          First stop: {first.name}
          {first.time && ` (${paddedTime(first.time)})`}
        </p>
      )}
      <button type="button" aria-expanded={open} onClick={() => setOpen((value) => !value)} className="d-press flex min-h-12 items-center gap-2 text-[16px] font-bold text-[var(--d-gold-text)]">
        <Icon name="route" size={19} /> {open ? 'Hide stops' : 'See all stops'}
      </button>
      {open && <StopPreview shift={shift} />}
      <div className="mt-1.5">
        {running ? (
          <BigButton onClick={onContinue}>
            CONTINUE THIS RUN <Icon name="arrow-right" size={24} strokeWidth={2.4} />
          </BigButton>
        ) : block === 'no_check' ? (
          <>
            <BigButton onClick={onAllOk}>
              <Icon name="check" size={24} strokeWidth={2.8} /> VAN IS OK
            </BigButton>
            <p className="mt-2 text-center text-[15px] text-[var(--d-muted)]">Look at the van first: fuel, tyres, lights, brakes, mirrors.</p>
          </>
        ) : (
          <BigButton onClick={onStart} disabled={Boolean(block)}>
            START {time ? `${time} ` : ''}SHIFT <Icon name="arrow-right" size={24} strokeWidth={2.4} />
          </BigButton>
        )}
      </div>
    </article>
  );
}

function LaterCard({ shift, showVan, canStart, onStart }: { shift: Shift; showVan: boolean; canStart: boolean; onStart: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <article className="d-card rounded-2xl border-2 border-[var(--d-line)] bg-[var(--d-card)]">
      <button type="button" aria-expanded={open} onClick={() => setOpen((value) => !value)} className="d-press w-full px-4 py-4 text-left">
        <span className="flex items-center justify-between gap-3">
          <span className="ee-mono text-[20px] font-semibold">{shift.startsAt ? paddedTime(shift.startsAt) : 'Today'}</span>
          <StatusPill tone="quiet" className="!rounded-full">{ridingCount(shift)} booked</StatusPill>
        </span>
        <span className="mt-1.5 block text-[18px] font-bold leading-snug">
          <Title shift={shift} />
          {showVan && shift.coasterNumber && <span className="block text-[15px] font-semibold text-[var(--d-gold-text)]">Van {shift.coasterNumber}</span>}
        </span>
      </button>
      {open && (
        <div className="border-t-2 border-[var(--d-line)] px-4 pb-4">
          <StopPreview shift={shift} />
          {canStart && (
            <button type="button" onClick={onStart} className="d-press d-edge mt-3 min-h-[54px] w-full rounded-xl border-2 border-[var(--d-gold)] text-[17px] font-bold text-[var(--d-gold-text)]">
              Start this shift first
            </button>
          )}
        </div>
      )}
    </article>
  );
}

/** Every place on the route, in driving order, with its headcount. */
export function StopPreview({ shift }: { shift: Shift }) {
  return (
    <ol aria-label="Stops in order" className="divide-y-2 divide-[var(--d-line)]/60">
      {shift.places.map((place) => {
        const people = headcount(shift, place);
        return (
          <li key={place.key} className={`flex min-h-12 items-center gap-3 py-2 text-[16px] ${people ? '' : 'text-[var(--d-muted)]'}`}>
            <Icon name={place.kind === 'campus' ? 'flag' : 'pin'} size={19} className={people ? 'shrink-0 text-[var(--d-gold-text)]' : 'shrink-0'} />
            <span className="min-w-0 flex-1 font-semibold leading-snug">{place.name}</span>
            <span className="shrink-0 text-right text-[15px]">
              {people ? `${people} rider${people === 1 ? '' : 's'}` : 'Skip'}
              {place.time && <span className="ee-mono block text-[14px] text-[var(--d-muted)]">{paddedTime(place.time)}</span>}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
