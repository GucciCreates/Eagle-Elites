'use client';

import type { ReactNode } from 'react';
import { inputClass, stateClass } from '@/components/auth/form-ui';

/** On a phone the page's own sheet is the card. */
export const cardClass = 'sm:rounded-2xl sm:border sm:border-[var(--p-line)] sm:bg-[var(--p-card)] sm:p-6';

/** A heading over a group of fields. */
export function GroupTitle({ children, id }: { children: ReactNode; id?: string }) {
  return <h2 id={id} className="mb-3 text-[16px] font-semibold tracking-[-0.015em] text-white">{children}</h2>;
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
    <div role="group" aria-label={label} className="grid auto-cols-fr grid-flow-col gap-1 rounded-[14px] bg-[var(--p-inset)] p-1">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
          className={`min-h-11 rounded-[10px] px-2 text-[14.5px] font-semibold leading-5 transition-[background-color,color,box-shadow] duration-200 ${option.value === value ? 'bg-[var(--p-card)] text-white shadow-[0_0_0_1px_rgba(16,20,24,0.06),0_2px_6px_-2px_rgba(16,20,24,0.16)]' : 'text-zinc-400 hover:text-white'}`}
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
        <span aria-hidden="true" className="pointer-events-none absolute right-4 top-1/2 h-2 w-2 -translate-y-[70%] rotate-45 border-b-[1.5px] border-r-[1.5px] border-zinc-400" />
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
