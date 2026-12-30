import Link from 'next/link';
import Icon from '@/components/ui/icons';

/** The same four stops the landing page promises. */
const STEPS = ['Account', 'Route & details', 'CNIC photos', 'Verified'];

/**
 * 4-step joining progress; `current` is 1-based. Green ticks behind you, gold
 * where you are. Completed steps with a `stepLinks` URL can be tapped to go back.
 */
export default function Stepper({ current, stepLinks }: { current: number; stepLinks?: Partial<Record<number, string>> }) {
  return (
    <nav aria-label="Onboarding progress" className="w-full">
      <ol className="flex items-center">
        {STEPS.map((name, index) => {
          const step = index + 1;
          const done = step < current;
          const active = step === current;
          const href = done ? stepLinks?.[step] : undefined;
          const pillClass = `relative flex h-[36px] items-center justify-center gap-2 whitespace-nowrap rounded-full border text-[13.5px] tabular-nums font-semibold ${
            active
              ? 'border-yellow-400/60 min-w-0 bg-[var(--p-sun-soft)] px-[14px] text-yellow-200 max-[359px]:px-2.5 max-[359px]:text-[12.5px]'
              : `w-[36px] shrink-0 lg:w-auto lg:px-3.5 ${
                  done
                    ? `border-transparent bg-[var(--p-good-soft)] text-[var(--p-good-ink)] ${href ? 'transition hover:border-[var(--p-good)]/40 hover:brightness-95' : ''}`
                    : 'border-zinc-700 bg-[var(--p-card)] text-zinc-400'
                }`
          }`;
          const content = (
            <>
              {done && <Icon name="check" size={15} strokeWidth={2.2} />}
              {active && <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-yellow-400 max-[359px]:hidden" />}
              {!done && !active && <span aria-hidden="true" className="lg:hidden">{step}</span>}
              <span className={active ? 'truncate' : 'max-lg:sr-only'}>
                {step}. {name}
                {done && <span className="sr-only"> (done)</span>}
              </span>
            </>
          );
          return (
            <li
              key={name}
              aria-current={active ? 'step' : undefined}
              className={`flex items-center ${active ? 'min-w-0' : ''} ${step > 1 ? (active ? 'flex-auto lg:flex-none' : 'flex-1 lg:flex-none') : ''}`}
            >
              {step > 1 && (
                <span aria-hidden="true" className={`mx-0.5 h-px min-w-1.5 flex-1 sm:mx-1.5 lg:w-5 lg:flex-none ${step <= current ? 'bg-emerald-400/40' : 'bg-zinc-700'}`} />
              )}
              {href ? (
                <Link href={href} title={`Edit ${name.toLowerCase()}`} className={pillClass}>
                  {content}
                </Link>
              ) : (
                <span className={pillClass}>{content}</span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
