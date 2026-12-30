'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { SupabaseClient } from '@supabase/supabase-js';
import Icon from '@/components/ui/icons';
import { useDialog } from '@/lib/ui/use-dialog';

/** Thumbnail of a private photo (CNIC / passport / receipt) that opens full size in a clean lightbox (or new tab for PDFs). */
export default function PrivatePhoto({ supabase, bucket, path, label, big = false }: { supabase: SupabaseClient; bucket: string; path: string | null; label: string; /** Fills its box instead of a thumbnail. */ big?: boolean }) {
  const sourceKey = `${bucket}:${path ?? ''}`;
  const [loaded, setLoaded] = useState<{ key: string; url: string | null; failed: boolean }>({ key: sourceKey, url: null, failed: false });
  const [open, setOpen] = useState(false);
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

  if (!path) return <span className={big ? 'grid h-full min-h-32 place-items-center text-sm text-[var(--p-mute)]' : 'text-[13px] text-[var(--p-mute)]'}>{big ? 'No screenshot was attached' : 'No photo'}</span>;
  if (failed) return <span className={big ? 'grid h-full min-h-32 place-items-center text-sm text-[var(--p-bad)]' : 'text-xs text-[var(--p-bad)]'}>Photo unavailable</span>;
  if (!url && big) return <span className="block h-full min-h-56 ee-sk-fill !rounded-none" aria-label="Loading photo" />;
  if (!url) return <span className="block h-16 w-16 ee-sk-fill" aria-label="Loading photo" />;

  const pdf = /\.pdf$/i.test(path);
  if (pdf) {
    return (
      <a href={url} target="_blank" rel="noopener noreferrer" className={`group block shrink-0 ${big ? 'h-full' : ''}`} aria-label={`Open ${label}`}>
        {big ? (
          <span className="grid h-full min-h-32 place-items-center text-sm font-semibold text-[var(--p-river)]">Open the PDF ↗</span>
        ) : (
          <span className="grid h-16 w-16 place-items-center rounded-xl border border-[var(--p-line-strong)] text-xs font-semibold text-[var(--p-mute)]">PDF</span>
        )}
      </a>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`View ${label} full size`}
        className={`group relative block w-full shrink-0 cursor-zoom-in text-left ${big ? 'h-full' : 'w-16'}`}
      >
        {big ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL, not optimisable */}
            <img src={url} alt={label} onError={() => setLoaded({ key: sourceKey, url: null, failed: true })} className="max-h-[22rem] w-full object-contain" />
            <span aria-hidden="true" className="pointer-events-none absolute right-2 top-2 grid h-8 w-8 place-items-center rounded-full bg-[#101418]/70 text-white opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-visible:opacity-100">
              <Icon name="expand" size={15} />
            </span>
          </>
        ) : (
          // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL, not optimisable
          <img src={url} alt={label} onError={() => setLoaded({ key: sourceKey, url: null, failed: true })} className="h-16 w-16 rounded-xl border border-[var(--p-line-strong)] object-cover transition group-hover:border-[var(--p-mute)]" />
        )}
      </button>
      {open && <PhotoLightbox url={url} label={label} onClose={() => setOpen(false)} />}
    </>
  );
}

/** Full-screen zoom modal for inspecting CNIC / passport / receipt photos. */
function PhotoLightbox({ url, label, onClose }: { url: string; label: string; onClose: () => void }) {
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);
  useDialog(true, panel, onClose);

  if (typeof document === 'undefined') return null;
  return createPortal(
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-[#101418]/80 p-4 backdrop-blur-md sm:p-6">
      <button type="button" aria-label="Close photo" tabIndex={-1} onClick={onClose} className="absolute inset-0 cursor-default" />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="ee-enter relative z-10 flex max-h-[92dvh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#12171c] text-white shadow-[0_28px_64px_-16px_rgba(0,0,0,0.65)] outline-none"
      >
        <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3">
          <h2 id={titleId} className="min-w-0 truncate text-[15px] font-semibold text-white">{label}</h2>
          <div className="flex shrink-0 items-center gap-1.5">
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 text-[13px] font-semibold text-white transition hover:bg-white/10"
            >
              Open original <Icon name="arrow-up-right" size={14} />
            </a>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close photo"
              className="grid h-10 w-10 place-items-center rounded-xl bg-white/10 text-white transition hover:bg-white/20"
            >
              <Icon name="close" size={18} />
            </button>
          </div>
        </div>
        <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto bg-[#0b0f13] p-3 sm:p-5">
          {/* eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL */}
          <img src={url} alt={label} className="max-h-[78dvh] max-w-full rounded-lg object-contain" />
        </div>
      </div>
    </div>,
    document.body,
  );
}
