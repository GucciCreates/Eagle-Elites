import Link from 'next/link';
import type { ReactNode } from 'react';
import Hills from '@/components/brand/hills';
import { Emblem } from '@/components/brand/logo';
import Icon, { type IconName } from '@/components/ui/icons';
import { BRAND } from '@/lib/brand';

type PanelVariant = 'login' | 'signup' | 'admin' | 'driver';

/** The route a visitor picked before signing up. */
export type PickedRide = { from: string | null; to: string; fare: string };

const PANELS: Record<PanelVariant, { heading: string; text: string; facts: [IconName, string][] }> = {
  login: {
    heading: 'Your commute, smarter.',
    text: 'Everything for your daily ride in one place.',
    facts: [
      ['route', 'Daily vans to your campus'],
      ['bus', 'AC coasters, Hiaces & vans'],
      ['calendar', 'One simple monthly plan'],
      ['pin', 'Live van tracking'],
    ],
  },
  signup: {
    heading: 'Your seat is a few steps away.',
    text: 'Create an account, pick your route and you’re set.',
    facts: [
      ['shield', 'SECP registered'],
      ['clock', 'Choice of pickup times'],
      ['receipt', 'No hidden charges'],
      ['gift', 'Free annual trip'],
    ],
  },
  admin: {
    heading: 'Run the whole day from one screen.',
    text: 'Riders, vans, drivers and payments for Eagles Elite staff.',
    facts: [
      ['clipboard', 'Review applications'],
      ['van', 'Plan vans and drivers'],
      ['wallet', 'Check payments'],
      ['shield', 'Authorised staff only'],
    ],
  },
  driver: {
    heading: 'Every trip, ready to roll.',
    text: 'Your van, your route and your passenger list in one place.',
    facts: [
      ['van', 'Only trips given to you'],
      ['check', 'One tap to mark boarding'],
      ['pin', 'Riders see you coming'],
      ['phone', 'Works with weak signal'],
    ],
  },
};

const ROUTE = 'M49 136C85 85 120 65 154 65 205 65 270 98 323 98 365 98 395 65 420 28';

/** Their stop to their campus, with a coaster on the way. Decoration only. */
function RouteGraphic({ from, to }: { from: string; to: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 -26 470 198" fill="none" className="mx-auto w-full max-w-[30rem]">
      <defs>
        <radialGradient id="ee-auth-glow">
          <stop offset="0" stopColor="#f4b400" stopOpacity="0.5" />
          <stop offset="1" stopColor="#f4b400" stopOpacity="0" />
        </radialGradient>
      </defs>
      <path d="M49 136C90 60 120 35 165 35 215 35 235 75 262 95 290 115 300 124 323 124 370 124 400 75 420 28" stroke="#a4583c" strokeOpacity="0.5" strokeWidth="1.8" strokeDasharray="5 6" />
      <path d={ROUTE} stroke="#1f6f99" strokeOpacity="0.12" strokeWidth="11" strokeLinecap="round" />
      <path d={ROUTE} stroke="#1f6f99" strokeWidth="3" strokeLinecap="round" />
      <circle cx="154" cy="65" r="14" fill="url(#ee-auth-glow)" />
      <circle cx="323" cy="98" r="14" fill="url(#ee-auth-glow)" />
      <g fill="#f4b400" stroke="#101418" strokeWidth="1.6">
        <circle cx="49" cy="136" r="6.5" />
        <circle cx="154" cy="65" r="4.5" />
        <circle cx="323" cy="98" r="4.5" />
      </g>
      <circle cx="420" cy="28" r="26" fill="url(#ee-auth-glow)" />
      <circle cx="420" cy="28" r="10" fill="#ffffff" stroke="#1e9b47" strokeWidth="2.4" />
      <circle cx="420" cy="28" r="5" fill="#1e9b47" />
      <circle r="4" fill="#101418" className="ee-motion-only">
        <animateMotion dur="7s" repeatCount="indefinite" path={ROUTE} />
      </circle>
      <g transform="translate(241 66)">
        <rect x="-24" y="-17" width="48" height="34" rx="9" fill="#ffffff" stroke="#cfcbc0" />
        <g transform="translate(-10 -10) scale(.84)" stroke="#101418" strokeWidth="1.9" strokeLinejoin="round" strokeLinecap="round">
          <path d="M5 5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v12H5V5Zm0 7h14M8 17v3m8-3v3M8 14.5h.01M16 14.5h.01" />
        </g>
      </g>
      <g className="text-[14px] font-semibold" fill="#101418">
        <text x="20" y="163">{from}</text>
        <text x="462" y="-10" textAnchor="end">{to}</text>
      </g>
    </svg>
  );
}

