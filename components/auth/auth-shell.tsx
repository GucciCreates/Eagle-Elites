import Link from 'next/link';
import type { ReactNode } from 'react';
import { Emblem } from '@/components/brand/logo';
import Sunrise from '@/components/brand/sunrise';
import Icon from '@/components/ui/icons';
import { BRAND } from '@/lib/brand';
import { formatPkr, RESERVE_FEE } from '@/lib/onboarding/pricing';

/** The route a visitor picked before signing up. */
export type PickedRide = { from: string | null; to: string; fare: string };

/** Beside the form on wide screens. */
const PANELS = {
  login: ['Your ride to campus, every day.', 'Wah Cantt, Rawalpindi and Islamabad.'],
  signup: ['Your seat is a few steps away.', 'Create an account, pick your route and add your CNIC photos.'],
  admin: ['Run the whole day from one screen.', 'For Eagles Elite staff.'],
  driver: ['Every trip, ready to roll.', 'For Eagles Elite drivers.'],
} as const;

const SIGNUP_HIGHLIGHTS = [
  { icon: 'clock', label: 'Takes about 5 minutes' },
  { icon: 'shield', label: 'SECP registered · private CNIC check' },
  { icon: 'ticket', label: `${formatPkr(RESERVE_FEE)} holds your seat after approval` },
] as const;

type AuthShellProps = {
  panel: keyof typeof PANELS;
  title: string;
  subtitle?: ReactNode;
  /** Optional bar above the title, such as Step 1 of the onboarding stepper. */
  header?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  ride?: PickedRide | null;
  /** The boxes of the form, true once filled in. The sun rises with them; without any it is up. */
  filled?: boolean[];
};

/** Every log-in page: the morning on top and the form on a sheet over it, or side by side on wide screens. */
export default function AuthShell({ panel, title, subtitle, header, children, footer, ride, filled = [true] }: AuthShellProps) {
  const [heading, text] = PANELS[panel];
  return (
    <div className="ee-paper min-h-dvh">
      <div className="mx-auto grid min-h-dvh w-full max-w-[88rem] grid-cols-1 grid-rows-[auto_1fr] lg:grid-cols-[1.08fr_1fr] lg:grid-rows-1 lg:gap-6 lg:p-6">
        <div className={`sr-sky sr-side relative isolate overflow-hidden ${filled.length > 2 ? 'h-[152px]' : 'h-[210px]'} lg:sticky lg:top-6 lg:h-[calc(100dvh-3rem)] lg:min-h-[36rem] lg:rounded-3xl lg:p-10`}>
          <Sunrise progress={filled.filter(Boolean).length / filled.length} />
          <Link href="/" aria-label="Eagles Elite home" className="relative flex w-fit items-center gap-2.5 rounded-full max-lg:absolute max-lg:left-4 max-lg:top-3.5 lg:gap-3">
            <Emblem width={52} />
            <span className="text-[16px] font-bold tracking-tight text-white lg:text-xl">{BRAND.name}</span>
          </Link>
          <div className="relative max-lg:hidden">
            <h2 className="mt-9 max-w-lg text-balance text-[2.75rem] font-bold leading-[1.04] tracking-[-0.04em] text-white xl:text-[3.25rem]">{heading}</h2>
            <p className="mt-3 max-w-md text-balance text-lg leading-7 text-zinc-300">{text}</p>
            {panel === 'signup' && (
              <ul className="mt-7 max-w-md space-y-2.5">
                {SIGNUP_HIGHLIGHTS.map((item) => (
                  <li key={item.label} className="flex items-center gap-2.5 text-[14.5px] font-medium text-zinc-200">
                    <span aria-hidden="true" className="grid h-7 w-7 shrink-0 place-items-center rounded-full border border-[#101418]/10 bg-[#ffffff]/80 text-[#8a6200] shadow-[0_1px_2px_rgba(16,20,24,0.06)]">
                      <Icon name={item.icon} size={14} />
                    </span>
                    <span>{item.label}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
        <div className="relative -mt-[22px] flex flex-col rounded-t-[28px] bg-[var(--p-card)] px-5 pb-6 pt-6 shadow-[0_-12px_32px_-24px_rgba(16,20,24,0.3)] sm:px-8 lg:mt-0 lg:rounded-none lg:bg-transparent lg:py-2 lg:shadow-none">
          <main className="mx-auto flex w-full max-w-[26.5rem] flex-1 flex-col lg:justify-center lg:py-8">
            {header && <div className="mb-5">{header}</div>}
            <div className="mb-6">
              <h1 className="text-balance text-[1.95rem] font-bold leading-[1.08] tracking-[-0.04em] sm:text-[2.25rem]">{title}</h1>
              {subtitle && <p className="mt-1.5 text-base leading-6 text-zinc-400">{subtitle}</p>}
              {ride && (
                <p className="mt-3 flex w-fit max-w-full flex-wrap items-center gap-x-1.5 gap-y-1 rounded-2xl border border-yellow-400/50 bg-[var(--p-sun-soft)] px-4 py-2.5 text-[14.5px] leading-5 text-white">
                  <span className="text-yellow-200">Selected:</span>
                  <span>
                    {ride.from && <>{ride.from} <Icon name="arrow-right" size={14} className="mx-0.5 inline text-yellow-300" /><span className="sr-only">to</span> </>}
                    {ride.to} <span aria-hidden="true">·</span> <span className="whitespace-nowrap text-yellow-200">{ride.fare}</span>
                  </span>
                  <Link href="/#fares" className="ml-1 font-semibold text-sky-200 underline decoration-sky-200/50 underline-offset-4 hover:text-white">
                    Change
                  </Link>
                </p>
              )}
            </div>
            {children}
            {footer && <div className="mt-6 text-center text-[15px] text-zinc-400">{footer}</div>}
          </main>
          <p className="mt-6 text-balance text-center text-[13px] text-zinc-500">© {BRAND.legalName}</p>
        </div>
      </div>
    </div>
  );
}
