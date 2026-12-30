'use client';

import { useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Toast as SharedToast, type ToastMessage } from '@/components/ui/toast';
import { useDialog } from '@/lib/ui/use-dialog';
import { useDragDown } from '@/lib/ui/use-drag-down';
import { useLeave } from '@/lib/ui/use-leave';

/** Small glyphs the shared icon set doesn't have yet. */
export function Glyph({ name, size = 20, className }: { name: 'star' | 'close' | 'pause' | 'upload' | 'chevron' | 'copy' | 'swap' | 'edit' | 'send'; size?: number; className?: string }) {
  const paths: Record<typeof name, ReactNode> = {
    star: <path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3 6.5 20.2l1-6.2L3 9.6l6.2-.9z" fill="currentColor" stroke="none" />,
    close: <path d="M6 6l12 12M18 6 6 18" />,
    pause: <path d="M9 5v14M15 5v14" />,
    upload: <path d="M12 16V4m0 0-5 5m5-5 5 5M4 20h16" />,
    chevron: <path d="m9 6 6 6-6 6" />,
    copy: <path d="M9 9h10v10H9zM5 15V5h10" />,
    edit: <path d="M12 5H6a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-6M18.4 3.6a2 2 0 0 1 2.8 2.8L13 14.6 9.5 15.5l.9-3.5z" />,
    send: <path d="M21 3 10 14M21 3l-7 18-4-7-7-4z" />,
    swap: <path d="M7 4 3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7" />,
  };
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
      {paths[name]}
    </svg>
  );
}

export type StudentToast = ToastMessage;

/** The shared toast, in the student app's size and motion. */
export function Toast({ toast, onClose }: { toast: StudentToast | null; onClose: () => void }) {
  return <SharedToast toast={toast} onClose={onClose} motionClass="st-toast" pressClass="st-press" />;
}

/** Back down on a phone, from wherever the finger left it; a fade on a big screen. */
function sheetLeaves(copy: HTMLElement) {
  const panel = copy.querySelector<HTMLElement>('.st-sheet')!;
  const small = !matchMedia('(min-width: 640px)').matches;
  return [
    copy.animate({ backgroundColor: 'transparent', backdropFilter: 'blur(0px)' }, { duration: 220, easing: 'ease-out', fill: 'forwards' }),
    panel.animate(small ? { transform: 'translateY(100%)' } : { opacity: 0, transform: 'scale(0.98)' }, { duration: small ? 220 : 140, easing: 'cubic-bezier(0.4, 0, 0.9, 0.6)', fill: 'forwards' }),
  ];
}

/** Bottom sheet on phones, centred dialog from 640px. */
export function Sheet({ title, subtitle, onClose, children }: { title: string; subtitle?: string; onClose: () => void; children: ReactNode }) {
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);
  const whole = useRef<HTMLDivElement>(null);

  useDialog(true, panel, onClose);
  useDragDown(panel, onClose);
  useLeave(whole, sheetLeaves);

  // Portal into the app root: animated ancestors (transforms) would otherwise trap a fixed overlay.
  if (typeof document === 'undefined') return null;
  return createPortal(
    <div ref={whole} className="st-fade fixed inset-0 z-[60] flex flex-col justify-end sm:items-center sm:justify-center sm:p-6">
      <button type="button" aria-label="Close" tabIndex={-1} onClick={onClose} className="absolute inset-0 cursor-default" />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="st-sheet relative max-h-[90vh] w-full overflow-y-auto overscroll-contain rounded-t-3xl border border-[var(--st-line)] bg-[var(--st-card)] px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-3 shadow-[var(--e-3)] outline-none max-sm:border-x-0 max-sm:border-b-0 sm:max-w-lg sm:rounded-3xl sm:p-6"
      >
        <div className="mx-auto mb-3 h-[5px] w-9 rounded-full bg-[var(--st-line-strong)] sm:hidden" aria-hidden="true" />
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="min-w-0 pt-2">
            <h2 id={titleId} className="text-xl font-bold tracking-tight">{title}</h2>
            {subtitle && <p className="mt-1 text-sm leading-5 text-[var(--st-muted)]">{subtitle}</p>}
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="st-press -mr-1.5 grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[var(--st-raised)] text-[var(--st-muted)] hover:text-[var(--p-ink)]">
            <Glyph name="close" size={18} />
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.querySelector('.st-app') ?? document.body,
  );
}

export function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (value: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="st-switch st-press"
    />
  );
}

/** A heading row for a card. */
export function CardHead({ title, hint, action, id }: { title: string; hint?: ReactNode; action?: ReactNode; id?: string }) {
  return (
    <div className="mb-4 flex items-start justify-between gap-3">
      <div className="min-w-0">
        <h2 id={id} className="text-lg font-bold tracking-tight">{title}</h2>
        {hint && <p className="mt-0.5 text-sm text-[var(--st-muted)]">{hint}</p>}
      </div>
      {action}
    </div>
  );
}

export const inputClass =
  'block min-h-12 w-full rounded-2xl border border-[var(--st-line-strong)] bg-[#0b1016] px-4 text-base text-white outline-none transition placeholder:text-zinc-600 focus:border-[var(--st-gold)] focus:ring-2 focus:ring-yellow-400/15 disabled:opacity-50';

export function PrimaryButton({ children, busy, className = '', ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { busy?: boolean }) {
  return (
    <button
      type="button"
      aria-busy={busy || undefined}
      {...props}
      className={`st-press flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl border border-[#8a6200]/25 bg-[var(--st-gold)] px-5 text-base font-semibold text-[#101418] shadow-[var(--e-1)] disabled:opacity-50 ${className}`}
    >
      {children}
    </button>
  );
}

export function GhostButton({ children, className = '', ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  const hasText = /\btext-/.test(className);
  return (
    <button
      type="button"
      {...props}
      className={`st-press flex min-h-12 items-center justify-center gap-2 rounded-xl border border-[var(--st-line-strong)] bg-[var(--st-card)] px-4 text-[15px] font-semibold ${hasText ? '' : 'text-zinc-100'} hover:bg-[var(--st-raised)] disabled:opacity-50 ${className}`}
    >
      {children}
    </button>
  );
}

export function Notice({ tone, children }: { tone: 'ok' | 'error' | 'info'; children: ReactNode }) {
  const style = {
    ok: 'bg-[var(--st-good-soft)] text-[var(--st-good-text)]',
    error: 'bg-[var(--st-bad-soft)] text-[var(--st-bad-text)]',
    info: 'bg-[var(--st-info-soft)] text-[var(--st-info-text)]',
  }[tone];
  return (
    <p role={tone === 'error' ? 'alert' : 'status'} className={`rounded-xl px-4 py-3 text-sm font-medium ${style}`}>
      {children}
    </p>
  );
}
