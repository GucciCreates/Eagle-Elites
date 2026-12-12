'use client';

import Link from 'next/link';
import { useId, useMemo, useState } from 'react';
import Icon from '@/components/ui/icons';
import { whatsappLink } from '@/lib/brand';
import { useSessionDestination } from '@/lib/auth/use-session-destination';
import { formatPkr } from '@/lib/onboarding/pricing';
import { answerCoverage, campusLabel } from '@/lib/public/coverage';
import type { LiveRoute, PickupStop } from '@/lib/public/landing-data';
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
 * Hero: what riding with us feels like (example WhatsApp updates on a
 * phone) next to the visitor's first question, "do you come to my area,
 * and what does it cost?", answered in place.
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
  const suggestions = allAreas ? zones : zones.slice(0, 3);
  const chip = 'min-h-9 rounded-full border border-white/10 px-3 text-[13px] font-medium text-zinc-200 transition hover:border-yellow-300/40 hover:text-white';
  // Every route is priced on its own, but today they're all the same: say so plainly.
  const prices = routes.map((r) => r.price);
  const lowest = prices.length ? Math.min(...prices) : null;
  const flatFare = lowest !== null && prices.every((p) => p === lowest);
  const fareLine = lowest === null ? null : flatFare ? `${formatPkr(lowest)} a month, any campus` : `From ${formatPkr(lowest)} a month`;
  // Route names are campuses ("Air University (E-9 Campus)"), so where we
  // pick up from comes from the brand's city list, not the route names.
  const placeList = cities.length > 1 ? `${cities.slice(0, -1).join(', ')} and ${cities.at(-1)}` : cities[0];

  return (
    <section id="home" className="relative isolate scroll-mt-24 overflow-hidden">
      <div aria-hidden="true" className="pointer-events-none absolute inset-[-20%] -z-10 opacity-75 blur-[70px]">
        <span className="ee-aurora-a absolute left-[55%] top-[12%] h-[52%] w-[46%] rounded-full bg-[radial-gradient(circle,rgba(240,201,74,0.42),transparent_65%)]" />
        <span className="ee-aurora-b absolute left-[66%] top-[44%] h-[46%] w-[40%] rounded-full bg-[radial-gradient(circle,rgba(232,140,60,0.26),transparent_65%)]" />
        <span className="ee-aurora-a absolute left-[44%] top-[48%] h-[40%] w-[36%] rounded-full bg-[radial-gradient(circle,rgba(110,120,220,0.18),transparent_65%)] [animation-direction:reverse] [animation-duration:22s]" />
      </div>
      <div className="mx-auto grid max-w-7xl gap-12 px-5 pb-12 pt-6 sm:px-8 sm:pt-14 lg:grid-cols-[1.08fr_0.92fr] lg:items-center lg:gap-14 lg:pb-20">
        <div className="ee-stagger min-w-0">
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] font-medium text-zinc-300">
            <span className="inline-flex items-center gap-1.5 font-semibold text-yellow-200"><Icon name="shield" size={15} />SECP registered</span>
            <span aria-hidden="true" className="text-zinc-600">·</span>
            <span>Students and staff</span>
          </p>

          <h1 className="ee-display mt-5 max-w-[14ch] text-[2.6rem] text-white sm:text-[3.6rem] xl:text-[4.4rem]">
            Your daily ride to campus, <span className="text-yellow-300">handled.</span>
          </h1>
          <p className="mt-5 max-w-xl text-[17px] leading-7 text-zinc-300 sm:text-lg sm:leading-8">
            Door-to-campus vans from {placeList}. Set your week&apos;s times once, know your driver before you leave home, and get updates on WhatsApp.
          </p>
          {fareLine && (
            <p className="mt-4 inline-flex items-center gap-2 rounded-full border border-yellow-300/25 bg-yellow-300/[0.07] px-3.5 py-1.5 text-[15px] font-semibold text-yellow-100">
              <Icon name="wallet" size={16} className="text-yellow-300" />
              {fareLine}
            </p>
          )}

          {/* Is my area covered? */}
          <div className="mt-8 max-w-xl rounded-[1.25rem] border border-white/10 bg-[#0b1018]/90 p-3 shadow-[0_24px_60px_rgba(0,0,0,0.35)] sm:p-4">
            <label htmlFor={inputId} className="block px-1 text-[15px] font-semibold text-white">
              Is my area covered?
            </label>
            <div className="relative mt-2.5">
              <Icon name="search" size={20} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-zinc-500" />
              <input
                id={inputId}
                type="search"
                inputMode="search"
                autoComplete="off"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                aria-describedby={answerId}
                placeholder="Sector or town, e.g. B-17"
                className="min-h-14 w-full rounded-2xl border border-white/12 bg-[#070b10] pl-12 pr-4 text-base text-white outline-none transition placeholder:text-zinc-500 focus-visible:outline-none focus:border-yellow-300/60 focus:shadow-[0_0_0_4px_rgba(232,187,64,0.12)]"
              />
            </div>

            <div id={answerId} aria-live="polite" className="px-1">
              {answer.kind === 'idle' && (
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <span className="text-[13px] text-zinc-400">{allAreas ? 'We pick up in' : 'Try'}</span>
                  {suggestions.map((zone) => (
                    <button key={zone} type="button" onClick={() => setQuery(zone)} className={chip}>
                      {zone}
                    </button>
                  ))}
                  {zones.length > 3 && (
                    <button type="button" aria-expanded={allAreas} onClick={() => setAllAreas((v) => !v)} className="min-h-9 rounded-full px-2 text-[13px] font-semibold text-yellow-200 underline-offset-4 hover:underline">
                      {allAreas ? 'Fewer' : `All ${zones.length} areas`}
                    </button>
                  )}
                </div>
              )}

              {answer.kind === 'covered' && (
                <div className="ee-enter mt-4">
                  <p className="flex items-start gap-2 text-sm font-semibold text-emerald-200">
                    <Icon name="check" size={18} className="mt-0.5 shrink-0" />
                    <span>
                      Yes, we pick up {answer.routes[0]?.stops[0] || answer.areas[0] ? <>at <span className="text-white">{answer.routes[0]?.stops[0] ?? answer.areas[0]}</span></> : 'in your area'}.
                    </span>
                  </p>
                  {answer.routes.length > 0 ? (
                    <ul className="mt-3 divide-y divide-white/[0.07] overflow-hidden rounded-xl border border-white/10">
                      {answer.routes.slice(0, 3).map(({ route }) => {
                        const badge = seatBadge(route.seatsLeft);
                        const full = route.seatsLeft === 0;
                        return (
                          <li key={route.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 bg-white/[0.02] px-3.5 py-3">
                            <div className="min-w-0">
                              <p className="truncate text-sm font-semibold text-white">{route.name}</p>
                              <p className="mt-0.5 text-xs text-zinc-400">
                                <span className="ee-mono text-yellow-200">{formatPkr(route.price)}</span> / month
                                {badge && <span className="ml-2 text-zinc-500">· {badge.text}</span>}
                              </p>
                            </div>
                            {full ? (
                              <a href={whatsappLink(`Hi Eagle Elites, the ${route.name} route shows as full. Please add me to the waitlist.`)} target="_blank" rel="noopener noreferrer" className="ee-btn ee-btn-secondary min-h-11 px-4 text-sm">
                                Join waitlist
                              </a>
                            ) : (
                              <Link prefetch={false} href={reserveHref} onClick={() => savePickedRoute(route.id)} className="ee-btn ee-btn-primary min-h-11 px-4 text-sm">
                                Reserve <Icon name="arrow-right" size={16} />
                              </Link>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  ) : (
                    // The area is served but not yet tied to a route: still give the
                    // price and a way to book, and confirm the exact stop on WhatsApp.
                    <div className="mt-3 rounded-xl border border-white/10 bg-white/[0.02] px-3.5 py-3">
                      {fareLine && <p className="text-sm font-semibold text-white">{fareLine}</p>}
                      <p className="mt-0.5 text-xs text-zinc-400">We&apos;ll confirm your exact stop and pickup time on WhatsApp.</p>
                      <div className="mt-3 flex flex-wrap gap-2">
                        <Link prefetch={false} href={reserveHref} className="ee-btn ee-btn-primary min-h-11 px-4 text-sm">
                          Reserve <Icon name="arrow-right" size={16} />
                        </Link>
                        <a href={whatsappLink(`Hi Eagle Elites, where is the nearest stop to ${answer.areas[0] ?? query.trim()}, and what time is pickup?`)} target="_blank" rel="noopener noreferrer" className="ee-btn ee-btn-whatsapp min-h-11 px-4 text-sm">
                          <Icon name="whatsapp" size={18} /> Ask about my stop
                        </a>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {answer.kind === 'not-listed' && (
                <div className="ee-enter mt-4">
                  <p className="text-sm text-zinc-300">
                    <span className="font-semibold text-white">&ldquo;{answer.query}&rdquo; isn&apos;t on our list yet.</span> New stops open where riders ask for them.
                  </p>
                  <a href={whatsappLink(`Hi Eagle Elites, do you pick up from ${answer.query}? I'd like transport to campus.`)} target="_blank" rel="noopener noreferrer" className="ee-btn ee-btn-whatsapp mt-3 min-h-11 px-4 text-sm">
                    <Icon name="whatsapp" size={18} /> Ask for a stop here
                  </a>
                  {zones.length > 0 && (
                    <div className="mt-4 border-t border-white/[0.07] pt-3">
                      <p className="text-[13px] text-zinc-400">Is one of these close to you? Tap it to see the fare.</p>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {zones.map((zone) => (
                          <button key={zone} type="button" onClick={() => setQuery(zone)} className={chip}>
                            {zone}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="mt-6 flex gap-3" data-page-cta>
            <Link prefetch={false} href={reserveHref} className="ee-btn ee-btn-primary ee-btn-lg w-full sm:w-auto">
              {reserveLabel} <Icon name="arrow-right" size={18} />
            </Link>
          </div>
          <p className="sr-only">{registration}.</p>

          {/* Phones: the example alerts come after the area check and Reserve, so the
              useful part of the page is on the first screen. */}
          <div className="mt-10 lg:hidden">
            <WhatsAppDemo variant="compact" campus={campus} />
          </div>
        </div>

        <div className="ee-enter hidden [animation-delay:120ms] lg:block">
          <WhatsAppDemo campus={campus} />
        </div>
      </div>
    </section>
  );
}

