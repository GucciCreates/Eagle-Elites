'use client';

import { useSyncExternalStore } from 'react';
import Hills from '@/components/brand/hills';
import Skeleton, { type SkeletonVariant } from '@/components/ui/skeleton';
import { BRAND } from '@/lib/brand';
import { brightScreen, readScreenMode } from '@/lib/driver/daylight';

/**
 * Full-screen loading: the official seal in the logo’s sky, over a van's
 * line from your stop to campus. `preview` adds the outline of the page that
 * is coming, so a dashboard doesn't jump into place. `app` keeps it dark for
 * someone who uses that app in night mode.
 */
export default function BrandLoader({
  label = 'Loading',
  detail = 'Syncing live route & van status',
  preview,
  app,
}: {
  label?: string;
  detail?: string;
  preview?: Exclude<SkeletonVariant, 'bar'>;
  app?: AppName;
}) {
  const night = useSyncExternalStore(never, () => isNight(app), () => false);
  return (
    <main aria-busy="true" aria-live="polite" className={`ee-loader ${night ? 'ee-night' : ''} relative isolate flex min-h-screen flex-1 flex-col items-center justify-center overflow-hidden px-5 py-10 text-[var(--p-ink)]`}>
      <div className="ee-enter flex w-full max-w-xl flex-col items-center text-center">
        <span className={`relative rounded-full ${preview ? 'h-28 w-28' : 'h-40 w-40 sm:h-52 sm:w-52'}`}>
          <span aria-hidden="true" className="ee-glow absolute -inset-5 rounded-full bg-yellow-400/30 blur-2xl" />
          {/* eslint-disable-next-line @next/next/no-img-element -- the official seal, already sized */}
          <img src={preview ? BRAND.emblemSrc : BRAND.logoSrc} alt="" width={208} height={208} className="relative h-full w-full rounded-full bg-[#fff] object-contain shadow-[0_0_0_3px_#f4b400]" />
        </span>
        <TransitLine className={preview ? 'mt-7' : 'mt-11'} />
        <p className={`font-extrabold tracking-[-0.02em] ${preview ? 'mt-5 text-xl' : 'mt-8 text-2xl sm:text-[1.7rem]'}`}>{label}…</p>
        <p className="mt-2 text-[14px] text-[var(--p-mute)] sm:text-[15px]">{detail}</p>
      </div>
      {preview && (
        <div className={`ee-enter mt-9 w-full ${preview === 'admin' ? 'max-w-4xl' : 'max-w-md'}`}>
          <Skeleton variant={preview} />
        </div>
      )}
      {!preview && <Hills wide className="-z-10" />}
    </main>
  );
}

type AppName = 'student' | 'driver' | 'admin';
const never = () => () => undefined;

/** The mode each app saved on this device: students and the office start in day mode, drivers follow the sun. */
function isNight(app?: AppName) {
  try {
    if (app === 'student') return window.localStorage.getItem('ee-student-theme') === 'dark';
    if (app === 'admin') return window.localStorage.getItem('eagle-admin-theme') === 'dark';
    if (app === 'driver') return !brightScreen(readScreenMode(window.localStorage.getItem('ee-driver-sun')));
  } catch {
    // Storage is blocked: day mode.
  }
  return false;
}

const STOPS = [
  { x: 40, label: 'Your stop' },
  { x: 260, label: 'GT Road / Kashmir Hwy' },
  { x: 480, label: 'Campus' },
];

/** Three stations and a dot that rides between them. The dot waits at campus for people who prefer less motion. */
function TransitLine({ className = '' }: { className?: string }) {
  return (
    <div aria-hidden="true" className={`w-full ${className}`}>
      <svg viewBox="0 0 520 28" className="w-full overflow-visible">
        <path d="M40 14H480" stroke="var(--p-line-strong)" strokeWidth="3" strokeLinecap="round" />
        <path d="M40 14H480" stroke="#f4b400" strokeWidth="3" strokeLinecap="round" pathLength="100" className="ee-loader-fill" />
        {STOPS.map((stop) => (
          <g key={stop.x}>
            <circle cx={stop.x} cy="14" r="10.5" fill="var(--p-card)" stroke="#f4b400" strokeWidth="2" />
            <circle cx={stop.x} cy="14" r="5.5" fill="#f4b400" />
          </g>
        ))}
        <g className="ee-loader-dot">
          <circle cx="40" cy="14" r="13" fill="var(--p-ink)" opacity="0.12" />
          <circle cx="40" cy="14" r="6.5" fill="var(--p-ink)" />
        </g>
      </svg>
      <p className="mt-2.5 flex items-center justify-between text-[12.5px] font-medium text-[var(--p-mute)] sm:text-[13.5px]">
        {STOPS.map((stop) => (
          <span key={stop.x} className="whitespace-nowrap">{stop.label}</span>
        ))}
      </p>
    </div>
  );
}
