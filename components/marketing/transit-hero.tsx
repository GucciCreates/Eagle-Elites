'use client';

import Link from 'next/link';
import { useId, useMemo, useState } from 'react';
import Icon from '@/components/ui/icons';
import { whatsappLink } from '@/lib/brand';
import { useSessionDestination } from '@/lib/auth/use-session-destination';
import { formatPkr } from '@/lib/onboarding/pricing';
import HeroBackdrop from '@/components/marketing/hero-backdrop';
import { fareSummary } from '@/lib/public/fare-summary';
import { answerCoverage, campusLabel, routeEnds } from '@/lib/public/coverage';
import type { LiveRoute, PickupStop } from '@/lib/public/landing-data';
import { formatTime12 } from '@/lib/time-options';
import { seatBadge } from '@/lib/public/seats';
import { savePickedRoute } from '@/lib/onboarding/picked-route';
import WhatsAppDemo from '@/components/marketing/whatsapp-demo';

type Props = {
  routes: LiveRoute[];
  zones: string[];
  stops: PickupStop[];
  cities: readonly string[];
  registration: string;
};

/**
 * Hero: the visitor's first question, "do you come to my area, and what does
 * it cost?", answered in place, next to what riding with us looks like (an
 * example trip on a phone). Phones skip the drawing to keep the answer close.
 */
