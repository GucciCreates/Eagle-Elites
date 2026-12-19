import Icon from '@/components/ui/icons';

/** The cream card that follows the rider through step 2: their ride, and what happens next. */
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
    <section aria-labelledby="summary-title" className="drop-shadow-[0_24px_50px_rgba(0,0,0,0.45)] lg:sticky lg:top-6">
      <div className="ee-receipt border-t-[5px] border-yellow-400 px-5 pb-9 pt-5 text-[#15110a]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="summary-title" className="text-xl font-bold tracking-tight">Your seat summary</h2>
          {saved && (
            <span className="flex items-center gap-1 rounded-full bg-emerald-600/15 px-2.5 py-1 text-[13px] font-medium text-emerald-900">
              Draft saved <Icon name="check" size={14} strokeWidth={2.2} />
            </span>
          )}
        </div>
        {route ? (
          <>
            <div className="mt-4 rounded-xl bg-[#e6dcc0] px-4 py-3">
              <p className="text-[16px] font-semibold leading-6">{route.name}</p>
              <p className="mt-0.5 text-[14px] leading-5 text-[#4a4231]">{pickup || 'Pickup area not chosen yet'}</p>
              {wantsAc && <p className="mt-1 text-[14px] leading-5 text-[#4a4231]">AC vehicle</p>}
            </div>
            <ol className="mt-4 space-y-2 text-[14.5px] leading-5">
              {['Fill in this form', 'Add your CNIC photos in your dashboard', 'The office checks them and confirms your seat', 'Ride first, pay your monthly fee after'].map((step, index) => (
                <li key={step} className="flex gap-2.5">
                  <span aria-hidden="true" className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-[#15110a] text-[12px] font-bold text-yellow-300">{index + 1}</span>
                  {step}
                </li>
              ))}
            </ol>
            <p className="mt-4 border-t border-dashed border-[#15110a]/35 pt-4 text-[16px] font-bold">Nothing to pay now</p>
            {full && (
              <p className="mt-3 rounded-lg border border-[#8a5a00]/40 bg-[#f3dfa8] px-3 py-2 text-[14px] leading-5">
                This route is full. You’ll join the waitlist, and we’ll confirm your seat before your month starts.
              </p>
            )}
          </>
        ) : (
          <p className="mt-4 rounded-xl bg-[#e6dcc0] px-4 py-5 text-[15px] leading-6">Choose your campus and route to get started. Nothing to pay now.</p>
        )}
      </div>
    </section>
  );
}
