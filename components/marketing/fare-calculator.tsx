'use client';

import Link from 'next/link';
import { useState } from 'react';
import Icon from '@/components/ui/icons';
import { whatsappLink } from '@/lib/brand';
import { AC_SURCHARGE, RESERVATION_FEE, amountDue, formatPkr, monthlyFee } from '@/lib/onboarding/pricing';
import { routeEnds } from '@/lib/public/coverage';
import { formatTime12 } from '@/lib/time-options';
import type { LiveRoute } from '@/lib/public/landing-data';
import { seatBadge } from '@/lib/public/seats';
import { savePickedRoute } from '@/lib/onboarding/picked-route';

/**
 * Monthly fares. One shared fare gets one card with a campus picker; different
 * fares get a list. Either way the receipt shows the AC choice, reservation
 * fee and the exact first payment.
 * Pricing rules live in lib/onboarding/pricing.
 */
export default function FaresBoard({ routes }: { routes: LiveRoute[] }) {
  // Same fare everywhere: one card, not the same price on every row.
  const shared = routes.length > 1 && routes.every((route) => route.price === routes[0].price) ? routes[0].price : null;
  if (shared != null) return <FlatFareCard routes={routes} fare={shared} />;
  return <RouteList routes={routes} />;
}

/** Routes with different fares: one row each; opening a route shows its receipt. */
function RouteList({ routes }: { routes: LiveRoute[] }) {
  const [openId, setOpenId] = useState<string | null>(routes[0]?.id ?? null);
  const [wantsAc, setWantsAc] = useState(false);

  return (
    <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#0b1018]">
      <ul className="divide-y divide-white/[0.08]">
        {routes.map((route) => {
          const open = route.id === openId;
          const badge = seatBadge(route.seatsLeft);
          const { from, to } = routeEnds(route.name);
          // "Air University (E-9 Campus)": the campus detail goes on its own line.
          const last = to ?? from;
          const detail = last.match(/\s*\(([^)]+)\)\s*$/);
          const place = detail ? last.slice(0, detail.index).trim() : last;
          const panelId = `fare-${route.id}`;
          return (
            <li key={route.id}>
              <button
                type="button"
                aria-expanded={open}
                aria-controls={panelId}
                onClick={() => setOpenId(open ? null : route.id)}
                className={`flex w-full items-center gap-3 px-4 py-4 text-left transition sm:gap-6 sm:px-6 sm:py-5 ${open ? 'bg-white/[0.03]' : 'hover:bg-white/[0.025]'}`}
              >
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold text-white sm:text-lg">
                    {to && (
                      <>
                        {from}
                        <Icon name="arrow-right" size={15} className="mx-1.5 inline text-yellow-300" />
                      </>
                    )}
                    {place}
                  </span>
                  {detail && <span className="block text-[13px] text-zinc-400">{detail[1]}</span>}
                  {badge && <span className={`mt-1.5 inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold ${badge.tone}`}>{badge.text}</span>}
                </span>
                <span className="shrink-0 text-right">
                  <span className="ee-mono block text-lg text-yellow-200 sm:text-xl">{formatPkr(route.price)}</span>
                  <span className="block text-[13px] text-zinc-400">per month</span>
                </span>
                <Icon name="plus" size={20} className={`shrink-0 text-zinc-400 transition-transform duration-300 ${open ? 'rotate-45 text-yellow-300' : ''}`} />
              </button>

              {open && (
                <div id={panelId} className="ee-enter px-3 pb-4 sm:px-6 sm:pb-6">
                  <Receipt route={route} wantsAc={wantsAc} onToggleAc={() => setWantsAc((v) => !v)} />
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Up to five times, then "+N more", so a long list doesn't swamp the card. */
function TimeRow({ label, values }: { label: string; values: string[] }) {
  const shown = values.slice(0, 5);
  return (
    <div>
      <p className="text-[13px] font-semibold text-[#5b5240]">{label}</p>
      <p className="ee-mono mt-1 text-[15px] leading-6 tabular-nums">
        {shown.map(formatTime12).join(' · ')}
        {values.length > shown.length && <span className="text-[#5b5240]"> · +{values.length - shown.length} more</span>}
      </p>
    </div>
  );
}

/** Pickup times, AC choice, the fees and the exact first payment for one route, with Reserve. */
function Receipt({ route, wantsAc, onToggleAc }: { route: LiveRoute; wantsAc: boolean; onToggleAc: () => void }) {
  const full = route.seatsLeft === 0;
  const times = route.times;
  return (
    <div className="rounded-2xl bg-[#f4efe2] p-4 text-[#15110a] sm:p-6">
      {times && (
        <div className="mb-4">
          <div className="grid gap-3 rounded-xl bg-white/60 px-4 py-3 ring-1 ring-[#15110a]/10 sm:grid-cols-2">
            {times.pickup.length > 0 && <TimeRow label="Morning pickups" values={times.pickup} />}
            {times.back.length > 0 && <TimeRow label="Returns" values={times.back} />}
          </div>
          <p className="mt-2 px-1 text-[13px] text-[#5b5240]">You pick your times for each day in the app.</p>
        </div>
      )}
      <button
        type="button"
        role="switch"
        aria-checked={wantsAc}
        onClick={onToggleAc}
        className="flex min-h-12 w-full items-center justify-between gap-4 rounded-xl border border-[#15110a]/15 bg-white/60 px-4 py-2.5 text-left transition hover:border-[#15110a]/35"
      >
        <span className="flex items-center gap-2.5">
          <Icon name="snow" size={18} />
          <span>
            <span className="block text-[15px] font-semibold">Air-conditioned vehicle</span>
            <span className="block text-[13px] text-[#5b5240]">+{formatPkr(AC_SURCHARGE)} per month</span>
          </span>
        </span>
        <span aria-hidden="true" className={`relative h-7 w-12 shrink-0 rounded-full transition ${wantsAc ? 'bg-[#15110a]' : 'bg-[#15110a]/20'}`}>
          <span className={`absolute top-1 h-5 w-5 rounded-full shadow transition-all ${wantsAc ? 'left-6 bg-yellow-300' : 'left-1 bg-white'}`} />
        </span>
      </button>

      <dl className="mt-5 space-y-2 text-[15px]" aria-live="polite">
        <div className="flex justify-between gap-4">
          <dt>Monthly fee{wantsAc ? ' (AC)' : ''}</dt>
          <dd className="ee-mono tabular-nums">{formatPkr(monthlyFee(route.price, wantsAc))}</dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt>Reservation fee, once</dt>
          <dd className="ee-mono tabular-nums">{formatPkr(RESERVATION_FEE)}</dd>
        </div>
        <div className="flex items-end justify-between gap-4 border-t-2 border-dashed border-[#15110a]/25 pt-3">
          <dt className="font-bold">First payment</dt>
          <dd className="ee-mono text-2xl tabular-nums sm:text-3xl">{formatPkr(amountDue(route.price, wantsAc))}</dd>
        </div>
      </dl>

      {/* data-page-cta: the phone's bottom Reserve bar steps aside while this is on screen. */}
      <div className="mt-5 grid gap-2 sm:grid-cols-2" data-page-cta>
        {full ? (
          <a
            href={whatsappLink(`Hi Eagle Elites, the ${route.name} route shows as full. Please add me to the waitlist.`)}
            target="_blank"
            rel="noopener noreferrer"
            className="ee-btn ee-btn-ink"
          >
            Join the waitlist
          </a>
        ) : (
          <Link prefetch={false} href="/auth/signup" onClick={() => savePickedRoute(route.id, wantsAc)} className="ee-btn ee-btn-ink">
            Reserve my seat <Icon name="arrow-right" size={16} />
          </Link>
        )}
        <a
          href={whatsappLink(
            `Hi Eagle Elites, I'm interested in the ${route.name} route${wantsAc ? ' (AC)' : ''}. ${times ? 'Where is my nearest stop?' : 'Could you confirm pickup points and timings?'}`,
          )}
          target="_blank"
          rel="noopener noreferrer"
          className="ee-btn ee-btn-ink-outline"
        >
          <Icon name="whatsapp" size={18} /> {times ? 'Ask about my stop' : 'Ask about pickup times'}
        </a>
      </div>
    </div>
  );
}

/** Every route costs the same: one fare, a campus picker and one receipt. */
function FlatFareCard({ routes, fare }: { routes: LiveRoute[]; fare: number }) {
  const [pickedId, setPickedId] = useState(routes[0].id);
  const [wantsAc, setWantsAc] = useState(false);
  const picked = routes.find((route) => route.id === pickedId) ?? routes[0];
  return (
    <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#0b1018]">
      <div className="px-4 pb-5 pt-5 sm:px-6 sm:pt-6">
        <p className="text-sm font-semibold text-zinc-300">One fare to every campus</p>
        <p className="mt-1">
          <span className="ee-mono text-3xl text-yellow-200 sm:text-4xl">{formatPkr(fare)}</span>
          <span className="ml-2 text-[15px] text-zinc-400">per month</span>
        </p>
        <p id="fare-campus-label" className="mt-6 text-[13px] font-semibold text-zinc-300">Your campus</p>
        <div role="group" aria-labelledby="fare-campus-label" className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-3">
          {routes.map((route) => {
            const on = route.id === picked.id;
            const badge = seatBadge(route.seatsLeft);
            // "Air University (E-9 Campus)": the campus detail goes on its own line.
            const detail = route.name.match(/\s*\(([^)]+)\)\s*$/);
            const place = detail ? route.name.slice(0, detail.index).trim() : route.name;
            return (
              <button
                key={route.id}
                type="button"
                aria-pressed={on}
                onClick={() => setPickedId(route.id)}
                className={`min-h-14 rounded-xl border px-3 py-2 text-left transition ${on ? 'border-yellow-300/70 bg-yellow-300/[0.1] text-white' : 'border-white/10 text-zinc-300 hover:border-white/25 hover:text-white'}`}
              >
                <span className="block text-[14px] font-semibold leading-5">{place}</span>
                {(detail || badge) && (
                  <span className="mt-0.5 block text-xs text-zinc-400">
                    {detail?.[1]}
                    {detail && badge && ' · '}
                    {badge?.text}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
      <div className="px-3 pb-4 sm:px-6 sm:pb-6">
        <Receipt route={picked} wantsAc={wantsAc} onToggleAc={() => setWantsAc((v) => !v)} />
      </div>
    </div>
  );
}
