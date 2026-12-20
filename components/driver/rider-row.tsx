'use client';

import Icon from '@/components/ui/icons';
import StudentPhoto from '@/components/ui/student-photo';
import { GenderTag, Tick } from '@/components/driver/kit';
import { telHref, type ShiftRider } from '@/lib/driver/trip-flow';

/**
 * One rider: present until tapped. The whole row takes the tap, so it can be
 * hit without aiming. Riders who skipped today are shown, but ask for nothing.
 */
export default function RiderRow({ rider, small = false, onToggle, onRemove }: { rider: ShiftRider; small?: boolean; onToggle: () => void; onRemove: () => void }) {
  const tel = telHref(rider.phone);
  if (rider.status === 'skipped') {
    return (
      <li className={`flex items-center justify-between gap-3 text-[var(--d-muted)] ${small ? 'min-h-12' : 'min-h-14'}`}>
        <span className="flex min-w-0 items-center gap-2.5">
          {rider.photoPath && <StudentPhoto name={rider.name} path={rider.photoPath} size="xs" />}
          <span className={`min-w-0 line-through decoration-1 [overflow-wrap:anywhere] ${small ? 'text-[16px]' : 'text-[17px]'}`}>{rider.name} <GenderTag gender={rider.gender} /></span>
        </span>
        <span className="shrink-0 text-[14.5px]">Skipped today</span>
      </li>
    );
  }
  return (
    <li onClick={rider.walkOn ? undefined : onToggle} className={`flex items-center gap-3 ${rider.walkOn ? '' : 'cursor-pointer'} ${small ? 'min-h-12 py-1' : 'min-h-[58px] py-1.5'}`}>
      {rider.photoPath && <StudentPhoto name={rider.name} path={rider.photoPath} size={small ? 'xs' : 'sm'} />}
      <div className="min-w-0 flex-1">
        <p className={`font-semibold leading-snug [overflow-wrap:anywhere] ${small ? 'text-[16px]' : 'text-[17px]'}`}>{rider.name} <GenderTag gender={rider.gender} /></p>
        {(!small || rider.walkOn) && (
          <p className="flex items-center gap-1.5 text-[14.5px] text-[var(--d-muted)]">
            <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full ${rider.walkOn ? 'bg-[var(--d-call-line)]' : rider.confirmed ? 'bg-[var(--d-good)]' : 'bg-[var(--d-gold)]'}`} />
            {rider.walkOn ? 'Came after all' : rider.status === 'told' ? 'Cancelled today' : rider.confirmed ? 'Confirmed' : 'Unconfirmed'}
          </p>
        )}
      </div>
      {tel && !small && (
        <a href={tel} aria-label={`Call ${rider.name}`} onClick={(event) => event.stopPropagation()} className="d-hit d-press grid h-9 w-9 shrink-0 place-items-center rounded-full border border-[var(--d-line)] text-[var(--d-muted)]">
          <Icon name="phone" size={17} />
        </a>
      )}
      {rider.walkOn ? (
        <button type="button" aria-label={`Undo ${rider.name}`} onClick={onRemove} className="d-hit d-press min-h-9 min-w-[98px] shrink-0 rounded-full border border-[var(--d-line)] px-3 text-[15px] font-semibold">
          Undo
        </button>
      ) : (
        <Tick rider={rider} onToggle={onToggle} />
      )}
    </li>
  );
}
