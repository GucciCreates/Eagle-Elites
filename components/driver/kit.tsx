'use client';

import { genderWord } from '@/lib/seating';
import { useId, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import Icon, { type IconName } from '@/components/ui/icons';
import { Toast as SharedToast, type ToastMessage } from '@/components/ui/toast';
import { isPresent, riding, type ShiftRider, type VanCheck } from '@/lib/driver/trip-flow';
import { useDialog } from '@/lib/ui/use-dialog';

/** A notice shown at the top of the driver app, with an optional Undo. */
export type DriverToast = ToastMessage;

/** The shared toast, larger, with the driver app's icons and motion. */
export function Toast({ toast, onClose }: { toast: DriverToast | null; onClose: () => void }) {
  return (
    <SharedToast
      toast={toast}
      onClose={onClose}
      size="large"
      icons={{ ok: 'check', warn: 'alert', error: 'alert' }}
      motionClass="d-toast"
      pressClass="d-press"
    />
  );
}

/** A form over the map. Closes on backdrop tap or Escape. */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);

  useDialog(true, panel, onClose);

  return (
    <div className="d-fade fixed inset-0 z-50 flex flex-col justify-end bg-black/60">
      <button type="button" aria-label="Close" onClick={onClose} className="flex-1 cursor-default" />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="d-sheet mx-auto max-h-[88vh] w-full max-w-lg overflow-y-auto rounded-t-[28px] bg-[var(--d-card)] px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-5 outline-none"
      >
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 id={titleId} className="text-2xl font-bold tracking-tight">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="d-press grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[var(--d-raised)]">
            <Icon name="close" size={22} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

/** One question before something that can't be taken back. */
export function AskSheet({ title, text, yes, onYes, onClose }: { title: string; text: string; yes: string; onYes: () => void; onClose: () => void }) {
  return (
    <Sheet title={title} onClose={onClose}>
      <p className="mb-5 text-[17px] leading-relaxed text-[var(--d-muted)]">{text}</p>
      <div className="grid gap-2.5">
        <MainButton onClick={onYes}>{yes}</MainButton>
        <button type="button" onClick={onClose} className="d-press min-h-14 rounded-full border border-[var(--d-line)] text-[17px] font-semibold">
          Go back
        </button>
      </div>
    </Sheet>
  );
}

export const CHECK_ITEMS: { key: Exclude<keyof VanCheck, 'cleared_at'>; label: string; icon: IconName }[] = [
  { key: 'brakes_ok', label: 'Brakes', icon: 'brake' },
  { key: 'tyres_ok', label: 'Tyres', icon: 'tyre' },
  { key: 'lights_ok', label: 'Lights', icon: 'bulb' },
  { key: 'fuel_ok', label: 'Fuel', icon: 'fuel' },
  { key: 'mirrors_horn_ok', label: 'Mirrors & horn', icon: 'mirror' },
];
/** "Brakes, Lights": what the driver reported. */
export const faultsOf = (check: VanCheck | null) => (check ? CHECK_ITEMS.filter((item) => !check[item.key]).map((item) => item.label).join(', ') : '');

/** The round frosted buttons over the map. */
export function GlassButton({ icon, className = '', ...props }: { icon: IconName } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" {...props} className={`d-glass d-press grid h-12 w-12 shrink-0 place-items-center rounded-full ${className}`}>
      <Icon name={icon} size={22} />
    </button>
  );
}

/** The one filled button of a screen: warm gold, or dark ink for ending a return in daylight. */
export function MainButton({ ink = false, className = '', children, ...props }: { ink?: boolean; children: ReactNode } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      {...props}
      className={`d-main ${ink ? 'd-main-ink' : ''} d-press flex min-h-[54px] items-center justify-center gap-2 rounded-full px-4 text-[16.5px] font-bold leading-tight disabled:opacity-45 ${className}`}
    >
      {children}
    </button>
  );
}

/** "18 / 19 On Board" */
export function CountPill({ children }: { children: ReactNode }) {
  return <p className="whitespace-nowrap rounded-full border border-[var(--d-line)] bg-[var(--d-raised)] px-3 py-1 text-[14px] font-semibold">{children}</p>;
}

/** What a tap on this rider does, for screen readers. */
export const tickLabel = (rider: ShiftRider) => (isPresent(rider) ? `${rider.name}: Present. Tap to mark absent` : `${rider.name}: ${riding(rider) ? 'Absent' : 'Not coming'}. Tap to mark present`);

/** Present or absent, in one tap. */
export function Tick({ rider, onToggle }: { rider: ShiftRider; onToggle: () => void }) {
  const here = isPresent(rider);
  const out = !riding(rider);
  return (
    <button
      type="button"
      aria-label={tickLabel(rider)}
      data-tick={here ? 'on' : out ? 'out' : 'off'}
      onClick={(event) => {
        event.stopPropagation();
        onToggle();
      }}
      className="d-tick d-hit d-press flex min-h-9 min-w-[98px] shrink-0 items-center justify-center gap-1.5 rounded-full px-3 text-[15px] font-semibold"
    >
      {!out && <Icon name={here ? 'check' : 'close'} size={16} strokeWidth={2.5} />}
      {here ? 'Present' : out ? 'Not coming' : 'Absent'}
    </button>
  );
}

/** Female / Male beside a rider's name, for seating. */
export function GenderTag({ gender }: { gender?: string | null }) {
  const word = genderWord(gender);
  return word && <span className="ml-1 inline-block whitespace-nowrap rounded-full border border-[var(--d-line)] px-2 align-[2px] text-[12px] font-semibold leading-[1.5] text-[var(--d-muted)]">{word}</span>;
}
