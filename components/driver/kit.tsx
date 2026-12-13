'use client';

import { useId, useRef, type ReactNode } from 'react';
import Icon, { type IconName } from '@/components/ui/icons';
import { Toast as SharedToast, type ToastMessage } from '@/components/ui/toast';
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

/** Bottom sheet with a dimmed backdrop. Closes on backdrop tap or Escape. */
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
          <h2 id={titleId} className="text-2xl font-extrabold tracking-tight">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="d-press grid h-11 w-11 place-items-center rounded-full bg-[var(--d-raised)]">
            <Icon name="close" size={22} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

/** One part of the van check: icon, word, and a tick (or a warning) once marked. */
export function CheckTile({
  icon,
  label,
  mark,
  onClick,
  disabled,
  locked = false,
  className = '',
}: {
  icon: IconName;
  label: string;
  mark: 'ok' | 'bad' | undefined;
  onClick: () => void;
  disabled?: boolean;
  /** The check is saved: shown, not tappable. */
  locked?: boolean;
  className?: string;
}) {
  const look =
    mark === 'ok' ? 'border-[var(--d-good)] bg-[var(--d-card)]' : mark === 'bad' ? 'border-[var(--d-bad-line)] bg-[rgba(248,113,113,0.12)] text-[var(--d-bad-text)]' : 'border-[var(--d-line)] bg-[var(--d-card)]';
  const body = (
    <>
      <Icon name={icon} size={30} className={mark === 'bad' ? '' : 'text-[var(--d-muted)]'} />
      <span className="text-[19px] font-bold">{label}</span>
      {mark && <Icon name={mark === 'ok' ? 'check' : 'alert'} size={24} strokeWidth={2.6} className={mark === 'ok' ? 'text-[var(--d-good-text)]' : ''} />}
    </>
  );
  const box = `flex min-h-[76px] w-full items-center gap-3 rounded-2xl border-2 px-4 text-left ${look} ${className}`;
  if (locked) {
    return (
      <div className={box}>
        {body}
        <span className="sr-only">{mark === 'bad' ? 'not OK' : 'OK'}</span>
      </div>
    );
  }
  return (
    <button type="button" aria-pressed={Boolean(mark)} disabled={disabled} onClick={onClick} className={`d-press disabled:opacity-60 ${box}`}>
      {body}
    </button>
  );
}

/** A small status label in the header or on the run screen. */
export function StatusPill({ icon, tone, children }: { icon?: IconName; tone: 'gold' | 'good' | 'warn'; children: ReactNode }) {
  const look = {
    gold: 'bg-[var(--d-gold)] text-[#06080c]',
    good: 'border border-[var(--d-good)]/45 bg-[var(--d-good-soft)] text-[var(--d-good-text)]',
    warn: 'border border-[var(--d-gold)]/50 bg-[rgba(232,187,64,0.14)] text-[var(--d-gold-text)]',
  }[tone];
  return (
    <span className={`inline-flex min-h-8 items-center gap-1.5 rounded-full px-3 text-[14px] font-semibold ${look}`}>
      {icon ? <Icon name={icon} size={16} className="shrink-0" /> : <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-current" />}
      {children}
    </span>
  );
}
