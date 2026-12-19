'use client';

import Link from 'next/link';
import { useId, useState, type ReactNode } from 'react';
import Icon from '@/components/ui/icons';
import { whatsappLink } from '@/lib/brand';
import { AC_SURCHARGE, formatPkr, monthlyFee } from '@/lib/onboarding/pricing';
import { campusLabel, routeEnds } from '@/lib/public/coverage';
import { formatTime12 } from '@/lib/time-options';
import type { LiveRoute } from '@/lib/public/landing-data';
import { seatBadge } from '@/lib/public/seats';
import { savePickedRoute } from '@/lib/onboarding/picked-route';

/** "Air University (E-9 Campus)" → the place and its detail, plus where it starts when the name says. */
function routeParts(name: string) {
  const { from, to } = routeEnds(name);
  const last = to ?? from;
  const detail = last.match(/\s*\(([^)]+)\)\s*$/);
  return { from: to ? from : null, place: detail ? last.slice(0, detail.index).trim() : last, detail: detail?.[1] ?? null };
}

/**
 * Monthly fares: pick a route on the left (a swipeable row of pills on
 * phones) and the receipt beside it shows times, the AC choice and what
 * they pay each month. Pricing rules live in lib/onboarding/pricing.
 */
export default function FaresBoard({ routes, heading }: { routes: LiveRoute[]; heading: ReactNode }) {
  const [pickedId, setPickedId] = useState(routes[0]?.id);
  const [wantsAc, setWantsAc] = useState(false);
  const group = useId();
  const picked = routes.find((route) => route.id === pickedId) ?? routes[0];
  if (!picked) return null;

  return (
    <div className="grid gap-6 lg:grid-cols-[1.35fr_1fr] lg:items-start lg:gap-14">
      <div className="min-w-0">
        {heading}
        <fieldset className="mt-6 min-w-0 sm:mt-8">
          <legend className="sr-only">Pick your route</legend>
          <div className="ee-no-bar -mx-5 flex gap-2.5 overflow-x-auto px-5 py-1 sm:mx-0 sm:grid sm:gap-3 sm:overflow-visible sm:p-0">
            {routes.map((route) => {
              const badge = seatBadge(route.seatsLeft);
              const { from, place, detail } = routeParts(route.name);
              return (
                <label
                  key={route.id}
                  className="group relative flex shrink-0 cursor-pointer items-center rounded-full border border-white/14 bg-[#121821] px-4 py-2.5 transition hover:border-white/30 has-[:checked]:border-yellow-400 has-[:checked]:bg-[#1c1d1c] has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-yellow-400 sm:gap-4 sm:rounded-2xl sm:px-5 sm:py-4 sm:has-[:checked]:bg-[#161d28]"
                >
                  <input type="radio" name={group} value={route.id} checked={route.id === picked.id} onChange={() => setPickedId(route.id)} className="sr-only" />
                  <span aria-hidden="true" className="hidden h-5 w-5 shrink-0 rounded-full border-2 border-zinc-500 transition group-has-[:checked]:border-[6px] group-has-[:checked]:border-yellow-400 sm:block" />
                  <span className="min-w-0 sm:flex-1">
                    <span className="block whitespace-nowrap text-[15px] font-semibold text-zinc-200 group-has-[:checked]:text-yellow-200 sm:whitespace-normal sm:text-[16px] sm:font-medium sm:group-has-[:checked]:text-white">
                      {from && <span className="max-sm:sr-only">{from} <Icon name="arrow-right" size={14} className="mx-0.5 inline text-yellow-300" /><span className="sr-only">to</span> </span>}
                      {place}
                      {detail && <span className="font-normal text-zinc-400 max-sm:text-[13px]"> · {detail}</span>}
                    </span>
                    <span className="mt-1 block max-sm:sr-only">
                      <span className="ee-mono text-[20px] font-semibold text-white">{formatPkr(route.price)}</span>
                      <span className="ml-2 text-[14px] text-zinc-400">a month</span>
                    </span>
                  </span>
                  {badge && <span className={`shrink-0 rounded-full border px-3 py-1 text-[13px] font-medium max-sm:sr-only ${badge.tone}`}>{badge.text}</span>}
                </label>
              );
            })}
          </div>
        </fieldset>
      </div>
      <Receipt route={picked} wantsAc={wantsAc} onToggleAc={() => setWantsAc((value) => !value)} />
    </div>
  );
}

/** Up to four times, then "+N more", so a long list doesn't swamp the receipt. */
function TimeRow({ label, values }: { label: string; values: string[] }) {
  const shown = values.slice(0, 4);
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 rounded-lg border border-[#15110a]/18 bg-white/35 px-3.5 py-2.5">
      <p className="text-[14.5px]">{label}</p>
      <p className="ee-mono text-[13.5px] leading-6">
        {shown.map(formatTime12).join(' · ')}
        {values.length > shown.length && <span className="text-[#5b5240]"> · +{values.length - shown.length} more</span>}
      </p>
    </div>
  );
}

