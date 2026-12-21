import Link from 'next/link';
import type { ReactNode } from 'react';
import Hills from '@/components/brand/hills';
import { Emblem } from '@/components/brand/logo';
import Stepper from '@/components/onboarding/stepper';
import UserMenu from '@/components/onboarding/user-menu';
import { BRAND } from '@/lib/brand';

/** The frame for joining steps 2 to 4: logo, progress, account, then the step itself. */
export default function OnboardingShell({
  current,
  name,
  title,
  subtitle,
  eyebrow,
  children,
}: {
  current: number;
  /** The signed-in rider; the menu appears once it's known. */
  name?: string | null;
  /** Leave out when the step draws its own heading. */
  title?: string;
  subtitle?: ReactNode;
  eyebrow?: string;
  children: ReactNode;
}) {
  return (
    <div className="ee-paper relative flex min-h-dvh flex-col pb-24 sm:pb-[11.5vw]">
      <header className="border-b border-[var(--p-line)] bg-[var(--p-card)]">
        <span aria-hidden="true" className="ee-four block h-1" />
        <div className="mx-auto grid max-w-[84rem] grid-cols-[1fr_auto] items-center gap-x-4 gap-y-3 px-4 py-3 sm:px-8 lg:grid-cols-[1fr_auto_1fr]">
          <Link href="/" aria-label="Eagles Elite home" className="flex w-fit items-center gap-2.5 rounded-lg">
            <Emblem width={42} />
            <span className="text-[17px] font-extrabold tracking-[-0.02em] text-white">{BRAND.name}</span>
          </Link>
          <div className="flex min-h-11 justify-end lg:order-last">{name && <UserMenu name={name} />}</div>
          <div className="max-lg:col-span-2 max-lg:pb-1">
            <Stepper current={current} />
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-[68rem] flex-1 px-4 py-7 sm:px-8 sm:py-10">
        {title && (
          <div className="mb-6 sm:mb-8">
            {eyebrow && <p className="mb-1.5 text-[14.5px] font-semibold text-yellow-200">{eyebrow}</p>}
            <h1 className="text-balance text-[1.85rem] font-extrabold leading-tight tracking-[-0.03em] sm:text-[2.1rem]">{title}</h1>
            {subtitle && <p className="mt-2 max-w-2xl text-[15.5px] leading-6 text-zinc-400">{subtitle}</p>}
          </div>
        )}
        {children}
      </main>
      <p className="px-4 pb-6 text-center text-[13px] text-zinc-500">© {BRAND.legalName}</p>
      <Hills wide />
    </div>
  );
}
