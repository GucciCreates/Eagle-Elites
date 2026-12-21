'use client';

import type { ReactNode } from 'react';
import Icon from '@/components/ui/icons';
import StudentPhoto from '@/components/ui/student-photo';
import Hills from '@/components/brand/hills';
import BottomSheet from '@/components/driver/bottom-sheet';
import { GenderTag, CountPill, MainButton, tickLabel } from '@/components/driver/kit';
import Manifest, { ShiftPills } from '@/components/driver/manifest';
import RiderRow from '@/components/driver/rider-row';
import { paddedTime } from '@/lib/dashboard/student';
import { getPakistanTime } from '@/lib/date/pakistan';
import { afterPlace, arrivedAt, campusShort, currentStep, dropLoop, firstName, isAbsent, isPresent, presentCount, ridersAt, ridingCount, shiftTitle, skippedBetween, stopProgress, stopShort, type Place, type Shift, type ShiftRider } from '@/lib/driver/trip-flow';
import { campusLabel } from '@/lib/public/coverage';

/** Whether the riders at a stop were told "the van is here", and how many. */
export type ToldState = 'sending' | number;

export type SheetActions = {
  onToggle: (rider: ShiftRider) => void;
  onRemove: (rider: ShiftRider) => void;
  onPing: (place: Place) => void;
  /** Leave this stop, gate or campus: saves who was there. */
  onLeave: (place: Place) => void;
  onEnd: () => void;
  /** Someone at the door who isn't on the list: look up their van. */
  onFind: () => void;
  onPick: (shiftId: string) => void;
  onChoose: (key: string) => void;
};

/** The main button, with "Not on list?" under it; beside it on a short phone, to leave room for the riders. */
const FOOT = 'flex flex-col gap-0.5 [@media(max-height:720px)]:flex-row-reverse [@media(max-height:720px)]:items-center [@media(max-height:720px)]:gap-2';

const spaced = (name: string) => name.replace(/\s*,\s*/g, ' · ');
const people = (count: number) => `${count} rider${count === 1 ? '' : 's'}`;

/**
 * Everything about the shift on one sheet. Half open: the stop, gate or campus
 * the van is at. Pulled up: the whole list, stop by stop, and the day's shifts.
 */