/** A line on the receipt, with dots leading to the amount. */
function Line({ label, amount }: { label: string; amount: number }) {
  return (
    <div className="flex items-baseline gap-2">
      <dt>{label}</dt>
      <span aria-hidden="true" className="min-w-4 flex-1 -translate-y-1 border-b-2 border-dotted border-[#15110a]/35" />
      <dd>{formatPkr(amount)}</dd>
    </div>
  );
}

/** Times, AC choice, and the monthly total for one route, with Reserve. */
function Receipt({ route, wantsAc, onToggleAc }: { route: LiveRoute; wantsAc: boolean; onToggleAc: () => void }) {
  const full = route.seatsLeft === 0;
  const times = route.times;
  const { from, place, detail } = routeParts(route.name);
  const badge = seatBadge(route.seatsLeft);
  return (
    <section aria-label="Fare receipt" className="drop-shadow-[0_24px_50px_rgba(0,0,0,0.45)] lg:sticky lg:top-28">
      <div className="ee-receipt px-5 pb-10 pt-6 text-[#15110a] sm:px-6">
        <p className="ee-mono mx-auto w-fit rounded-full bg-[#e6dcc0] px-4 py-1 text-[13px] font-medium uppercase tracking-[0.03em]">Official fare receipt</p>
        <p className="mt-2.5 text-center text-[16px] font-semibold">
          {from && <>{from} <Icon name="arrow-right" size={14} className="mx-0.5 inline" /> </>}
          {place}
          {detail && <span className="font-normal text-[#5b5240]"> · {detail}</span>}
        </p>
        {badge && <p className="mt-1 text-center text-[14px] text-[#5b5240] sm:hidden">{badge.text}</p>}

        <div className="mt-5 space-y-2">
          {times && times.pickup.length > 0 && <TimeRow label="Morning pickups" values={times.pickup} />}
          {times && times.back.length > 0 && <TimeRow label="Return trips" values={times.back} />}
          <button
            type="button"
            role="switch"
            aria-checked={wantsAc}
            onClick={onToggleAc}
            className="flex min-h-12 w-full items-center justify-between gap-4 rounded-lg border border-[#15110a]/18 bg-white/35 px-3.5 py-2 text-left transition hover:border-[#15110a]/45"
          >
            <span className="text-[14.5px] leading-5">AC vehicle upgrade <span className="whitespace-nowrap">(+ {formatPkr(AC_SURCHARGE)} / mo)</span></span>
            <span aria-hidden="true" className={`relative h-7 w-[3.4rem] shrink-0 rounded-full transition ${wantsAc ? 'bg-[#15110a]' : 'bg-[#15110a]/25'}`}>
              <span className={`absolute top-1/2 -translate-y-1/2 text-[10.5px] font-bold ${wantsAc ? 'left-2 text-yellow-300' : 'right-1.5 text-[#15110a]'}`}>{wantsAc ? 'ON' : 'OFF'}</span>
              <span className={`absolute top-1 h-5 w-5 rounded-full shadow transition-all ${wantsAc ? 'left-[1.9rem] bg-yellow-400' : 'left-1 bg-white'}`} />
            </span>
          </button>
        </div>

        <dl className="ee-mono mt-5 space-y-2 border-t border-dashed border-[#15110a]/30 pt-4 text-[14px]" aria-live="polite">
          <Line label="Monthly fare" amount={route.price} />
          {wantsAc && <Line label="AC upgrade" amount={AC_SURCHARGE} />}
          <div className="!mt-4 flex items-baseline justify-between gap-4 border-t border-dashed border-[#15110a]/30 pt-4 text-[17px] font-semibold">
            <dt>You pay each month</dt>
            <dd className="whitespace-nowrap text-[19px]">{formatPkr(monthlyFee(route.price, wantsAc))}</dd>
          </div>
        </dl>
        <p className="mt-2 text-[14px] leading-5 text-[#5b5240]">No reservation fee and nothing to pay at sign-up. You ride first, then pay every month on the date you started.</p>

        {/* data-page-cta: the phone's bottom Reserve bar steps aside while this is on screen. */}
        <div className="mt-5 grid gap-2" data-page-cta>
          {full ? (
            <a
              href={whatsappLink(`Hi Eagles Elite, the ${route.name} route shows as full. Please add me to the waitlist.`)}
              target="_blank"
              rel="noopener noreferrer"
              className="ee-btn ee-btn-ink"
            >
              Join the waitlist
            </a>
          ) : (
            <Link prefetch={false} href="/auth/signup" onClick={() => savePickedRoute(route.id, wantsAc)} className="ee-btn ee-btn-ink">
              Reserve seat on this route <Icon name="arrow-right" size={16} />
            </Link>
          )}
          <a
            href={whatsappLink(
              `Hi Eagles Elite, I'm interested in the ${campusLabel(route.name)} route${wantsAc ? ' (AC)' : ''}. ${times ? 'Where is my nearest stop?' : 'Could you confirm pickup points and timings?'}`,
            )}
            target="_blank"
            rel="noopener noreferrer"
            className="ee-btn min-h-11 text-[14.5px] text-[#15110a] underline-offset-4 hover:underline"
          >
            <Icon name="whatsapp" size={17} /> {times ? 'Ask about my stop' : 'Ask about pickup times'}
          </a>
        </div>
      </div>
    </section>
  );
}
