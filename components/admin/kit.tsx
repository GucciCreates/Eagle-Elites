'use client';

import { useEffect, useState, type ReactNode } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import Icon, { type IconName } from '@/components/ui/icons';
import { card } from './ui';
import { formatPkr } from '@/lib/money';

/** True when a table or function from a newer database update isn't there yet. */
export const missingTable = (message?: string) => /does not exist|schema cache|could not find/i.test(message ?? '');

export const shortDate = (iso: string) =>
  new Date(`${iso.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-PK', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

export const monthLabel = (iso: string) =>
  new Date(`${iso.slice(0, 7)}-01T00:00:00Z`).toLocaleDateString('en-PK', { month: 'long', year: 'numeric', timeZone: 'UTC' });

export const pkr = formatPkr;

export const timeOf = (iso: string) =>
  new Date(iso).toLocaleTimeString('en-PK', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Karachi' });

/** Card with an eyebrow, title and hint, used by every new admin section. */
export function Panel({ eyebrow, title, hint, action, children, id }: { eyebrow?: string; title: string; hint?: ReactNode; action?: ReactNode; children: ReactNode; id: string }) {
  return (
    <section className={card} aria-labelledby={id}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          {eyebrow && <p className="text-[12px] font-medium text-zinc-400">{eyebrow}</p>}
          <h2 id={id} className={`${eyebrow ? 'mt-0.5' : ''} text-[17px] font-bold tracking-tight text-white`}>
            {title}
          </h2>
          {hint && <p className="mt-0.5 max-w-2xl text-xs text-zinc-400">{hint}</p>}
        </div>
        {action}
      </div>
      <div className="mt-4">{children}</div>
    </section>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-xl border border-dashed border-zinc-700 px-4 py-8 text-center text-sm text-zinc-400">{children}</p>;
}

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
  look: 'bg-[var(--p-earth-soft)] text-[var(--p-earth)]',
  muted: 'bg-zinc-800 text-zinc-300',
} as const;

export function Pill({ tone, children }: { tone: keyof typeof PILL; children: ReactNode }) {
  return <span className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-1 text-[12px] font-semibold leading-none ${PILL[tone]}`}>{children}</span>;
}

/** A big number with a label, for the top of a section. */
export function Stat({ label, value, tone = 'text-white', icon }: { label: string; value: ReactNode; tone?: string; icon?: IconName }) {
  return (
    <div className="rounded-xl border border-zinc-800 bg-zinc-900/80 p-3.5">
      <p className="flex items-center gap-1.5 text-[12px] font-medium text-zinc-400">
        {icon && <Icon name={icon} size={13} />}
        {label}
      </p>
      <p className={`ee-mono mt-1.5 text-[22px] font-extrabold tracking-[-0.03em] tabular-nums ${tone}`}>{value}</p>
    </div>
  );
}

