'use client';

import { useEffect, useState, type ReactNode } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import Icon, { type IconName } from '@/components/ui/icons';
import { card } from './ui';

/** True when a table or function from a newer database update isn't there yet. */
export const missingTable = (message?: string) => /does not exist|schema cache|could not find/i.test(message ?? '');

export const shortDate = (iso: string) =>
  new Date(`${iso.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-PK', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

export const monthLabel = (iso: string) =>
  new Date(`${iso.slice(0, 7)}-01T00:00:00Z`).toLocaleDateString('en-PK', { month: 'long', year: 'numeric', timeZone: 'UTC' });

export const pkr = (value: number) => `PKR ${Math.round(value).toLocaleString('en-PK')}`;

export const timeOf = (iso: string) =>
  new Date(iso).toLocaleTimeString('en-PK', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Karachi' });

/** Card with an eyebrow, title and hint, used by every new admin section. */
export function Panel({ eyebrow, title, hint, action, children, id }: { eyebrow?: string; title: string; hint?: ReactNode; action?: ReactNode; children: ReactNode; id: string }) {
  return (
    <section className={card} aria-labelledby={id}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          {eyebrow && <p className="text-xs font-semibold uppercase tracking-[0.16em] text-yellow-300">{eyebrow}</p>}
          <h2 id={id} className="mt-1 text-xl font-semibold text-white">
            {title}
          </h2>
          {hint && <p className="mt-1 max-w-2xl text-sm text-zinc-400">{hint}</p>}
        </div>
        {action}
      </div>
      <div className="mt-5">{children}</div>
    </section>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-xl border border-dashed border-zinc-700 px-4 py-8 text-center text-sm text-zinc-400">{children}</p>;
}

/** Placeholder rows while a list loads. */
export function Loading({ rows = 3, label = 'Loading' }: { rows?: number; label?: string }) {
  return (
    <div role="status" aria-live="polite" className="space-y-2">
      <span className="sr-only">{label}…</span>
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} aria-hidden="true" className="ee-skeleton h-14" style={{ opacity: 1 - index * 0.22 }} />
      ))}
    </div>
  );
}

/** Shown when data couldn't be fetched, so a failure never looks like "nothing here". */
export function LoadError({ what = 'this', onRetry }: { what?: string; onRetry: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-red-400/30 bg-red-500/[0.04] px-4 py-8 text-center">
      <Icon name="alert" size={22} className="text-red-300" />
      <p className="text-sm text-red-100">Couldn&apos;t load {what}. Check the connection and try again.</p>
      <button type="button" onClick={onRetry} className="min-h-10 rounded-lg border border-zinc-700 bg-zinc-900 px-4 text-sm font-medium text-zinc-100 transition hover:border-yellow-400/60 active:scale-[0.98]">
        Try again
      </button>
    </div>
  );
}

export { useRetry } from '@/lib/use-retry';

export function NeedsUpdate({ what }: { what: string }) {
  return (
    <p className="rounded-xl border border-amber-400/20 bg-amber-400/[0.05] px-4 py-3 text-sm text-amber-100">
      {what} appears once the latest database update is applied.
    </p>
  );
}

const PILL = {
  good: 'bg-emerald-500/15 text-emerald-200',
  warn: 'bg-amber-400/15 text-amber-200',
  bad: 'bg-red-500/15 text-red-200',
  info: 'bg-sky-500/15 text-sky-200',
  muted: 'bg-zinc-800 text-zinc-300',
} as const;

export function Pill({ tone, children }: { tone: keyof typeof PILL; children: ReactNode }) {
  return <span className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-1 text-xs font-semibold ${PILL[tone]}`}>{children}</span>;
}

/** A big number with a label, for the top of a section. */
export function Stat({ label, value, tone = 'text-white', icon }: { label: string; value: ReactNode; tone?: string; icon?: IconName }) {
  return (
    <div className="rounded-2xl border border-zinc-800 bg-zinc-950/60 p-4">
      <p className="flex items-center gap-1.5 text-xs text-zinc-400">
        {icon && <Icon name={icon} size={14} />}
        {label}
      </p>
      <p className={`ee-mono mt-1 text-2xl font-semibold ${tone}`}>{value}</p>
    </div>
  );
}

/** Thumbnail of a private photo (receipt) that opens full size in a new tab. */
export function PrivatePhoto({ supabase, bucket, path, label }: { supabase: SupabaseClient; bucket: string; path: string | null; label: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!path) return;
    let cancelled = false;
    void supabase.storage
      .from(bucket)
      .createSignedUrl(path, 600)
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error || !data?.signedUrl) setFailed(true);
        else setUrl(data.signedUrl);
      });
    return () => {
      cancelled = true;
    };
  }, [bucket, path, supabase]);

  if (!path) return <span className="text-xs text-zinc-500">No photo</span>;
  if (failed) return <span className="text-xs text-red-300">Photo unavailable</span>;
  if (!url) return <span className="block h-16 w-16 animate-pulse rounded-xl bg-zinc-800" aria-label="Loading photo" />;
  const pdf = /\.pdf$/i.test(path);
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" className="group block shrink-0" aria-label={`Open ${label}`}>
      {pdf ? (
        <span className="grid h-16 w-16 place-items-center rounded-xl border border-zinc-700 text-xs font-semibold text-zinc-300">PDF</span>
      ) : (
        // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL, not optimisable
        <img src={url} alt={label} className="h-16 w-16 rounded-xl border border-zinc-700 object-cover transition group-hover:border-yellow-400" />
      )}
    </a>
  );
}

/** Two or more choices in a row (filters inside a section). */
export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: { key: T; label: string; count?: number }[]; onChange: (value: T) => void; label: string }) {
  return (
    <div role="tablist" aria-label={label} className="flex flex-wrap gap-1.5">
      {options.map((option) => {
        const on = option.key === value;
        return (
          <button
            key={option.key}
            type="button"
            role="tab"
            aria-selected={on}
            onClick={() => onChange(option.key)}
            className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition ${on ? 'bg-yellow-400 text-black' : 'border border-zinc-700 text-zinc-300 hover:bg-zinc-800'}`}
          >
            {option.label}
            {option.count !== undefined && option.count > 0 && (
              <span className={`rounded-full px-1.5 text-[10px] ${on ? 'bg-black/20' : 'bg-zinc-700'}`}>{option.count}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export function useAdminId(supabase: SupabaseClient) {
  const [id, setId] = useState<string | null>(null);
  useEffect(() => {
    void supabase.auth.getUser().then(({ data }) => setId(data.user?.id ?? null));
  }, [supabase]);
  return id;
}
