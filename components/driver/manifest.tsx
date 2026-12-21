'use client';

import { useEffect, useRef, useState } from 'react';
import Icon from '@/components/ui/icons';
import RiderRow from '@/components/driver/rider-row';
import type { SheetActions } from '@/components/driver/shift-sheet';
import { paddedTime } from '@/lib/dashboard/student';
import { boardsAt, currentStep, headcount, isPresent, presentCount, ridersAt, riding, ridingCount, stopProgress, stopShort, type Place, type Shift } from '@/lib/driver/trip-flow';
import { seatingCount, womenInFront } from '@/lib/seating';
import { campusLabel } from '@/lib/public/coverage';

/** The day's shifts side by side: look at any of them, in any order. */
export function ShiftPills({ shifts, picked, nowId, onPick }: { shifts: Shift[]; picked: string; nowId: string | null; onPick: (id: string) => void }) {
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const pill = row.current?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (pill) row.current!.scrollLeft = pill.offsetLeft - 20;
  }, [picked]);
  return (
    <div ref={row} role="group" aria-label="Today’s shifts" className="ee-no-bar relative flex gap-2 overflow-x-auto border-b border-[var(--d-hair)] px-5 pb-4 pt-1 [touch-action:pan-x]">
      {shifts.map((shift) => {
        const on = shift.id === picked;
        const time = shift.startsAt ? paddedTime(shift.startsAt) : shift.name;
        return (
          <button key={shift.id} type="button" aria-pressed={on} onClick={() => onPick(shift.id)} data-on={on || undefined} className="d-shift d-press flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-4 text-[15.5px] font-semibold">
            {shift.finishedAt ? time.replace(/ [AP]M$/, '') : time}
            {shift.finishedAt ? <Icon name="check" size={15} strokeWidth={2.5} /> : shift.id === nowId ? ' · Now' : ''}
            {shift.finishedAt && <span className="sr-only">, done</span>}
          </button>
        );
      })}
    </div>
  );
}

/** The whole shift, place by place. Done stops fold up; a tap opens them to fix a tick. */
export default function Manifest({ shift, here, actions }: { shift: Shift; here: Place | null; actions: SheetActions }) {
  const booked = ridingCount(shift);
  const present = presentCount(shift);
  const seating = seatingCount(shift.riders.filter(riding));
  return (
    <div className="px-5 pb-4 pt-4">
      <p className="text-[19px] font-bold leading-snug">
        {booked} booked <Dot /> <span className="text-[var(--d-good-text)]">{present} Present</span> <Dot /> <span className={booked > present ? 'text-[var(--d-bad-text)]' : 'text-[var(--d-muted)]'}>{booked - present} Absent</span>
      </p>
      {seating && (
        <p className="mt-1 text-[15px] font-semibold">
          {seating}
          {womenInFront(shift.riders.filter(riding)) && <span className="font-normal text-[var(--d-muted)]"> · Women in the front rows, please</span>}
        </p>
      )}
      <p className="mt-1 text-[14.5px] text-[var(--d-muted)]">Tap any rider to mark Absent</p>
      <ol aria-label="Stops in order" className="mt-4">
        {shift.places.map((place, index) => (
          <Row key={place.key} shift={shift} place={place} here={here?.key === place.key} last={index === shift.places.length - 1} actions={actions} />
        ))}
      </ol>
    </div>
  );
}

const Dot = () => <span aria-hidden="true" className="text-[var(--d-muted)]">·</span>;

