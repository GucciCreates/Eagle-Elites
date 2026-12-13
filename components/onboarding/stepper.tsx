import Icon from '@/components/ui/icons';

/** The same four stops the landing page promises. */
const STEPS = ['Account', 'Route & details', 'Payment', 'Verified'];

/**
 * 4-step joining progress; `current` is 1-based. Green ticks behind you, gold
 * where you are. The step you're on is always named; the others are named when
 * there's room (`captions` puts their names underneath, for narrow columns).
 */
export default function Stepper({ current, captions = false }: { current: number; captions?: boolean }) {
  return (
    <nav aria-label="Onboarding progress" className="w-full">
      <ol className={`flex items-center ${captions ? 'sm:pb-6' : 'lg:justify-center'}`}>
        {STEPS.map((name, index) => {
          const step = index + 1;
          const done = step < current;
          const active = step === current;
          const label = active && step === 4 ? 'Verification' : name;
          return (
            <li
              key={name}
              aria-current={active ? 'step' : undefined}
              className={`flex items-center ${step > 1 ? `flex-1 ${captions ? '' : 'lg:flex-none'}` : ''}`}
            >
              {step > 1 && (
                <span aria-hidden="true" className={`mx-1.5 h-px min-w-2 flex-1 ${captions ? 'sm:mx-2.5' : 'lg:w-5 lg:flex-none'} ${step <= current ? 'bg-emerald-400/40' : 'bg-zinc-700'}`} />
              )}
              <span
                className={`relative flex h-9 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-full border text-[13.5px] font-semibold ${
                  active
                    ? 'border-yellow-400 bg-yellow-400/15 px-3.5 text-yellow-200 shadow-[0_0_22px_rgba(232,187,64,0.28)]'
                    : `w-9 ${captions ? '' : 'lg:w-auto lg:px-3.5'} ${done ? 'border-emerald-400/45 bg-emerald-500/15 text-emerald-300' : 'border-zinc-700 bg-[#10151d] text-zinc-400'}`
                }`}
              >
                {done && <Icon name="check" size={15} strokeWidth={2.2} />}
                {active && <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-yellow-400 shadow-[0_0_0_3px_rgba(232,187,64,0.25)]" />}
                {!done && !active && <span aria-hidden="true" className={captions ? '' : 'lg:hidden'}>{step}</span>}
                <span
                  className={
                    active
                      ? ''
                      : captions
                        ? `absolute top-full mt-1.5 text-[12.5px] font-normal text-zinc-400 max-sm:sr-only ${step === STEPS.length ? 'right-0' : 'left-1/2 -translate-x-1/2'}`
                        : 'max-lg:sr-only'
                  }
                >
                  {step}. {label}
                  {done && <span className="sr-only"> (done)</span>}
                </span>
              </span>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
