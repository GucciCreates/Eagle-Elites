'use client';

import Link from 'next/link';
import { useEffect } from 'react';
import Icon from '@/components/ui/icons';
import { WHATSAPP_GENERAL } from '@/lib/brand';
import { reportClientError } from '@/lib/errors/report-client';

/**
 * Friendly fallback for unexpected errors. Logs only the error's name and
 * server digest (an opaque ID that matches the server log), never its message
 * or data, so nothing personal ends up in the browser console.
 */
export default function ErrorScreen({
  error,
  retry,
  area = 'page',
  backHref = '/',
  backLabel = 'Go to home',
}: {
  error: unknown;
  retry: () => void;
  area?: string;
  backHref?: string;
  backLabel?: string;
}) {
  const digest =
    typeof error === 'object' && error && 'digest' in error ? String((error as { digest?: unknown }).digest ?? '') : '';

  useEffect(() => {
    const name = error instanceof Error ? error.name : typeof error;
    console.error(`[eagles-elite] ${area} error`, { name, digest: digest || undefined });
    // Errors with a digest came from the server, which has already logged them.
    if (!digest) reportClientError(error);
  }, [area, digest, error]);

  return (
    <main role="alert" className="flex min-h-[75vh] flex-1 items-center justify-center bg-[#06080c] px-5 py-16 text-white">
      <section className="ee-enter w-full max-w-xl rounded-2xl border border-white/12 bg-[linear-gradient(180deg,#0d1219,#101721)] p-6 sm:p-8">
        <span className="grid h-16 w-16 place-items-center rounded-full bg-yellow-400/20 text-yellow-400">
          <Icon name="lifebuoy" size={36} />
        </span>
        <h1 className="mt-5 text-[1.6rem] font-bold tracking-tight">Temporary roadblock</h1>
        <p className="mt-2 text-[16px] leading-7 text-zinc-300">We couldn’t load this {area} right now. It’s usually a brief signal drop.</p>
        <div className="mt-6 flex flex-col gap-x-5 gap-y-3 sm:flex-row sm:items-center">
          <button type="button" onClick={() => retry()} className="ee-btn ee-btn-primary">
            Try again <Icon name="refresh" size={18} />
          </button>
          <a href={WHATSAPP_GENERAL} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center justify-center gap-2 text-[15.5px] font-semibold text-emerald-400 underline-offset-4 hover:underline">
            <Icon name="whatsapp" size={20} /> Message the office on WhatsApp
          </a>
        </div>
        <div className="mt-7 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t border-white/12 pt-4 text-[13.5px]">
          <Link href={backHref} className="text-zinc-300 underline-offset-4 hover:text-white hover:underline">{backLabel}</Link>
          {digest && <p className="ee-mono text-zinc-400">Ref: {digest}</p>}
        </div>
      </section>
    </main>
  );
}