export default function ShiftSheet({ shift, shifts, nowId, chosen, told, clock, held, officeTel, full, notes, onFull, actions }: {
  shift: Shift | null;
  shifts: Shift[];
  /** The shift this time of day belongs to. */
  nowId: string | null;
  chosen: string | null;
  told: Record<string, ToldState>;
  /** Pakistan time now, "11:04". */
  clock: string;
  /** What keeps the van from starting ("Brakes"), or null. */
  held: string | null;
  officeTel: string;
  full: boolean;
  /** Signal and location notes, shown here while the sheet covers the map. */
  notes: ReactNode;
  onFull: (full: boolean) => void;
  actions: SheetActions;
}) {
  if (!shift) {
    return (
      <BottomSheet label="Today’s shifts" about="none" full={full} onFull={onFull} header={<Head title="No shifts today" />}>
        <div className="px-5 pb-8 text-[17px] text-[var(--d-muted)]">
          <p>If you expected one, call the office.</p>
          <a href={officeTel} className="d-press mt-5 flex min-h-14 items-center justify-center gap-2 rounded-full border border-[var(--d-line)] font-semibold text-[var(--d-ink)]">
            <Icon name="phone" size={19} /> Call the office
          </a>
        </div>
      </BottomSheet>
    );
  }

  const step = currentStep(shift, chosen);
  const here = 'place' in step ? step.place : null;
  const canFind = shift.source === 'run';
  const stopped = Boolean(held) && !shift.startedAt;
  const time = shift.startsAt ? paddedTime(shift.startsAt) : '';
  const hold = stopped && (
    <div role="alert" className="mx-5 my-3 rounded-2xl bg-[var(--d-bad-soft)] px-4 py-3.5 text-[var(--d-bad-text)]">
      <p className="flex items-center gap-2 text-[17px] font-bold">
        <Icon name="alert" size={20} className="shrink-0" /> Van on hold: {held}
      </p>
      <p className="mt-1 text-[15px] leading-snug">Don’t drive it. This opens by itself when the office clears the van.</p>
      <a href={officeTel} className="d-press mt-2.5 inline-flex min-h-11 items-center gap-2 rounded-full border border-[var(--d-bad-line)]/50 px-4 text-[15.5px] font-semibold">
        <Icon name="phone" size={17} /> Call the office
      </a>
    </div>
  );
  const end = (
    <MainButton ink={shift.leg === 'evening'} disabled={stopped} onClick={actions.onEnd} className={full ? 'whitespace-nowrap !px-2 !text-[15.5px]' : 'w-full'}>
      {shift.leg === 'evening' ? 'End Return Shift & Sync' : `End ${time} Shift`.replace('  ', ' ')}
    </MainButton>
  );

  if (full) {
    return (
      <BottomSheet
        label="Whole shift"
        about={`all:${shift.id}`}
        full
        onFull={onFull}
        header={
          <>
            {/* Off on a short phone: the list needs the room. */}
            <div className="relative -mt-7 overflow-hidden rounded-t-[28px] bg-[linear-gradient(var(--p-sky),var(--d-card))] px-5 pb-[82px] pt-8 [@media(max-height:720px)]:pb-3">
              <h1 className="text-[26px] font-extrabold leading-tight tracking-[-0.03em]">Whole shift</h1>
              <p className="mt-0.5 text-[15px] text-[var(--d-muted)]">{shiftTitle(shift)}</p>
              <div className="[@media(max-height:720px)]:hidden">
                <Hills bus={shift.finishedAt ? 94 : 4 + (here ? (shift.places.findIndex((place) => place.key === here.key) / Math.max(1, shift.places.length - 1)) * 90 : 0)} className="-mb-1" />
              </div>
            </div>
            <div className="pt-3">
              <ShiftPills shifts={shifts} picked={shift.id} nowId={nowId} onPick={actions.onPick} />
            </div>
          </>
        }
        footer={
          (canFind || !shift.finishedAt) && (
            <div className={`grid items-center gap-2.5 ${canFind && !shift.finishedAt ? 'grid-cols-2' : ''}`}>
              {canFind && (
                <button type="button" onClick={actions.onFind} className="d-press flex min-h-[54px] items-center justify-center gap-1 whitespace-nowrap rounded-2xl border border-[var(--d-line)] bg-[var(--d-card)] px-2 text-[15px] font-bold leading-tight">
                  <Icon name="search" size={18} className="shrink-0" /> Find Their Van
                </button>
              )}
              {!shift.finishedAt && end}
            </div>
          )
        }
      >
        <div className="mx-5 mt-3 empty:hidden">{notes}</div>
        {hold}
        <Manifest key={shift.id} shift={shift} here={here} actions={actions} />
      </BottomSheet>
    );
  }

  const find = canFind && (
      <button type="button" onClick={actions.onFind} className="d-press flex min-h-11 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-3 text-[15.5px] font-bold text-[var(--p-river)]">
        <Icon name="search" size={18} /> Not on list?
      </button>
    );
  const counter = (
    <CountPill>
      {presentCount(shift)} / {ridingCount(shift)} On Board
    </CountPill>
  );

  if (step.phase === 'stop') {
    const { place } = step;
    const riders = inOrder(ridersAt(shift, place));
    const next = currentStep(afterPlace(shift, place));
    const to = 'place' in next ? next.place : null;
    const skipped = to ? skippedBetween(shift, place, to) : [];
    const { index, total } = stopProgress(shift, place);
    const early = riders.filter((rider) => isAbsent(rider) && rider.status === 'booked');
    return (
      <BottomSheet
        label="Current stop"
        about={`${shift.id}:${place.key}`}
        full={false}
        onFull={onFull}
        header={
          <>
          <Head title={spaced(place.name)} sub={`${place.time ? `${paddedTime(place.time)} · ` : ''}Stop ${index} of ${total}`}>
            {counter}
          </Head>
            <Ping shift={shift} place={place} told={told[`${shift.id}:${place.key}`]} disabled={stopped} onPing={() => actions.onPing(place)} />
          </>
        }
        footer={
          <>
            {early.length > 0 && place.time && clock < place.time.slice(0, 5) ? (
              <Note warn>
                {early.length === 1 ? `${firstName(early[0].name)} still has` : 'They still have'} until {paddedTime(place.time)}
              </Note>
            ) : (
              skipped.length > 0 && <Note>Skipping {skipped.map((item) => stopShort(item.name)).join(', ')} — 0 riding</Note>
            )}
            <div className={FOOT}>
              <MainButton disabled={stopped} onClick={() => actions.onLeave(place)} className="w-full min-w-0">
                <span className="min-w-0 text-balance [overflow-wrap:anywhere]">{!to ? 'Done at this stop' : to.kind === 'stop' ? <>Next Stop: <Whole name={stopShort(to.name)} /></> : <>Next: <Whole name={campusShort(to.name)} /></>}</span>
                <Icon name="arrow-right" size={20} strokeWidth={2.2} className="shrink-0" />
              </MainButton>
              {find}
            </div>
          </>
        }
      >
        {hold}
        <ul aria-label="Riders at this stop" className="divide-y divide-[var(--d-hair)] border-t border-[var(--d-hair)] px-5">
          {riders.map((rider) => (
            <RiderRow key={rider.id} rider={rider} onToggle={() => actions.onToggle(rider)} onRemove={() => actions.onRemove(rider)} />
          ))}
        </ul>
      </BottomSheet>
    );
  }

  if (step.phase === 'gate' || step.phase === 'road') {
    const { place } = step;
    const riders = ridersAt(shift, place);
    const loop = dropLoop(shift);
    const next = step.phase === 'gate' && !step.last ? currentStep(afterPlace(shift, place)) : null;
    return (
      <BottomSheet
        label="Current stop"
        about={`${shift.id}:${place.key}`}
        full={false}
        onFull={onFull}
        header={
          <Head title={step.phase === 'road' ? 'On the way home' : `${campusLabel(place.name)} Boarding`} sub={step.phase === 'road' ? 'Who is on board is saved. Nothing to tap at the stops.' : 'All Present by default · Tap no-shows only'} plain>
            {counter}
            {canFind && (
              <button type="button" onClick={actions.onFind} className="d-hit d-press flex min-h-9 items-center gap-1 rounded-full border border-[var(--d-line)] px-3 text-[14.5px] font-bold text-[var(--p-river)]">
                <Icon name="search" size={16} /> Not on list?
              </button>
            )}
          </Head>
        }
        footer={
          next && 'place' in next ? (
            <MainButton disabled={stopped} onClick={() => actions.onLeave(place)} className="w-full">
              Next Gate: {campusShort(next.place.name)} <Icon name="arrow-right" size={20} strokeWidth={2.2} />
            </MainButton>
          ) : (
            end
          )
        }
      >
        {hold}
        <div className="border-t border-[var(--d-hair)] px-5 pb-4 pt-4">
          <ul aria-label="Riders at this gate" className="grid grid-cols-2 gap-2.5">
            {riders
              .filter((rider) => rider.status !== 'skipped')
              .map((rider) => (
                <li key={rider.id}>
                  <GateTile rider={rider} onToggle={() => actions.onToggle(rider)} onRemove={() => actions.onRemove(rider)} />
                </li>
              ))}
          </ul>
          <Skipped riders={riders} />
          {loop.length > 0 && (
            <p className="mt-3.5 rounded-2xl bg-[var(--d-raised)] px-4 py-3 text-[15.5px] leading-relaxed text-[var(--d-muted)]">
              Drop loop:{' '}
              {loop.map((item, index) => (
                <span key={item.place.key}>
                  {index > 0 && ' → '}
                  <span className="whitespace-nowrap font-semibold text-[var(--d-ink)]">
                    {stopShort(item.place.name)} ({item.people})
                  </span>
                </span>
              ))}
            </p>
          )}
        </div>
      </BottomSheet>
    );
  }

  if (step.phase === 'campus') {
    const { place } = step;
    const riders = ridersAt(shift, place).filter(isPresent);
    const next = currentStep(afterPlace(shift, place));
    return (
      <BottomSheet
        label="Current stop"
        about={`${shift.id}:${place.key}`}
        full={false}
        onFull={onFull}
        header={
          <Head title={campusLabel(place.name)} sub={`${place.time ? `${paddedTime(place.time)} · ` : ''}${riders.length} getting off`}>
            {counter}
          </Head>
        }
        footer={
          <div className={FOOT}>
            {step.last ? (
              end
            ) : (
              <>
                <MainButton onClick={() => actions.onLeave(place)} className="w-full">
                  Next: {'place' in next ? campusShort(next.place.name) : 'campus'} <Icon name="arrow-right" size={20} strokeWidth={2.2} />
                </MainButton>
                {find}
              </>
            )}
          </div>
        }
      >
        <ul aria-label="Getting off here" className="flex flex-wrap gap-2 border-t border-[var(--d-hair)] px-5 py-4">
          {riders.map((rider) => (
            <li key={rider.id} className="rounded-full bg-[var(--d-raised)] px-3.5 py-2 text-[15.5px] font-medium">
              {rider.name} <GenderTag gender={rider.gender} />
            </li>
          ))}
        </ul>
        <Fix onFull={() => onFull(true)} />
      </BottomSheet>
    );
  }

  const done = step.phase === 'done';
  const later = shifts.find((item) => !item.finishedAt && item.id !== shift.id && (item.startsAt ?? '') >= (shift.startsAt ?? ''));
  return (
    <BottomSheet
      label="Current stop"
      about={shift.id}
      full={false}
      onFull={onFull}
      header={
        <Head title={done ? 'Shift complete' : ridingCount(shift) ? 'Nobody on board' : 'Nobody is riding'} sub={shiftTitle(shift)} plain>
          {counter}
        </Head>
      }
      footer={
        !done ? (
          end
        ) : (
          later && (
            <MainButton onClick={() => actions.onPick(later.id)} className="w-full">
              Next: {shiftTitle(later)} <Icon name="arrow-right" size={20} strokeWidth={2.2} className="shrink-0" />
            </MainButton>
          )
        )
      }
    >
      <p className="border-t border-[var(--d-hair)] px-5 pt-4 text-[17px] leading-relaxed text-[var(--d-muted)]">
        {done
          ? `${people(presentCount(shift))} present, ${ridingCount(shift) - presentCount(shift)} absent. Ended ${paddedTime(getPakistanTime(new Date(shift.finishedAt!)))}.`
          : 'You can end this shift.'}
      </p>
      {shift.riders.length > 0 && <Fix onFull={() => onFull(true)} />}
    </BottomSheet>
  );
}

