import Link from 'next/link';
import type { ReactNode } from 'react';
import { Emblem } from '@/components/brand/logo';
import Sunrise from '@/components/brand/sunrise';
import Stepper from '@/components/onboarding/stepper';
import UserMenu from '@/components/onboarding/user-menu';
import { BRAND } from '@/lib/brand';

/**
 * The frame for joining steps 2 to 4: the log-in pages' morning along the top, the step on a sheet under it.
 * One drive runs through all three: `part` (0 to 1, how much of this step is done) moves the coaster on, and it
 * arrives when the office approves.
 */
export default function OnboardingShell({
  current,
  part = 0,
  name,
  title,
  subtitle,
  eyebrow,
  narrow = false,
  stepLinks,
  children,
}: {
  current: number;
  part?: number;
  /** The signed-in rider; the menu appears once it's known. */
  name?: string | null;
  /** Leave out when the step draws its own heading. */
  title?: string;
  subtitle?: ReactNode;
  eyebrow?: string;
  /** One column of cards. */
  narrow?: boolean;
  /** Completed step numbers that can be clicked to go back and edit. */
  stepLinks?: Partial<Record<number, string>>;
  children: ReactNode;
}) {
  const width = `mx-auto w-full ${narrow ? 'max-w-2xl' : 'max-w-[64rem]'}`;
  return (
    <div className="ee-paper min-h-dvh max-lg:bg-[var(--p-card)]">
      <div className="relative mx-auto flex min-h-dvh w-full max-w-[88rem] flex-col lg:px-6 lg:pt-6">
        <div className="sr-sky relative h-[165px] shrink-0 overflow-hidden lg:h-[210px] lg:rounded-3xl">
          <Sunrise progress={current > 4 ? 1 : (current - 2 + part) * 0.45} />
        </div>
        {/* Outside the picture, so that the open menu isn't cut off by it. */}
        <header className="absolute inset-x-0 top-0 z-20 flex items-start justify-between px-5 pt-4 lg:px-12 lg:pt-11">
          <Link href="/" aria-label="Eagles Elite home" className="flex w-fit items-center gap-3 rounded-full">
            <Emblem width={48} />
            <span className="text-lg font-bold tracking-tight text-white max-sm:hidden">{BRAND.name}</span>
          </Link>
          {name && <div className="[&_button[aria-expanded]]:!bg-[var(--p-card)]"><UserMenu name={name} /></div>}
        </header>
        <div className="relative -mt-[22px] flex flex-1 flex-col rounded-t-[28px] bg-[var(--p-card)] px-5 pb-6 pt-5 shadow-[0_-12px_32px_-24px_rgba(16,20,24,0.3)] sm:px-8 lg:mt-0 lg:rounded-none lg:bg-transparent lg:pt-8 lg:shadow-none">
          <main className={`${width} flex-1`}>
            <Stepper current={current} stepLinks={stepLinks} />
            {title && (
              <div className="mb-5 mt-6 lg:mb-7">
                {eyebrow && <p className="mb-1.5 text-[14.5px] font-semibold text-yellow-200">{eyebrow}</p>}
                <h1 className="text-balance text-[1.95rem] font-bold leading-[1.08] tracking-[-0.04em] sm:text-[2.25rem]">{title}</h1>
                {subtitle && <p className="mt-1.5 max-w-2xl text-base leading-6 text-zinc-400">{subtitle}</p>}
              </div>
            )}
            <div className={title ? '' : 'mt-6'}>{children}</div>
          </main>
          <p className="mt-8 text-balance text-center text-[13px] text-zinc-500">© {BRAND.legalName}</p>
        </div>
      </div>
    </div>
  );
}
