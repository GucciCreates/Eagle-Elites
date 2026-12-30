import OnboardingShell from '@/components/onboarding/onboarding-shell';

/** While a joining page loads, or when it couldn't. */
export default function JoiningWait({ current, failed, onRetry }: { current: number; failed: boolean; onRetry: () => void }) {
  return (
    <OnboardingShell current={current} narrow>
      <div aria-busy={!failed} className="py-4 sm:rounded-2xl sm:border sm:border-[var(--p-line)] sm:bg-[var(--p-card)] sm:px-6 sm:py-8">
        <h1 className="text-[1.95rem] font-bold leading-[1.08] tracking-[-0.04em]">{failed ? 'Could not open this page' : 'One moment…'}</h1>
        {failed ? (
          <>
            <p className="mt-2 text-[15px] text-zinc-400">Check your connection and try again.</p>
            <button type="button" onClick={onRetry} className="ee-btn ee-btn-secondary mt-5">Try again</button>
          </>
        ) : (
          <div className="ee-sk-fill mt-6 h-56 rounded-2xl" />
        )}
      </div>
    </OnboardingShell>
  );
}