/** "Selected: Rawalpindi → H-11 / NUST · PKR 8,000 a month" */
function PickedPill({ ride, className = '' }: { ride: PickedRide; className?: string }) {
  return (
    <p className={`w-fit max-w-full rounded-full border border-yellow-400 bg-[var(--p-sun-soft)] px-4 py-2 text-center text-[14.5px] leading-5 text-white ${className}`}>
      <span className="text-yellow-200">Selected:</span>{' '}
      {ride.from && <>{ride.from} <Icon name="arrow-right" size={14} className="mx-0.5 inline text-yellow-300" /><span className="sr-only">to</span> </>}
      {ride.to} <span aria-hidden="true">·</span> <span className="whitespace-nowrap text-yellow-200">{ride.fare}</span>
    </p>
  );
}

function SidePanel({ variant, ride }: { variant: PanelVariant; ride?: PickedRide | null }) {
  const panel = PANELS[variant];
  return (
    <aside className="ee-enter relative isolate hidden overflow-hidden rounded-3xl border border-[var(--p-line)] bg-[linear-gradient(var(--p-sky),#ffffff_72%)] p-9 pb-32 lg:sticky lg:top-6 lg:flex lg:min-h-[calc(100dvh-3rem)] lg:flex-col lg:self-start xl:px-12 xl:pb-32 xl:pt-10">
      <Hills bus={58} className="-z-10" />
      <Link href="/" aria-label="Eagles Elite home" className="flex w-fit items-center gap-3 rounded-lg">
        <Emblem width={54} />
        <span className="text-xl font-extrabold tracking-tight text-white">{BRAND.name}</span>
      </Link>
      <h2 className="mt-8 max-w-md text-balance text-4xl font-extrabold leading-[1.05] tracking-[-0.03em] text-white xl:text-[2.75rem]">{panel.heading}</h2>
      <p className="mt-3 max-w-md text-[17px] leading-7 text-zinc-400">{panel.text}</p>
      <div className="my-auto py-5">
        <RouteGraphic from={ride?.from ?? 'Your stop'} to={ride?.to ?? 'Campus'} />
        {ride && <PickedPill ride={ride} className="mx-auto mt-5" />}
      </div>
      <ul className="grid gap-3 xl:grid-cols-2">
        {panel.facts.map(([icon, fact]) => (
          <li key={fact} className="flex items-center gap-3 rounded-xl border border-[var(--p-line)] bg-[var(--p-card)] px-3.5 py-2.5 text-[14.5px] font-medium text-zinc-200">
            <Icon name={icon} size={19} className="shrink-0 text-sky-200" />
            {fact}
          </li>
        ))}
      </ul>
    </aside>
  );
}

type AuthShellProps = {
  panel: PanelVariant;
  eyebrow?: string;
  title: string;
  subtitle?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  /** Rendered above the title, e.g. the joining steps. */
  top?: ReactNode;
  ride?: PickedRide | null;
};

/** Every sign-in page: the story on the left (wide screens), the form on the right. */
export default function AuthShell({ eyebrow, title, subtitle, children, footer, panel, top, ride }: AuthShellProps) {
  return (
    <div className="ee-paper relative isolate min-h-dvh">
      <div aria-hidden="true" className="ee-sky absolute inset-x-0 top-0 -z-10 h-64 lg:hidden" />
      <div className="mx-auto grid min-h-dvh w-full max-w-[88rem] lg:grid-cols-[1.08fr_1fr] lg:gap-6 lg:p-6">
        <SidePanel variant={panel} ride={ride} />
        <div className="relative flex flex-col px-5 py-5 max-lg:pb-32 sm:px-8 lg:py-2">
          <Link href="/" aria-label="Eagles Elite home" className="flex w-fit items-center gap-2.5 rounded-lg lg:hidden">
            <Emblem width={40} />
            <span className="text-[17px] font-extrabold tracking-[-0.02em] text-white">{BRAND.name}</span>
          </Link>
          <main className="ee-enter mx-auto flex w-full max-w-[26.5rem] flex-1 flex-col justify-center py-8">
            {top && <div className="mb-8">{top}</div>}
            <div className="mb-6 text-center">
              {eyebrow && <p className="mb-1.5 text-sm font-semibold text-yellow-200">{eyebrow}</p>}
              <h1 className="text-balance text-[1.85rem] font-extrabold leading-tight tracking-[-0.03em] sm:text-[2.1rem]">{title}</h1>
              {subtitle && <p className="mt-2 text-[15.5px] leading-6 text-zinc-400">{subtitle}</p>}
              {ride && <PickedPill ride={ride} className="mx-auto mt-4 lg:hidden" />}
            </div>
            {children}
            {footer && <div className="mt-6 text-center text-[15px] text-zinc-400">{footer}</div>}
          </main>
          <p className="text-center text-[13px] text-zinc-500">© {BRAND.legalName}</p>
          <Hills className="lg:hidden" />
        </div>
      </div>
    </div>
  );
}
