'use client';

import { useEffect, useId, useRef, type ReactNode } from 'react';
import Icon, { type IconName } from '@/components/ui/icons';

/** A notice shown at the top of the driver app, with an optional Undo. */
export type DriverToast = { id: number; tone: 'ok' | 'warn' | 'error'; text: string; undo?: () => void };

const TOAST_TONE = {
  ok: 'bg-[#14532d] text-[#dcfce7]',
  warn: 'bg-[#713f12] text-[#fef3c7]',
  error: 'bg-[#7f1d1d] text-[#fee2e2]',
} as const;

export function Toast({ toast, onClose }: { toast: DriverToast | null; onClose: () => void }) {
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(onClose, toast.undo ? 6000 : 3500);
    return () => window.clearTimeout(timer);
  }, [toast, onClose]);

  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 top-3 z-[60] flex justify-center px-3">
      {toast && (
        <div
          key={toast.id}
          role={toast.tone === 'error' ? 'alert' : 'status'}
          className={`d-toast pointer-events-auto flex w-full max-w-md items-center gap-3 rounded-2xl px-4 py-3.5 text-base font-semibold shadow-[0_16px_40px_rgba(0,0,0,0.4)] ${TOAST_TONE[toast.tone]}`}
        >
          <Icon name={toast.tone === 'ok' ? 'whatsapp' : 'alert'} size={22} className="shrink-0" />
          <span className="min-w-0 flex-1">{toast.text}</span>
          {toast.undo && (
            <button
              type="button"
              onClick={() => {
                toast.undo?.();
                onClose();
              }}
              className="d-press min-h-11 shrink-0 rounded-xl bg-white/15 px-4 text-base font-bold"
            >
              Undo
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** Bottom sheet with a dimmed backdrop. Closes on backdrop tap or Escape. */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    panel.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
      previous?.focus?.();
    };
  }, [onClose]);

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

/** A large tile button with an icon above a short word. */
export function Tile({
  icon,
  label,
  onClick,
  on = false,
  tone = 'good',
  disabled,
}: {
  icon: IconName;
  label: string;
  onClick: () => void;
  on?: boolean;
  tone?: 'good' | 'bad';
  disabled?: boolean;
}) {
  const active =
    tone === 'good'
      ? 'border-[var(--d-good)] bg-[var(--d-good-soft)] text-[var(--d-good-text)]'
      : 'border-[var(--d-bad-line)] bg-[rgba(248,113,113,0.12)] text-[var(--d-bad-text)]';
  return (
    <button
      type="button"
      aria-pressed={on}
      disabled={disabled}
      onClick={onClick}
      className={`d-press flex min-h-[88px] w-full flex-col items-center justify-center gap-1.5 rounded-[20px] border-2 text-lg font-bold disabled:opacity-60 ${on ? active : 'border-[var(--d-line)] bg-[var(--d-card)]'}`}
    >
      <Icon name={on ? (tone === 'good' ? 'check' : 'alert') : icon} size={30} strokeWidth={on ? 2.6 : 1.9} />
      {label}
    </button>
  );
}