/** Keeps "F-11 Chowk" on one line; a long name may still wrap. */
const Whole = ({ name }: { name: string }) => <span className={name.length < 19 ? 'whitespace-nowrap' : ''}>{name}</span>;

/** Riders to deal with first; the ones who skipped today last. */
const inOrder = (riders: ShiftRider[]) => [...riders].sort((a, b) => Number(a.status === 'skipped') - Number(b.status === 'skipped'));

function Head({ title, sub, plain = false, children }: { title: string; sub?: string; plain?: boolean; children?: ReactNode }) {
  return (
    <header className="flex items-start justify-between gap-3 px-5 pb-3.5 pt-0.5">
      <div className="min-w-0">
        <h1 className="text-[24px] font-extrabold leading-tight tracking-[-0.025em] [overflow-wrap:anywhere]">{title}</h1>
        {sub && <p className={`mt-1.5 leading-snug text-[var(--d-muted)] ${plain ? 'text-[14.5px]' : 'text-[15px]'}`}>{sub.split(' · ').map((part, index, all) => <span key={part} className="inline-block whitespace-pre">{part + (index < all.length - 1 ? ' · ' : '')}</span>)}</p>}
      </div>
      {children && <div className="flex shrink-0 flex-col items-end gap-2">{children}</div>}
    </header>
  );
}