function Row({ shift, place, here, last, actions }: { shift: Shift; place: Place; here: boolean; last: boolean; actions: SheetActions }) {
  const [opened, setOpened] = useState<boolean | null>(null);
  const boards = boardsAt(shift, place);
  const riders = ridersAt(shift, place);
  const count = headcount(shift, place);
  const list = [...riders].sort((a, b) => Number(a.status === 'skipped') - Number(b.status === 'skipped'));
  const open = boards && (opened ?? here);
  const saved = boards && count > 0 && !riders.some((rider) => rider.status === 'booked');
  const on = riders.filter((rider) => riding(rider) && isPresent(rider)).length;
  const gone = !boards && (place.kind === 'campus' ? shift.passed.includes(place.key) : false);
  const tone = here ? 'here' : saved || gone || (shift.finishedAt && count > 0) ? 'done' : count === 0 ? 'empty' : 'ahead';
  const campus = place.kind === 'campus';
  const number = campus ? null : stopProgress(shift, place).index;
  const title = (
    <span className="min-w-0 flex-1">
      <span className={`text-[17px] font-bold leading-snug ${count ? '' : 'text-[var(--d-muted)]'}`}>
        {/* The number is in the badge beside it. */}
        {number !== null && <span className="sr-only">STOP {number} · </span>}
        {campus ? campusLabel(place.name) : stopShort(place.name)}
      </span>
      {here && <span className="ml-2.5 inline-block rounded-full bg-[var(--d-gold-soft)] px-2.5 py-0.5 align-[1px] text-[13px] font-semibold text-[var(--d-gold-text)]">Active</span>}
      {place.time && count > 0 && <span className="block text-[14.5px] text-[var(--d-muted)]">{paddedTime(place.time)}</span>}
      {count === 0 && (boards || place.kind === 'stop') && <span className="mt-0.5 block text-[14.5px] text-[var(--d-muted)]">{boards ? '0 riding today · Auto-skipped' : '0 getting off · Auto-skipped'}</span>}
    </span>
  );
  // "Go here first": another stop while riders are still being picked up.
  const step = currentStep(shift);
  const choose = !here && !saved && step.phase === 'stop' && place.kind === 'stop' && count > 0;

  return (
    <li className="relative pl-12">
      {!last && <span aria-hidden="true" className={`absolute -bottom-4 left-[14px] top-8 w-1 ${tone === 'done' ? 'bg-[var(--p-good-solid)]' : 'bg-[var(--p-river)]'}`} />}
      <span aria-hidden="true" data-tone={tone} data-campus={campus || undefined} className="d-dot absolute left-0 top-3 z-[1] grid h-8 w-8 place-items-center rounded-full text-[14.5px] font-extrabold tabular-nums">
        {tone === 'done' ? <Icon name="check" size={16} strokeWidth={3} /> : campus ? <Icon name="pin" size={16} strokeWidth={2.2} /> : number}
      </span>
      <div className={last ? '' : 'border-b border-[var(--d-hair)]'}>
        {boards && riders.length > 0 ? (
          <button type="button" aria-expanded={open} onClick={() => setOpened(!open)} className="flex min-h-[56px] w-full items-center gap-3 py-2 text-left">
            {title}
            {count > 0 && !(here && open) && (
              <span className={`flex min-h-8 shrink-0 items-center gap-1 rounded-full px-3 text-[14.5px] font-bold ${saved ? 'bg-[var(--d-good-soft)] text-[var(--d-good-text)]' : 'bg-[var(--d-raised)] text-[var(--d-muted)]'}`}>
                {saved ? `${on}/${count} Present` : `${on} Present`}
                {saved && <Icon name="check" size={17} strokeWidth={2.4} />}
              </span>
            )}
          </button>
        ) : (
          <div className="flex min-h-[56px] items-center gap-3 py-2">
            {title}
            {!boards && count > 0 && <span className="min-h-8 shrink-0 rounded-full bg-[var(--p-earth-soft)] px-3 py-1.5 text-[14px] font-bold leading-5 text-[var(--p-earth)]">{count} getting off</span>}
          </div>
        )}
        {open && (
          <div className="pb-2">
            <ul aria-label={`Riders at ${stopShort(place.name)}`}>
              {list.map((rider) => (
                <RiderRow key={rider.id} rider={rider} small onToggle={() => actions.onToggle(rider)} onRemove={() => actions.onRemove(rider)} />
              ))}
            </ul>
            {choose && (
              <button type="button" onClick={() => actions.onChoose(place.key)} className="d-press flex min-h-11 items-center gap-1.5 text-[15px] font-semibold text-[var(--p-river)]">
                Go to this stop first <Icon name="arrow-right" size={17} />
              </button>
            )}
          </div>
        )}
      </div>
    </li>
  );
}
