'use client';

import { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { PHOTO_BUCKET } from '@/lib/onboarding/documents';

const CACHE = new Map<string, { url: string; expires: number }>();
const IN_FLIGHT = new Map<string, Promise<string | null>>();

function getSignedPhotoUrl(path: string): Promise<string | null> {
  const now = Date.now();
  const hit = CACHE.get(path);
  if (hit && hit.expires > now) return Promise.resolve(hit.url);

  const pending = IN_FLIGHT.get(path);
  if (pending) return pending;

  const client = createClient();
  const request = client.storage
    .from(PHOTO_BUCKET)
    .createSignedUrl(path, 3600)
    .then(({ data }) => {
      IN_FLIGHT.delete(path);
      if (!data?.signedUrl) return null;
      CACHE.set(path, { url: data.signedUrl, expires: Date.now() + 50 * 60 * 1000 });
      return data.signedUrl;
    })
    .catch(() => {
      IN_FLIGHT.delete(path);
      return null;
    });

  IN_FLIGHT.set(path, request);
  return request;
}

/**
 * Small passport-style student photo for office and driver lists.
 * Caches signed URLs in memory and falls back cleanly to initials when missing.
 */
export default function StudentPhoto({
  name,
  path,
  size = 'sm',
  rounded = 'portrait',
}: {
  name: string;
  path?: string | null;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  rounded?: 'portrait' | 'circle';
}) {
  const cached = path ? CACHE.get(path) : undefined;
  const [url, setUrl] = useState<string | null>(() => (cached && cached.expires > Date.now() ? cached.url : null));

  useEffect(() => {
    if (!path) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- clear stale photo when path becomes empty
      setUrl(null);
      return;
    }
    const hit = CACHE.get(path);
    if (hit && hit.expires > Date.now()) {
      setUrl(hit.url);
      return;
    }
    setUrl(null);
    let cancelled = false;
    void getSignedPhotoUrl(path).then((signed) => {
      if (!cancelled) setUrl(signed);
    });
    return () => {
      cancelled = true;
    };
  }, [path]);

  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('');

  const dims =
    rounded === 'circle'
      ? { xs: 'h-7 w-7 text-[11px]', sm: 'h-8 w-8 text-xs', md: 'h-10 w-10 text-sm', lg: 'h-11 w-11 text-base', xl: 'h-20 w-20 text-2xl' }[size]
      : { xs: 'h-8 w-[25px] text-[10px]', sm: 'h-9 w-[28px] text-[11px]', md: 'h-11 w-[34px] text-xs', lg: 'h-14 w-[44px] text-sm', xl: 'h-[86px] w-[67px] text-2xl' }[size];
  const shape = rounded === 'circle' ? 'rounded-full' : size === 'xl' ? 'rounded-xl' : 'rounded-md';

  if (url) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- private signed passport photo
      <img
        src={url}
        alt=""
        aria-hidden="true"
        loading="lazy"
        onError={() => {
          if (path) CACHE.delete(path);
          setUrl(null);
        }}
        className={`shrink-0 ${dims} ${shape} border border-white/15 bg-zinc-800 object-cover object-top`}
      />
    );
  }

  return (
    <span
      aria-hidden="true"
      className={`grid shrink-0 place-items-center bg-[#1f6f99] font-semibold !text-white ${dims} ${shape}`}
    >
      {initials || '?'}
    </span>
  );
}