const Note = ({ warn = false, children }: { warn?: boolean; children: ReactNode }) => <p className={`mb-2 text-[14.5px] ${warn ? 'font-semibold text-[var(--d-gold-text)]' : 'text-[var(--d-muted)]'}`}>{children}</p>;

const Fix = ({ onFull }: { onFull: () => void }) => (
  <button type="button" onClick={onFull} className="d-press mx-3 flex min-h-12 items-center gap-2 rounded-full px-2 text-[15.5px] font-semibold text-[var(--p-river)]">
    <Icon name="list" size={18} /> See everyone or fix a mistake
  </button>
);

/** Tells the riders at this stop that the van is here. Once it has, it says how many heard. */
function Ping({ shift, place, told, disabled, onPing }: { shift: Shift; place: Place; told: ToldState | undefined; disabled: boolean; onPing: () => void }) {
  const look = 'mx-5 mb-3 flex min-h-11 w-[calc(100%-2.5rem)] items-center justify-center gap-2 whitespace-nowrap rounded-xl px-3.5 text-[16px] font-bold';
  if (told !== undefined || arrivedAt(shift, place)) {
    return (
      <p role="status" className={`${look} bg-[var(--d-good-soft)] text-[var(--d-good-text)]`}>
        <Icon name="check" size={16} strokeWidth={2.5} /> {told === 'sending' ? 'Telling riders…' : told ? `${told} told` : 'Arrived'}
      </p>
    );
  }
  return (
    <button type="button" disabled={disabled} onClick={onPing} className={`${look} d-hit d-press bg-[var(--p-river-soft)] text-[var(--p-river)] disabled:opacity-45`}>
      <Icon name="bell" size={19} />
      Ping Stop (Arrived)
    </button>
  );
}

