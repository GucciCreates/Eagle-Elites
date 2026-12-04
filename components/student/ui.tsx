'use client';

import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import Icon from '@/components/ui/icons';

/** Small glyphs the shared icon set doesn't have yet. */
export function Glyph({ name, size = 20, className }: { name: 'star' | 'close' | 'pause' | 'upload' | 'chevron' | 'copy' | 'swap'; size?: number; className?: string }) {
  const paths: Record<typeof name, ReactNode> = {
    star: <path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3 6.5 20.2l1-6.2L3 9.6l6.2-.9z" fill="currentColor" stroke="none" />,
    close: <path d="M6 6l12 12M18 6 6 18" />,
    pause: <path d="M9 5v14M15 5v14" />,
    upload: <path d="M12 16V4m0 0-5 5m5-5 5 5M4 20h16" />,
    chevron: <path d="m9 6 6 6-6 6" />,
    copy: <path d="M9 9h10v10H9zM5 15V5h10" />,
    swap: <path d="M7 4 3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7" />,
  };
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
      {paths[name]}
    </svg>
  );
}

export type StudentToast = { id: number; tone: 'ok' | 'warn' | 'error'; text: string; undo?: () => void };

const TOAST_TONE = {
  ok: 'bg-[#14532d] text-[#dcfce7]',
  warn: 'bg-[#713f12] text-[#fef3c7]',
  error: 'bg-[#7f1d1d] text-[#fee2e2]',
} as const;

export function Toast({ toast, onClose }: { toast: StudentToast | null; onClose: () => void }) {
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(onClose, toast.undo ? 6000 : 3800);
    return () => window.clearTimeout(timer);
  }, [toast, onClose]);

  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 top-3 z-[70] flex justify-center px-4">
      {toast && (
        <div
          key={toast.id}
          role={toast.tone === 'error' ? 'alert' : 'status'}
          className={`st-toast pointer-events-auto flex w-full max-w-md items-center gap-3 rounded-2xl px-4 py-3 text-[15px] font-semibold shadow-[0_16px_40px_rgba(0,0,0,0.45)] ${TOAST_TONE[toast.tone]}`}
        >
          <Icon name={toast.tone === 'ok' ? 'check' : 'bell'} size={18} className="shrink-0" />
          <span className="min-w-0 flex-1">{toast.text}</span>
          {toast.undo && (
            <button
              type="button"
              onClick={() => {
                toast.undo?.();
                onClose();
              }}
              className="st-press min-h-10 shrink-0 rounded-xl bg-white/15 px-3.5 text-sm font-bold"
            >
              Undo
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** Bottom sheet on phones, centred dialog from 640px. */
export function Sheet({ title, subtitle, onClose, children }: { title: string; subtitle?: string; onClose: () => void; children: ReactNode }) {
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

  // Portal into the app root: animated ancestors (transforms) would otherwise trap a fixed overlay.
  if (typeof document === 'undefined') return null;
  return createPortal(
    <div className="st-fade fixed inset-0 z-[60] flex flex-col justify-end bg-black/65 sm:items-center sm:justify-center sm:p-6">
      <button type="button" aria-label="Close" tabIndex={-1} onClick={onClose} className="absolute inset-0 cursor-default" />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="st-sheet relative max-h-[90vh] w-full overflow-y-auto rounded-t-[28px] border border-[var(--st-line)] bg-[var(--st-card)] px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-5 outline-none sm:max-w-lg sm:rounded-[28px] sm:p-6"
      >
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/15 sm:hidden" aria-hidden="true" />
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id={titleId} className="text-xl font-bold tracking-tight">{title}</h2>
            {subtitle && <p className="mt-1 text-sm text-[var(--st-muted)]">{subtitle}</p>}
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="st-press grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[var(--st-raised)] text-zinc-300">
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
      className={`st-press flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-[var(--st-gold)] px-5 text-base font-bold text-[#06080c] shadow-[0_10px_26px_rgba(232,187,64,0.18)] disabled:opacity-50 disabled:shadow-none ${className}`}
    >
      {children}
    </button>
  );
}

export function GhostButton({ children, className = '', ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      {...props}
      className={`st-press flex min-h-12 items-center justify-center gap-2 rounded-2xl border border-[var(--st-line-strong)] px-4 text-[15px] font-semibold text-zinc-100 hover:border-yellow-300/30 disabled:opacity-50 ${className}`}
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
    <p role={tone === 'error' ? 'alert' : 'status'} className={`rounded-2xl px-4 py-3 text-sm font-medium ${style}`}>
      {children}
    </p>
  );
}

/** Placeholder rows while a student list loads. */
export function LoadingRows({ rows = 2, label = 'Loading' }: { rows?: number; label?: string }) {
  return (
    <div role="status" aria-live="polite" className="mt-3 space-y-2">
      <span className="sr-only">{label}…</span>
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} aria-hidden="true" className="ee-skeleton h-12 !rounded-2xl" style={{ opacity: 1 - index * 0.25 }} />
      ))}
    </div>
  );
}

/** Shown when data couldn't be fetched, with a way to try again. */
export function LoadError({ what = 'this', onRetry }: { what?: string; onRetry: () => void }) {
  return (
    <div role="alert" className="mt-3 flex items-center justify-between gap-3 rounded-2xl bg-[var(--st-bad-soft)] px-4 py-3">
      <p className="text-sm font-medium text-[var(--st-bad-text)]">Couldn&apos;t load {what}.</p>
      <button type="button" onClick={onRetry} className="min-h-10 shrink-0 rounded-xl bg-white/10 px-3.5 text-sm font-semibold text-white transition active:scale-[0.97]">
        Try again
      </button>
    </div>
  );
}
