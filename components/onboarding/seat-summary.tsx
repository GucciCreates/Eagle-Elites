import Icon from '@/components/ui/icons';
import { formatPkr, RESERVE_FEE } from '@/lib/onboarding/pricing';

/** Follows the rider through step 2: their ride, and what happens next. */
export default function SeatSummary({
  route,
  pickup,
  full,
  saved,
}: {
  route: { name: string } | null;
  pickup: string;
  full: boolean;
  saved: boolean;
}) {
  return (
    <section aria-labelledby="summary-title" className="lg:sticky lg:top-6">
      <div className="rounded-[20px] border border-[var(--p-line)] bg-[var(--p-card)] p-5 text-white sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="summary-title" className="text-[18px] font-bold tracking-[-0.025em]">Your seat summary</h2>
          {saved && (
            <span className="flex items-center gap-1 rounded-full bg-[var(--p-good-soft)] px-2.5 py-1 text-[13px] font-medium text-[var(--p-good-ink)]">
              Draft saved <Icon name="check" size={14} strokeWidth={2.2} />
            </span>
          )}
        </div>
        {route ? (
          <>
            <div className="mt-4 rounded-xl bg-[var(--p-bg)] px-4 py-3">
              <p className="text-[16px] font-semibold leading-6">{route.name}</p>
              <p className="mt-0.5 text-[14px] leading-5 text-[var(--p-mute)]">{pickup || 'Pickup area not chosen yet'}</p>
            </div>
            <ol className="mt-5 space-y-3 text-[14.5px] leading-5">
              {['Fill in this form', 'Add your CNIC photos', `Pay ${formatPkr(RESERVE_FEE)} to reserve your seat. The office tells you how.`, 'The office checks your photos and confirms your seat', 'Pay the full monthly fee on the day you start'].map((step, index) => (
                <li key={step} className="flex gap-2.5">
                  <span aria-hidden="true" className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-[var(--p-inset)] text-[12px] font-semibold tabular-nums text-white">{index + 1}</span>
                  {step}
                </li>
              ))}
            </ol>
            <p className="mt-5 border-t border-[var(--p-line)] pt-4 text-[16px] font-semibold tabular-nums">{formatPkr(RESERVE_FEE)} to reserve</p>
            {full && (
              <p className="mt-3 rounded-xl border border-yellow-400/40 bg-[var(--p-sun-soft)] px-3.5 py-2.5 text-[14px] leading-5">
                This route is full. You’ll join the waitlist, and we’ll confirm your seat before your month starts.
              </p>
            )}
          </>
        ) : (
          <p className="mt-4 rounded-xl bg-[var(--p-bg)] px-4 py-4 text-[15px] leading-6">Choose your campus and route to get started. {formatPkr(RESERVE_FEE)} reserves your seat.</p>
        )}
      </div>
    </section>
  );
}