/** A rider at the gate, small enough that a full van fits on a screen or two. */
function GateTile({ rider, onToggle, onRemove }: { rider: ShiftRider; onToggle: () => void; onRemove: () => void }) {
  const here = isPresent(rider);
  const absent = !rider.walkOn && !here;
  return (
    <button
      type="button"
      aria-label={rider.walkOn ? `Undo ${rider.name}, came after all` : tickLabel(rider)}
      onClick={rider.walkOn ? onRemove : onToggle}
      className={`d-press flex min-h-[54px] w-full items-center justify-between gap-2 rounded-2xl border px-2.5 py-1.5 text-left transition ${
        absent ? 'border-[var(--d-bad-line)]/45 bg-[var(--d-bad-soft)]' : 'border-[var(--d-line)]'
      }`}
    >
      <span className="flex min-w-0 flex-1 items-center gap-2">
        {rider.photoPath && <StudentPhoto name={rider.name} path={rider.photoPath} size="xs" />}
        <span className="min-w-0 text-[14.5px] font-semibold leading-snug [overflow-wrap:anywhere]">
          {rider.name} <GenderTag gender={rider.gender} />
        </span>
      </span>
      {rider.walkOn ? (
        <span className="shrink-0 text-[13px] font-semibold text-[var(--d-muted)]">Undo</span>
      ) : here ? (
        <span data-tick="on" className="d-tick grid h-7 w-7 shrink-0 place-items-center rounded-full">
          <Icon name="check" size={16} strokeWidth={2.5} />
        </span>
      ) : (
        <span data-tick="off" className="d-tick flex min-h-7 shrink-0 items-center gap-1 rounded-full px-2 text-[12.5px] font-semibold">
          <Icon name="close" size={12} strokeWidth={2.6} /> {rider.status === 'told' ? 'Cancelled' : 'Absent'}
        </span>
      )}
    </button>
  );
}

function Skipped({ riders }: { riders: ShiftRider[] }) {
  const gone = riders.filter((rider) => rider.status === 'skipped');
  return gone.length ? <p className="mt-3 text-[14.5px] text-[var(--d-muted)]">Skipped today: {gone.map((rider) => rider.name).join(', ')}</p> : null;
}
