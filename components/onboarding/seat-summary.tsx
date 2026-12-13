import Icon from '@/components/ui/icons';
import { AC_SURCHARGE, RESERVATION_FEE, amountDue, formatPkr, monthlyFee } from '@/lib/onboarding/pricing';
import { formatTime12 } from '@/lib/time-options';

function Line({ label, amount }: { label: string; amount: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className="text-[15px]">{label}</dt>
      <dd className="ee-mono whitespace-nowrap text-[15px] font-medium">{amount}</dd>
    </div>
  );
}

/** The cream card that follows the rider through step 2: their ride, and what the first payment is made of. */
export default function SeatSummary({
  route,
  wantsAc,
  pickup,
  morning,
  evening,
  full,
  saved,
}: {
  route: { name: string; price: number } | null;
  wantsAc: boolean;
  pickup: string;
  morning: string;
  evening: string;
  full: boolean;
  saved: boolean;
}) {
  const times = [morning && `${formatTime12(morning)} pickup`, evening && `${formatTime12(evening)} return`].filter(Boolean).join(' · ');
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
              {times && <p className="ee-mono mt-1 text-[13.5px] leading-5 text-[#4a4231]">{times}</p>}
              <p className="mt-1 text-[14px] leading-5 text-[#4a4231]">{wantsAc ? 'AC vehicle' : 'Standard vehicle'}</p>
            </div>
            <dl aria-live="polite" className="mt-4 space-y-2.5">
              <Line label="Monthly fare" amount={formatPkr(route.price)} />
              {wantsAc && <Line label="AC upgrade" amount={formatPkr(AC_SURCHARGE)} />}
              <Line label="Reservation fee (one-time)" amount={formatPkr(RESERVATION_FEE)} />
              <div className="!mt-4 flex items-baseline justify-between gap-4 border-t border-dashed border-[#15110a]/35 pt-4">
                <dt className="text-[16px] font-bold">Total first payment</dt>
                <dd className="ee-mono whitespace-nowrap text-[21px] font-bold">{formatPkr(amountDue(route.price, wantsAc))}</dd>
              </div>
            </dl>
            <p className="mt-2 text-[14px] leading-5 text-[#4a4231]">Then {formatPkr(monthlyFee(route.price, wantsAc))} a month.</p>
            {full && (
              <p className="mt-3 rounded-lg border border-[#8a5a00]/40 bg-[#f3dfa8] px-3 py-2 text-[14px] leading-5">
                This route is full. You’ll join the waitlist, and we’ll confirm your seat before your month starts.
              </p>
            )}
          </>
        ) : (
          <p className="mt-4 rounded-xl bg-[#e6dcc0] px-4 py-5 text-[15px] leading-6">Choose your campus and route to see your exact first payment.</p>
        )}
      </div>
    </section>
  );
}