export default function TransitHero({ routes, zones, stops, cities, registration }: Props) {
  const [query, setQuery] = useState('');
  const [allAreas, setAllAreas] = useState(false);
  const inputId = useId();
  const answerId = useId();
  const session = useSessionDestination();

  const answer = useMemo(() => answerCoverage(query, { zones, stops, routes }), [query, zones, stops, routes]);
  const matchedRouteId = answer.kind === 'covered' ? answer.routes[0]?.route.id : undefined;
  // The phone shows the searched route's campus, or the first route's.
  const activeRoute = routes.find((r) => r.id === matchedRouteId) ?? routes[0] ?? null;
  const campus = activeRoute ? campusLabel(activeRoute.name) : 'campus';

  const reserveHref = session.state === 'signed-in' ? session.href : '/auth/signup';
  const reserveLabel = session.state === 'signed-in' ? session.label : 'Reserve my seat';
  const suggestions = allAreas ? zones : zones.slice(0, 4);
  const chip = 'min-h-9 rounded-full border border-white/12 bg-white/[0.02] px-3 text-[13px] font-medium text-zinc-200 transition hover:border-yellow-300/50 hover:text-white';
  const fareLine = fareSummary(routes.map((route) => route.price));
  const flatFare = routes.length > 1 && routes.every((route) => route.price === routes[0].price);
  // Route names are campuses ("Air University (E-9 Campus)"), so where we
  // pick up from comes from the brand's city list, not the route names.
  const placeList = cities.length > 1 ? `${cities.slice(0, -1).join(', ')} and ${cities.at(-1)}` : cities[0];
  const matches = answer.kind === 'covered' ? answer.routes.slice(0, 3) : [];
  const coveredPlace = answer.kind === 'covered' ? (answer.routes[0]?.stops[0] ?? answer.areas[0] ?? null) : null;

  return (
    <section id="home" className="relative isolate -mt-[4.25rem] scroll-mt-24 overflow-hidden pt-[4.25rem] sm:-mt-[5.25rem] sm:pt-[5.25rem]">
      <HeroBackdrop />
      <div className="mx-auto grid max-w-[76rem] gap-12 px-5 pb-10 pt-7 sm:px-8 sm:pt-14 lg:grid-cols-[1.12fr_0.88fr] lg:items-center lg:gap-12 lg:pb-16">
        <div className="ee-stagger min-w-0">
          <p className="inline-flex items-center gap-2 rounded-full border border-yellow-300/30 bg-yellow-300/[0.08] px-3.5 py-1.5 text-[13px] font-medium text-yellow-200">
            <Icon name="shield" size={15} className="shrink-0" />
            <span>{registration.replace('License No. ', 'License ')}<span className="hidden sm:inline"> · Students &amp; faculty</span></span>
          </p>

          <h1 className="ee-display mt-4 max-w-[14ch] sm:mt-5 text-[2.75rem] text-white sm:text-[3.6rem] xl:text-[4.1rem]">
            Your daily ride to campus, <span className="text-yellow-400">handled.</span>
          </h1>
          <p className="mt-3.5 max-w-xl text-[16px] leading-[1.55] text-zinc-300 sm:mt-5 sm:text-lg sm:leading-8">
            Door-to-campus vans from {placeList}, with live van tracking and your driver named before every trip.
          </p>
          {fareLine && (
            <p className="mt-4 inline-flex items-center gap-2.5 rounded-full border border-white/12 bg-white/[0.04] px-3.5 py-1.5 text-[14.5px] text-zinc-300">
              <span aria-hidden="true" className="h-2 w-2 rounded-full bg-yellow-400" />
              <span><span className="font-semibold text-white">{fareLine}</span>{flatFare && ', any campus'}</span>
            </p>
          )}

          {/* Is my area covered? */}
          <div className="mt-5 sm:mt-7 max-w-[34rem] rounded-[1.25rem] border border-yellow-400/70 bg-[#0b1018]/90 p-4 shadow-[0_0_44px_rgba(232,187,64,0.13),0_24px_60px_rgba(0,0,0,0.4)] sm:p-5">
            <label htmlFor={inputId} className="block text-[16px] font-semibold text-white">
              Is my area covered?
            </label>
            <div className="relative mt-3">
              <input
                id={inputId}
                type="search"
                inputMode="search"
                autoComplete="off"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                aria-describedby={answerId}
                placeholder="Sector or town, e.g. B-17"
                className="min-h-12 w-full rounded-xl border border-white/14 bg-[#06080c] pl-4 pr-12 text-base text-white transition [&::-webkit-search-cancel-button]:hidden placeholder:text-zinc-500 outline-none! focus:border-yellow-300/70 focus:shadow-[0_0_0_4px_rgba(232,187,64,0.14)]"
              />
              {query ? (
                <button type="button" onClick={() => setQuery('')} aria-label="Clear" className="absolute right-1 top-1/2 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-lg text-zinc-400 hover:text-white">
                  <Icon name="close" size={17} />
                </button>
              ) : (
                <Icon name="search" size={19} className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-zinc-400" />
              )}
            </div>

            <div id={answerId} aria-live="polite">
              {matches.length > 0 && (
                <ul className="ee-enter mt-3 space-y-2">
                  {matches.map(({ route, stops: named }) => {
                    const badge = seatBadge(route.seatsLeft);
                    const pickups = route.times?.pickup ?? [];
                    return (
                      <li key={route.id} className="rounded-xl border border-emerald-300/20 bg-emerald-400/[0.06] p-3.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="inline-flex items-center gap-1.5 rounded-full bg-emerald-400/[0.14] px-2.5 py-1 text-[13px] font-medium text-emerald-200">
                            <Icon name="check" size={14} strokeWidth={2.4} className="shrink-0" />
                            <span>Covered{pickups.length > 0 && ` · morning ${pickups.slice(0, 3).map(formatTime12).join(', ')}${pickups.length > 3 ? ` +${pickups.length - 3}` : ''}`}</span>
                          </p>
                          {badge && <span className={`rounded-full border px-2.5 py-0.5 text-[13px] font-medium ${badge.tone}`}>{badge.text}</span>}
                        </div>
                        <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
                          <div className="min-w-0">
                            <p className="text-[16px] font-semibold leading-snug text-white">
                              <span>{named[0] ?? coveredPlace ?? routeEnds(route.name).from}</span>
                              <Icon name="arrow-right" size={15} className="mx-1.5 inline text-yellow-300" />
                              <span>{campusLabel(route.name)}</span>
                            </p>
                            <p className="mt-0.5 text-[13.5px] text-zinc-300"><span className="ee-mono">{formatPkr(route.price)}</span> a month</p>
                          </div>
                          {route.seatsLeft === 0 ? (
                            <a href={whatsappLink(`Hi Eagles Elite, the ${route.name} route shows as full. Please add me to the waitlist.`)} target="_blank" rel="noopener noreferrer" className="ee-btn ee-btn-secondary min-h-11 px-4 text-sm">
                              Join waitlist
                            </a>
                          ) : (
                            <Link prefetch={false} href={reserveHref} onClick={() => savePickedRoute(route.id)} className="ee-btn ee-btn-primary min-h-11 px-4 text-sm">
                              Book this route <Icon name="arrow-right" size={16} />
                            </Link>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
              {matches.length > 0 && routes.length > matches.length && (
                <p className="mt-3 text-[13.5px] text-zinc-300">
                  Going to another campus? <a href="#fares" className="font-semibold text-yellow-200 underline-offset-4 hover:underline">See every route</a>
                </p>
              )}

              {/* The area is served but not yet tied to a route: still give the
                  price and a way to book, and confirm the exact stop on WhatsApp. */}
              {answer.kind === 'covered' && matches.length === 0 && (
                <div className="ee-enter mt-3 rounded-xl border border-emerald-300/20 bg-emerald-400/[0.06] p-3.5">
                  <p className="inline-flex items-center gap-1.5 rounded-full bg-emerald-400/[0.14] px-2.5 py-1 text-[13px] font-medium text-emerald-200">
                    <Icon name="check" size={14} strokeWidth={2.4} className="shrink-0" /> Covered · we pick up here
                  </p>
                  <p className="mt-3 text-[16px] font-semibold leading-snug text-white">{coveredPlace ?? query.trim()}</p>
                  <p className="mt-0.5 text-[13.5px] leading-5 text-zinc-300">
                    {fareLine && <>{fareLine}. </>}We&apos;ll confirm your exact stop and time on WhatsApp.
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Link prefetch={false} href={reserveHref} className="ee-btn ee-btn-primary min-h-11 px-4 text-sm">
                      {reserveLabel} <Icon name="arrow-right" size={16} />
                    </Link>
                    <a href={whatsappLink(`Hi Eagles Elite, where is the nearest stop to ${coveredPlace ?? query.trim()}, and what time is pickup?`)} target="_blank" rel="noopener noreferrer" className="ee-btn ee-btn-secondary min-h-11 px-4 text-sm">
                      <Icon name="whatsapp" size={18} className="text-[#25d366]" /> Ask about my stop
                    </a>
                  </div>
                </div>
              )}

              {answer.kind === 'not-listed' && (
                <div className="ee-enter mt-3 rounded-xl border border-white/12 bg-white/[0.03] p-3.5">
                  <p className="text-[15px] leading-6 text-zinc-300">
                    <span className="font-semibold text-white">&ldquo;{answer.query}&rdquo; isn&apos;t on our list yet.</span> New stops open where riders ask for them.
                  </p>
                  <a href={whatsappLink(`Hi Eagles Elite, do you pick up from ${answer.query}? I'd like transport to campus.`)} target="_blank" rel="noopener noreferrer" className="ee-btn ee-btn-whatsapp mt-3 min-h-11 px-4 text-sm">
                    <Icon name="whatsapp" size={18} /> Ask for a stop here
                  </a>
                  {zones.length > 0 && <p className="mt-4 text-[13.5px] text-zinc-300">Is one of these close to you?</p>}
                </div>
              )}

              {answer.kind !== 'covered' && zones.length > 0 && (
                <div className="mt-3.5 flex flex-wrap items-center gap-2">
                  {(answer.kind === 'not-listed' ? zones : suggestions).map((zone) => (
                    <button key={zone} type="button" onClick={() => setQuery(zone)} className={chip}>
                      {zone}
                    </button>
                  ))}
                  {answer.kind === 'idle' && zones.length > 4 && (
                    <button type="button" aria-expanded={allAreas} onClick={() => setAllAreas((v) => !v)} className="min-h-9 rounded-full px-2 text-[13px] font-semibold text-yellow-200 underline-offset-4 hover:underline">
                      {allAreas ? 'Fewer' : `All ${zones.length} areas`}
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Nothing searched yet: the plain way to book. Phones have it in the bottom bar. */}
            {answer.kind === 'idle' && (
              <div className="mt-4 hidden items-center justify-between gap-4 border-t border-white/10 pt-4 md:flex" data-page-cta>
                <p className="text-[14.5px] text-zinc-300">Already know your route?</p>
                <Link prefetch={false} href={reserveHref} className="ee-btn ee-btn-primary min-h-11 px-4 text-sm">
                  {reserveLabel} <Icon name="arrow-right" size={16} />
                </Link>
              </div>
            )}
          </div>
        </div>

        <div className="ee-enter hidden [animation-delay:120ms] lg:block">
          <WhatsAppDemo campus={campus} />
        </div>
      </div>
    </section>
  );
}
