'use client';

import Link from 'next/link';
import { useId, useMemo, useState } from 'react';
import Icon from '@/components/ui/icons';
import BrandStripe from '@/components/marketing/brand-stripe';
import HeroBackdrop from '@/components/marketing/hero-backdrop';
import StudentAppPreview from '@/components/marketing/student-app-preview';
import { whatsappLink } from '@/lib/brand';
import { useSessionDestination } from '@/lib/auth/use-session-destination';
import { formatPkr } from '@/lib/onboarding/pricing';
import { fareSummary } from '@/lib/public/fare-summary';
import { answerCoverage, campusLabel, routeEnds } from '@/lib/public/coverage';
import type { LiveRoute, PickupStop } from '@/lib/public/landing-data';
import { formatTime12 } from '@/lib/time-options';
import { seatBadge } from '@/lib/public/seats';
import { savePickedRoute } from '@/lib/onboarding/picked-route';

type Props = {
  routes: LiveRoute[];
  zones: string[];
  stops: PickupStop[];
  cities: readonly string[];
  registration: string;
};

/**
 * Brand Landscape hero: answers "is my area covered?" right at the top next to a
 * live-tracking preview of the Student App, over the logo-inspired landscape.
 */
export default function TransitHero({ routes, zones, stops, cities, registration }: Props) {
  const [query, setQuery] = useState('');
  const [allAreas, setAllAreas] = useState(false);
  const inputId = useId();
  const answerId = useId();
  const session = useSessionDestination();

  const answer = useMemo(() => answerCoverage(query, { zones, stops, routes }), [query, zones, stops, routes]);
  const matchedRouteId = answer.kind === 'covered' ? answer.routes[0]?.route.id : undefined;
  const activeRoute = routes.find((r) => r.id === matchedRouteId) ?? routes[0] ?? null;
  const campus = activeRoute ? campusLabel(activeRoute.name) : 'campus';
  const firstPickup = activeRoute?.times?.pickup?.[0] ? formatTime12(activeRoute.times.pickup[0]) : null;

  const reserveHref = session.state === 'signed-in' ? session.href : '/auth/signup';
  const reserveLabel = session.state === 'signed-in' ? session.label : 'Reserve my seat';
  const suggestions = allAreas ? zones : zones.slice(0, 4);
  const chip =
    'min-h-10 rounded-full border border-[#E4E2DC] bg-[#FBFAF6] px-3.5 text-[13.5px] font-medium text-[#101418] transition hover:border-[#2FA6DE] hover:bg-[#EAF6FD]';
  const fareLine = fareSummary(routes.map((route) => route.price));
  const flatFare = routes.length > 1 && routes.every((route) => route.price === routes[0].price);
  const placeList = cities.length > 1 ? `${cities.slice(0, -1).join(', ')} and ${cities.at(-1)}` : cities[0];
  const matches = answer.kind === 'covered' ? answer.routes.slice(0, 3) : [];
  const coveredPlace = answer.kind === 'covered' ? (answer.routes[0]?.stops[0] ?? answer.areas[0] ?? null) : null;

  return (
    <section
      id="home"
      className="relative isolate -mt-[4.25rem] scroll-mt-24 overflow-hidden pt-[4.25rem] sm:-mt-[5rem] sm:pt-[5rem]"
    >
      <HeroBackdrop />
      <div className="mx-auto grid max-w-6xl gap-12 px-5 pb-28 pt-6 sm:px-8 sm:pb-[calc(11.2vw+1.25rem)] sm:pt-10 lg:grid-cols-[1.15fr_0.85fr] lg:items-center lg:gap-12">
        <div className="ee-stagger min-w-0">
          <p className="inline-flex items-center gap-2 rounded-full border border-[#E4E2DC] bg-white/95 px-3.5 py-1.5 text-[13px] font-medium text-[#101418] shadow-[0_1px_2px_rgba(16,20,24,0.05)]">
            <Icon name="shield" size={15} className="shrink-0 text-[#1E9B47]" />
            <span>
              {registration.replace('License No. ', 'License ')}
              <span className="hidden sm:inline"> · Students &amp; faculty</span>
            </span>
          </p>

          <h1 className="ee-display mt-5 max-w-[14ch] text-[2.65rem] leading-[1.06] tracking-tight text-[#101418] sm:text-[3.5rem] xl:text-[4rem]">
            Your daily ride to campus,{' '}
            <span className="ee-gold-swash text-[#101418]">handled.</span>
          </h1>
          <p className="mt-4 max-w-xl text-[16px] leading-[1.6] text-[#56606B] sm:mt-5 sm:text-[17.5px] sm:leading-7">
            Door-to-campus vans from {placeList}, with live van tracking and your driver named before every trip.
          </p>
          {fareLine && (
            <p className="mt-4 inline-flex items-center gap-2 rounded-full border border-[#E4E2DC] bg-white/95 px-3.5 py-1.5 text-[14px] text-[#56606B]">
              <span aria-hidden="true" className="h-2 w-2 rounded-full bg-[#F4B400]" />
              <span>
                <span className="font-semibold text-[#101418]">{fareLine}</span>
                {flatFare && ', any campus'}
              </span>
            </p>
          )}

          {/* Instant area coverage card */}
          <div className="mt-6 max-w-[34rem] overflow-hidden rounded-2xl border border-[#E4E2DC] bg-white shadow-[0_18px_44px_-22px_rgba(16,20,24,0.18)] sm:mt-7">
            <BrandStripe className="rounded-none" />
            <div className="p-4 sm:p-5">
              <label htmlFor={inputId} className="block text-[15.5px] font-semibold text-[#101418]">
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
                  className="min-h-12 w-full rounded-xl border border-[#E4E2DC] bg-[#FBFAF6] pl-4 pr-12 text-base text-[#101418] outline-none! transition placeholder:text-[#56606B]/65 focus:border-[#2FA6DE] focus:bg-white focus:shadow-[0_0_0_3px_rgba(47,166,222,0.16)] [&::-webkit-search-cancel-button]:hidden"
                />
                {query ? (
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    aria-label="Clear"
                    className="absolute right-1 top-1/2 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-lg text-[#56606B] hover:text-[#101418]"
                  >
                    <Icon name="close" size={17} />
                  </button>
                ) : (
                  <Icon name="search" size={18} className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-[#56606B]" />
                )}
              </div>

              <div id={answerId} aria-live="polite">
                {matches.length > 0 && (
                  <ul className="ee-enter mt-3 space-y-2">
                    {matches.map(({ route, stops: named }) => {
                      const badge = seatBadge(route.seatsLeft, 'light');
                      const pickups = route.times?.pickup ?? [];
                      return (
                        <li key={route.id} className="rounded-xl border border-[#1E9B47]/30 bg-[#E8F6EC] p-3.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="inline-flex items-center gap-1.5 rounded-full bg-white/80 px-2.5 py-0.5 text-[12.5px] font-semibold text-[#15703A]">
                              <Icon name="check" size={13} strokeWidth={2.5} className="shrink-0" />
                              <span>
                                Covered
                                {pickups.length > 0 &&
                                  ` · morning ${pickups.slice(0, 3).map(formatTime12).join(', ')}${pickups.length > 3 ? ` +${pickups.length - 3}` : ''}`}
                              </span>
                            </p>
                            {badge && (
                              <span className={`rounded-full border px-2.5 py-0.5 text-[12.5px] font-medium ${badge.tone}`}>
                                {badge.text}
                              </span>
                            )}
                          </div>
                          <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
                            <div className="min-w-0">
                              <p className="text-[15.5px] font-semibold leading-snug text-[#101418]">
                                <span>{named[0] ?? coveredPlace ?? routeEnds(route.name).from}</span>
                                <Icon name="arrow-right" size={14} className="mx-1.5 inline text-[#15703A]" />
                                <span>{campusLabel(route.name)}</span>
                              </p>
                              <p className="mt-0.5 text-[13.5px] text-[#56606B]">
                                <span className="font-semibold tabular-nums text-[#101418]">{formatPkr(route.price)}</span> a month
                              </p>
                            </div>
                            {route.seatsLeft === 0 ? (
                              <a
                                href={whatsappLink(`Hi Eagles Elite, the ${route.name} route shows as full. Please add me to the waitlist.`)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="ee-btn ee-btn-ink-outline min-h-10 bg-white px-4 text-sm"
                              >
                                Join waitlist
                              </a>
                            ) : (
                              <Link
                                prefetch={false}
                                href={reserveHref}
                                onClick={() => savePickedRoute(route.id)}
                                className="ee-btn ee-btn-sun min-h-10 px-4 text-sm"
                              >
                                Book this route <Icon name="arrow-right" size={15} />
                              </Link>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
                {matches.length > 0 && routes.length > matches.length && (
                  <p className="mt-3 text-[13.5px] text-[#56606B]">
                    Going to another campus?{' '}
                    <a href="#fares" className="font-semibold text-[#1F6F99] underline decoration-[#2FA6DE]/60 underline-offset-4 hover:text-[#101418]">
                      See every route
                    </a>
                  </p>
                )}

                {answer.kind === 'covered' && matches.length === 0 && (
                  <div className="ee-enter mt-3 rounded-xl border border-[#1E9B47]/30 bg-[#E8F6EC] p-3.5">
                    <p className="inline-flex items-center gap-1.5 rounded-full bg-white/80 px-2.5 py-0.5 text-[12.5px] font-semibold text-[#15703A]">
                      <Icon name="check" size={13} strokeWidth={2.5} className="shrink-0" /> Covered · we pick up here
                    </p>
                    <p className="mt-2.5 text-[15.5px] font-semibold leading-snug text-[#101418]">{coveredPlace ?? query.trim()}</p>
                    <p className="mt-0.5 text-[13.5px] leading-5 text-[#56606B]">
                      {fareLine && <>{fareLine}. </>}We&apos;ll confirm your exact stop and time on WhatsApp.
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Link prefetch={false} href={reserveHref} className="ee-btn ee-btn-sun min-h-10 px-4 text-sm">
                        {reserveLabel} <Icon name="arrow-right" size={15} />
                      </Link>
                      <a
                        href={whatsappLink(`Hi Eagles Elite, where is the nearest stop to ${coveredPlace ?? query.trim()}, and what time is pickup?`)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="ee-btn ee-btn-ink-outline min-h-10 bg-white px-4 text-sm"
                      >
                        <Icon name="whatsapp" size={17} className="text-[#1E9B47]" /> Ask about my stop
                      </a>
                    </div>
                  </div>
                )}

                {answer.kind === 'not-listed' && (
                  <div className="ee-enter mt-3 rounded-xl border border-[#E4E2DC] bg-[#FBFAF6] p-3.5">
                    <p className="text-[14.5px] leading-6 text-[#56606B]">
                      <span className="font-semibold text-[#101418]">&ldquo;{answer.query}&rdquo; isn&apos;t on our list yet.</span> New stops open where riders ask for them.
                    </p>
                    <a
                      href={whatsappLink(`Hi Eagles Elite, do you pick up from ${answer.query}? I'd like transport to campus.`)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="ee-btn ee-btn-whatsapp mt-3 min-h-10 px-4 text-sm"
                    >
                      <Icon name="whatsapp" size={17} /> Ask for a stop here
                    </a>
                    {zones.length > 0 && <p className="mt-4 text-[13px] text-[#56606B]">Is one of these close to you?</p>}
                  </div>
                )}

                {answer.kind !== 'covered' && zones.length > 0 && (
                  <div
                    className={`mt-3.5 flex items-center gap-2 ${
                      answer.kind === 'idle' && !allAreas ? 'max-sm:-mx-4 max-sm:overflow-x-auto max-sm:px-4 max-sm:pb-1 max-sm:[scrollbar-width:none] max-sm:[&>*]:shrink-0 sm:flex-wrap' : 'flex-wrap'
                    }`}
                  >
                    {(answer.kind === 'not-listed' ? zones : suggestions).map((zone) => (
                      <button key={zone} type="button" onClick={() => setQuery(zone)} className={chip}>
                        {zone}
                      </button>
                    ))}
                    {answer.kind === 'idle' && zones.length > 4 && (
                      <button
                        type="button"
                        aria-expanded={allAreas}
                        onClick={() => setAllAreas((v) => !v)}
                        className="min-h-10 rounded-full px-2 text-[13.5px] font-semibold text-[#1F6F99] underline-offset-4 hover:underline"
                      >
                        {allAreas ? 'Fewer' : `All ${zones.length} areas`}
                      </button>
                    )}
                  </div>
                )}
              </div>

              {answer.kind === 'idle' && (
                <div className="mt-4 hidden items-center justify-between gap-4 border-t border-[#E4E2DC] pt-4 md:flex" data-page-cta>
                  <p className="text-[14px] text-[#56606B]">Already know your route?</p>
                  <Link prefetch={false} href={reserveHref} className="ee-btn ee-btn-sun min-h-10 px-4 text-sm">
                    {reserveLabel} <Icon name="arrow-right" size={15} />
                  </Link>
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="ee-enter hidden [animation-delay:120ms] lg:block">
          <StudentAppPreview campus={campus} pickupTime={firstPickup} />
        </div>
      </div>
    </section>
  );
}
