'use client';

import type { ReactNode } from 'react';
import { inputClass, stateClass } from '@/components/auth/form-ui';

export const cardClass = 'rounded-2xl border border-[var(--p-line)] bg-[var(--p-card)] p-4 sm:p-6';

/** A heading over a group of fields. */
export function GroupTitle({ children, id }: { children: ReactNode; id?: string }) {
  return <h2 id={id} className="mb-3 text-[16px] font-bold tracking-[-0.01em] text-white">{children}</h2>;
}

/** Two or more choices in one bar, one of them on. */
export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: ReactNode }[];
  onChange: (value: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="grid auto-cols-fr grid-flow-col gap-1 rounded-xl bg-[var(--p-inset)] p-1">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
          className={`min-h-11 rounded-lg px-2 text-[14.5px] font-semibold leading-5 transition ${option.value === value ? 'bg-yellow-400 text-[#101418]' : 'text-zinc-300 hover:text-white'}`}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

/** A dropdown with its label beside it (above it on phones) and an optional badge inside. */
export function SelectRow({
  id,
  label,
  value,
  onChange,
  error,
  badge,
  disabled,
  children,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  /** Sits inside the box on wide screens, beside the label on phones. */
  badge?: { text: string; tone: string } | null;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="grid gap-1.5 sm:grid-cols-[7rem_1fr] sm:items-center sm:gap-4">
      <label htmlFor={id} className="text-[14.5px] font-medium text-zinc-200">{label}</label>
      <div className="relative min-w-0">
        <select
          id={id}
          value={value}
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          aria-describedby={[error && `${id}-error`, badge && `${id}-badge`].filter(Boolean).join(' ') || undefined}
          onChange={(event) => onChange(event.target.value)}
          className={`${inputClass} ${stateClass(error)} appearance-none truncate pr-11 ${badge ? 'sm:pr-40' : ''}`}
        >
          {children}
        </select>
        <span aria-hidden="true" className="pointer-events-none absolute right-4 top-1/2 h-2 w-2 -translate-y-[70%] rotate-45 border-b-2 border-r-2 border-zinc-400" />
        {badge && (
          <span id={`${id}-badge`} className={`pointer-events-none absolute right-0 top-[-1.85rem] rounded-full border px-2.5 py-0.5 text-[12.5px] font-medium sm:right-10 sm:top-1/2 sm:-translate-y-1/2 ${badge.tone}`}>
            {badge.text}
          </span>
        )}
      </div>
      {error && <p id={`${id}-error`} className="text-[13px] text-red-300 sm:col-start-2 sm:-mt-2">{error}</p>}
    </div>
  );
}

/** A setting you switch on or off, as a whole tappable card. */
export function SwitchCard({ checked, onChange, icon, title, note }: { checked: boolean; onChange: (value: boolean) => void; icon: ReactNode; title: ReactNode; note: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`flex w-full items-center gap-3.5 rounded-xl border px-4 py-3.5 text-left transition ${checked ? 'border-yellow-400 bg-[var(--p-sun-soft)]' : 'border-[var(--p-line-strong)] bg-[var(--p-card)] hover:border-zinc-500'}`}
    >
      <span className={checked ? 'text-yellow-300' : 'text-zinc-400'}>{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-semibold leading-5 text-white">{title}</span>
        <span className="mt-0.5 block text-[13.5px] leading-5 text-zinc-400">{note}</span>
      </span>
      <span aria-hidden="true" className={`relative h-7 w-12 shrink-0 rounded-full transition ${checked ? 'bg-yellow-400' : 'bg-zinc-700'}`}>
        <span className={`absolute top-1 h-5 w-5 rounded-full transition-all ${checked ? 'left-6 bg-[#101418]' : 'left-1 bg-[#fff]'}`} />
      </span>
    </button>
  );
}