/** Thumbnail of a private photo (receipt) that opens full size in a new tab. */
export function PrivatePhoto({ supabase, bucket, path, label, big = false }: { supabase: SupabaseClient; bucket: string; path: string | null; label: string; /** Fills its box instead of a thumbnail. */ big?: boolean }) {
  const sourceKey = `${bucket}:${path ?? ''}`;
  const [loaded, setLoaded] = useState<{ key: string; url: string | null; failed: boolean }>({ key: sourceKey, url: null, failed: false });
  const url = loaded.key === sourceKey ? loaded.url : null;
  const failed = loaded.key === sourceKey ? loaded.failed : false;
  useEffect(() => {
    if (!path) return;
    let cancelled = false;
    void supabase.storage
      .from(bucket)
      .createSignedUrl(path, 600)
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error || !data?.signedUrl) setLoaded({ key: sourceKey, url: null, failed: true });
        else setLoaded({ key: sourceKey, url: data.signedUrl, failed: false });
      });
    return () => {
      cancelled = true;
    };
  }, [bucket, path, sourceKey, supabase]);

  if (!path) return <span className={big ? 'grid h-full min-h-32 place-items-center text-sm text-zinc-400' : 'text-xs text-zinc-500'}>{big ? 'No screenshot was attached' : 'No photo'}</span>;
  if (failed) return <span className={big ? 'grid h-full min-h-32 place-items-center text-sm text-red-300' : 'text-xs text-red-300'}>Photo unavailable</span>;
  if (!url && big) return <span className="block h-full min-h-56 animate-pulse bg-zinc-800" aria-label="Loading photo" />;
  if (!url) return <span className="block h-16 w-16 animate-pulse rounded-xl bg-zinc-800" aria-label="Loading photo" />;
  const pdf = /\.pdf$/i.test(path);
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" className={`group block shrink-0 ${big ? 'h-full' : ''}`} aria-label={`Open ${label}`}>
      {big ? (
        pdf ? (
          <span className="grid h-full min-h-32 place-items-center text-sm font-semibold text-yellow-300">Open the PDF ↗</span>
        ) : (
          // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL, not optimisable
          <img src={url} alt={label} onError={() => setLoaded({ key: sourceKey, url: null, failed: true })} className="max-h-[22rem] w-full object-contain" />
        )
      ) : pdf ? (
        <span className="grid h-16 w-16 place-items-center rounded-xl border border-zinc-700 text-xs font-semibold text-zinc-300">PDF</span>
      ) : (
        // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL, not optimisable
        <img src={url} alt={label} onError={() => setLoaded({ key: sourceKey, url: null, failed: true })} className="h-16 w-16 rounded-xl border border-zinc-700 object-cover transition group-hover:border-yellow-400" />
      )}
    </a>
  );
}

/** Two or more choices in a row (filters inside a section). */
export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: { key: T; label: string; count?: number }[]; onChange: (value: T) => void; label: string }) {
  return (
    <div role="tablist" aria-label={label} className="inline-flex flex-wrap items-center gap-1 rounded-xl bg-zinc-800 p-1">
      {options.map((option) => {
        const on = option.key === value;
        return (
          <button
            key={option.key}
            type="button"
            role="tab"
            aria-selected={on}
            onClick={() => onChange(option.key)}
            className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3.5 text-[13.5px] transition ${on ? 'ee-seg-active font-bold' : 'font-medium text-zinc-400 hover:text-white'}`}
          >
            {option.label}
            {option.count !== undefined && option.count > 0 && (
              <span className={`ee-mono rounded px-1.5 py-0.5 text-[11.5px] leading-none tabular-nums ${on ? 'bg-zinc-800 text-zinc-200' : 'text-zinc-400'}`}>{option.count}</span>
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

/** On or off: green when it's on, like every switch in the apps. */
export function Switch({ on, label, disabled, onChange }: { on: boolean; label: string; disabled?: boolean; onChange: (on: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className={`relative h-6 w-11 shrink-0 rounded-full border transition disabled:opacity-60 ${on ? 'border-emerald-500 bg-emerald-500' : 'border-zinc-700 bg-zinc-800'}`}
    >
      <span aria-hidden="true" className={`absolute top-1/2 h-4 w-4 -translate-y-1/2 rounded-full transition-all ${on ? 'left-6 bg-[#fff]' : 'left-1 bg-zinc-400'}`} />
    </button>
  );
}

/**
 * Edit controls a staff role may not use (accounts staff on operations pages):
 * everything inside is shown but can't be pressed, matching what the database
 * allows. Takes no space of its own.
 */
export function EditArea({ canEdit, children }: { canEdit: boolean; children: ReactNode }) {
  return (
    <fieldset disabled={!canEdit} className="contents">
      {children}
    </fieldset>
  );
}

export function ViewOnlyNote({ canEdit }: { canEdit: boolean }) {
  if (canEdit) return null;
  return <p className="mb-4 rounded-xl border border-zinc-700 bg-zinc-900/60 px-4 py-2.5 text-sm text-zinc-300">Your role can see this page but not change it.</p>;
}
