import Icon from '@/components/ui/icons';
import { formatPkr, RESERVE_FEE } from '@/lib/onboarding/pricing';

/** The torn-off ticket that follows the rider through step 2: their ride, and what happens next. */
export default function SeatSummary({
  route,
  wantsAc,
  pickup,
  full,
  saved,
}: {
  route: { name: string } | null;
  wantsAc: boolean;
  pickup: string;
  full: boolean;
  saved: boolean;
}) {
  return (
    <section aria-labelledby="summary-title" className="drop-shadow-[0_10px_22px_rgba(16,20,24,0.12)] lg:sticky lg:top-6">
      <div className="ee-receipt !bg-[#fff] px-5 pb-9 text-[#101418]">
        <span aria-hidden="true" className="ee-four -mx-5 mb-5 block h-1.5" />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="summary-title" className="text-xl font-extrabold tracking-[-0.02em]">Your seat summary</h2>
          {saved && (
            <span className="flex items-center gap-1 rounded-full bg-[var(--p-good-soft)] px-2.5 py-1 text-[13px] font-medium text-[var(--p-good-ink)]">
              Draft saved <Icon name="check" size={14} strokeWidth={2.2} />
            </span>
          )}
        </div>
        {route ? (
          <>
            <div className="mt-4 rounded-xl bg-[var(--p-river-soft)] px-4 py-3">
              <p className="text-[16px] font-semibold leading-6">{route.name}</p>
              <p className="mt-0.5 text-[14px] leading-5 text-[var(--p-mute)]">{pickup || 'Pickup area not chosen yet'}</p>
              {wantsAc && <p className="mt-1 text-[14px] leading-5 text-[var(--p-mute)]">AC vehicle</p>}
            </div>
            <ol className="mt-4 space-y-2 text-[14.5px] leading-5">
              {['Fill in this form', 'Add your CNIC photos in your dashboard', `Pay ${formatPkr(RESERVE_FEE)} to reserve your seat. The office tells you how.`, 'The office checks your photos and confirms your seat', 'Pay the full monthly fee on the day you start'].map((step, index) => (
                <li key={step} className="flex gap-2.5">
                  <span aria-hidden="true" className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-[#101418] text-[12px] font-bold text-[#fff]">{index + 1}</span>
                  {step}
                </li>
              ))}
            </ol>
            <p className="mt-4 border-t border-dashed border-[var(--p-line-strong)] pt-4 text-[16px] font-bold">{formatPkr(RESERVE_FEE)} to reserve</p>
            {full && (
              <p className="mt-3 rounded-lg border border-yellow-400/60 bg-[var(--p-sun-soft)] px-3 py-2 text-[14px] leading-5">
                This route is full. You’ll join the waitlist, and we’ll confirm your seat before your month starts.
              </p>
            )}
          </>
        ) : (
          <p className="mt-4 rounded-xl bg-[var(--p-river-soft)] px-4 py-5 text-[15px] leading-6">Choose your campus and route to get started. {formatPkr(RESERVE_FEE)} reserves your seat.</p>
        )}
      </div>
    </section>
  );
}
