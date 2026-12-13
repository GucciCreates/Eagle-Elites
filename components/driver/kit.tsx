'use client';

import { useId, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import Icon, { type IconName } from '@/components/ui/icons';
import { Toast as SharedToast, type ToastMessage } from '@/components/ui/toast';
import type { VanCheck } from '@/lib/driver/trip-flow';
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

export const CHECK_ITEMS: { key: Exclude<keyof VanCheck, 'cleared_at'>; label: string; icon: IconName }[] = [
  { key: 'brakes_ok', label: 'Brakes', icon: 'brake' },
  { key: 'tyres_ok', label: 'Tyres', icon: 'tyre' },
  { key: 'lights_ok', label: 'Lights', icon: 'bulb' },
  { key: 'fuel_ok', label: 'Fuel', icon: 'fuel' },
  { key: 'mirrors_horn_ok', label: 'Mirrors & horn', icon: 'mirror' },
];

/** One part of the van check: icon, word, and a tick (or a warning) once marked. */
export function CheckTile({
  icon,
  label,
  mark,
  onClick,
  disabled,
  className = '',
}: {
  icon: IconName;
  label: string;
  mark: 'ok' | 'bad' | undefined;
  onClick: () => void;
  disabled?: boolean;
  className?: string;
}) {
  const look =
    mark === 'ok' ? 'border-[var(--d-good)] bg-[var(--d-card)]' : mark === 'bad' ? 'border-[var(--d-bad-line)] bg-[var(--d-bad-soft)] text-[var(--d-bad-text)]' : 'border-[var(--d-line)] bg-[var(--d-card)]';
  const body = (
    <>
      <Icon name={icon} size={30} className={mark === 'bad' ? '' : 'text-[var(--d-muted)]'} />
      <span className="text-[19px] font-bold">{label}</span>
      {mark && <Icon name={mark === 'ok' ? 'check' : 'alert'} size={24} strokeWidth={2.6} className={mark === 'ok' ? 'text-[var(--d-good-text)]' : ''} />}
    </>
  );
  const box = `flex min-h-[76px] w-full items-center gap-3 rounded-2xl border-2 px-4 text-left ${look} ${className}`;
  return (
    <button type="button" aria-pressed={Boolean(mark)} disabled={disabled} onClick={onClick} className={`d-press disabled:opacity-60 ${box}`}>
      {body}
    </button>
  );
}

const PILL = {
  gold: 'bg-[var(--d-gold)] text-[#06080c]',
  good: 'border border-[var(--d-good)]/45 bg-[var(--d-good-soft)] text-[var(--d-good-text)]',
  warn: 'border border-[var(--d-gold)]/50 bg-[var(--d-gold-soft)] text-[var(--d-gold-text)]',
  bad: 'border border-[var(--d-bad-line)]/60 bg-[var(--d-bad-soft)] text-[var(--d-bad-text)]',
  quiet: 'border border-[var(--d-line)] text-[var(--d-muted)]',
} as const;
export type Tone = keyof typeof PILL;

/** A small status label: "16 Confirmed", "Offline-ready". */
export function StatusPill({ icon, tone, children, className = '' }: { icon?: IconName; tone: Tone; children: ReactNode; className?: string }) {
  return (
    <span className={`inline-flex min-h-8 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 text-[14px] font-semibold ${PILL[tone]} ${className}`}>
      {children}
      {icon && <Icon name={icon} size={15} strokeWidth={2.4} className="shrink-0" />}
    </span>
  );
}

/** A section's small heading. */
export function Label({ children, id }: { children: ReactNode; id?: string }) {
  return (
    <h2 id={id} className="mb-3 text-[14px] font-bold uppercase tracking-[0.05em] text-[var(--d-muted)]">
      {children}
    </h2>
  );
}

/** Opens the stop in Google Maps. */
export function MapsLink({ href, place }: { href: string; place: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      aria-label={`Open ${place} in Google Maps`}
      className="d-press d-edge flex min-h-12 shrink-0 items-center gap-1.5 rounded-xl border-2 border-[var(--d-call-line)]/60 bg-[var(--d-call-soft)] px-3.5 text-[16px] font-bold text-[var(--d-call-text)]"
    >
      <Icon name="arrow-up-right" size={19} /> Maps
    </a>
  );
}

/** The one big button of a screen. */
export function BigButton({ tone = 'gold', children, ...props }: { tone?: 'gold' | 'good'; children: ReactNode } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      {...props}
      className={`d-press ${tone === 'gold' ? 'd-big bg-[var(--d-gold)] text-[#06080c]' : 'd-big d-big-good bg-[var(--d-good)] text-[var(--d-good-ink)]'} flex min-h-[68px] w-full items-center justify-center gap-2.5 rounded-2xl px-3 text-[19px] font-extrabold leading-tight tracking-[0.01em] disabled:bg-[var(--d-line)] disabled:text-[var(--d-muted)]`}
    >
      {children}
    </button>
  );
}

export type DriverTab = 'shifts' | 'run' | 'logs';
const TABS: { id: DriverTab; label: string; icon: IconName }[] = [
  { id: 'shifts', label: 'Today’s Shifts', icon: 'shifts' },
  { id: 'run', label: 'Active Run', icon: 'wheel' },
  { id: 'logs', label: 'Van & Logs', icon: 'van-log' },
];

/** The three big tabs at the bottom. */
export function TabBar({ tab, onChange, running }: { tab: DriverTab; onChange: (tab: DriverTab) => void; running: boolean }) {
  return (
    <nav aria-label="Driver sections" className="fixed inset-x-0 bottom-0 z-40 border-t-2 border-[var(--d-tab-edge)] bg-[var(--d-bar)] pb-[env(safe-area-inset-bottom)]">
      <div className="mx-auto grid w-full max-w-lg grid-cols-3">
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-current={tab === item.id ? 'page' : undefined}
            onClick={() => onChange(item.id)}
            className="d-tab d-press relative flex min-h-[74px] flex-col items-center justify-center gap-1 px-1 text-[14px] font-semibold"
          >
            <span className="relative">
              <Icon name={item.icon} size={28} />
              {item.id === 'run' && running && tab !== 'run' && <span aria-hidden="true" className="absolute -right-1.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-[var(--d-good)]" />}
            </span>
            {item.label}
            {item.id === 'run' && running && <span className="sr-only">, running</span>}
          </button>
        ))}
      </div>
    </nav>
  );
}
