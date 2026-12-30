'use client';

import type { InputHTMLAttributes, ReactNode } from 'react';
import PasswordInput from '@/components/password-input';
import Icon from '@/components/ui/icons';
import { PASSWORD_MIN_LENGTH, passwordStrength } from '@/lib/auth/form';

// 16px text on phones: anything smaller makes iPhones zoom in on every field.
export const inputClass =
  'w-full min-h-12 rounded-xl border bg-[var(--p-card)] px-4 py-3 text-base text-white placeholder:text-zinc-500 transition-[border-color,box-shadow] duration-150 outline-none! focus:ring-4 disabled:opacity-60 sm:text-[15px]';

export function stateClass(error?: string) {
  return error
    ? 'border-red-500/60 focus:border-red-400 focus:ring-red-500/15'
    : 'border-[var(--p-line-strong)] hover:border-zinc-500 focus:border-[var(--p-river)] focus:ring-[color-mix(in_srgb,var(--p-river)_14%,transparent)]';
}

type FieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'className'> & {
  id: string;
  label: string;
  error?: string;
  hint?: ReactNode;
  labelAction?: ReactNode;
  password?: boolean;
  /** Shows a green tick inside the field. */
  valid?: boolean;
};

/** Labelled input with hint + inline error wired up for screen readers. */
export function Field({
  id,
  label,
  error,
  hint,
  labelAction,
  password,
  valid,
  'aria-describedby': extraDescription,
  ...props
}: FieldProps) {
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [errorId, hintId, extraDescription].filter(Boolean).join(' ') || undefined;
  const shared = {
    id,
    'aria-invalid': error ? true : undefined,
    'aria-describedby': describedBy,
    className: `${inputClass} ${stateClass(error)}${valid ? ' pr-12' : ''}`,
    ...props,
  };

  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between gap-3">
        <label htmlFor={id} className="text-sm font-medium text-zinc-200">
          {label}
        </label>
        {labelAction && <span className="[&>a]:-my-3 [&>a]:inline-block [&>a]:py-3">{labelAction}</span>}
      </div>
      {password ? (
        <PasswordInput {...shared} />
      ) : (
        <div className="relative">
          <input {...shared} />
          {valid && (
            <span aria-hidden="true" className="pointer-events-none absolute right-3.5 top-1/2 grid h-6 w-6 -translate-y-1/2 place-items-center rounded-full bg-[var(--p-good-soft)] text-[var(--p-good-ink)]">
              <Icon name="check" size={13} strokeWidth={2.4} />
            </span>
          )}
        </div>
      )}
      {error ? (
        <p id={errorId} className="ee-enter mt-1.5 text-[13px] text-red-300">
          {error}
        </p>
      ) : hint ? (
        <p id={hintId} className="mt-1.5 text-[13px] text-zinc-400">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

const STRENGTH_TONE = ['', 'bg-red-400', 'bg-amber-400', 'bg-yellow-300', 'bg-emerald-500'];
const STRENGTH_TEXT = ['text-zinc-400', 'text-red-300', 'text-amber-300', 'text-yellow-200', 'text-emerald-300'];

/** Four bars and a word under a new password. */
export function PasswordStrength({ value }: { value: string }) {
  const { score, label } = passwordStrength(value);
  return (
    <div className="!mt-2.5">
      <div aria-hidden="true" className="grid grid-cols-4 gap-1.5">
        {[1, 2, 3, 4].map((bar) => (
          <span key={bar} className={`h-1 rounded-full transition-colors ${bar <= score ? STRENGTH_TONE[score] : 'bg-zinc-800'}`} />
        ))}
      </div>
      <div className="mt-1.5 flex items-baseline justify-between gap-3 text-[13px]">
        <span className="text-zinc-400">At least {PASSWORD_MIN_LENGTH} characters.</span>
        <span role="status" className={STRENGTH_TEXT[score]}>
          {label && <span className="sr-only">Password strength: </span>}
          {label}
        </span>
      </div>
    </div>
  );
}

export function Alert({
  tone,
  children,
}: {
  tone: 'error' | 'success' | 'info';
  children: ReactNode;
}) {
  const styles = {
    error: 'border-red-500/20 bg-red-500/[0.07] text-red-200',
    success: 'border-emerald-500/20 bg-emerald-500/[0.07] text-emerald-200',
    info: 'border-yellow-400/40 bg-yellow-400/10 text-yellow-100',
  }[tone];

  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={`ee-enter mb-5 rounded-xl border px-4 py-3 text-[14.5px] leading-6 ${styles}`}
    >
      {children}
    </div>
  );
}

export function SubmitButton({
  loading,
  loadingText,
  children,
  disabled,
}: {
  loading: boolean;
  loadingText: string;
  children: ReactNode;
  disabled?: boolean;
}) {
  return (
    <button
      type="submit"
      disabled={loading || disabled}
      aria-busy={loading}
      className="ee-btn ee-btn-primary min-h-12 w-full text-[15px]"
    >
      {loading && (
        <span
          aria-hidden="true"
          className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent"
        />
      )}
      <span>{loading ? loadingText : children}</span>
      {!loading && <Icon name="arrow-right" size={17} />}
    </button>
  );
}

export const linkClass =
  'rounded font-semibold text-sky-200 underline-offset-4 transition hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-yellow-400/40';
