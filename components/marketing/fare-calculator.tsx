'use client';

import Link from 'next/link';
import { useId, useState, type ReactNode } from 'react';
import { Emblem } from '@/components/brand/logo';
import Icon from '@/components/ui/icons';
import { whatsappLink } from '@/lib/brand';
import { formatPkr, RESERVE_FEE } from '@/lib/onboarding/pricing';
import { campusLabel, routeEnds } from '@/lib/public/coverage';
import { formatTime12 } from '@/lib/time-options';
import type { LiveRoute } from '@/lib/public/landing-data';
import { routesToCampus } from '@/lib/public/campus-routes';
import { institutionLogo, institutionShortName, slugify } from '@/lib/public/institutions';
import { seatBadge } from '@/lib/public/seats';
import { savePickedRoute } from '@/lib/onboarding/picked-route';

/** "Air University (E-9 Campus)" → the place and its detail, plus where it starts when the name says. */
function routeParts(name: string) {
  const { from, to } = routeEnds(name);
  const last = to ?? from;
  const detail = last.match(/\s*\(([^)]+)\)\s*$/);
  return { from: to ? from : null, place: detail ? last.slice(0, detail.index).trim() : last, detail: detail?.[1] ?? null };
}

const INCLUDED = ['Fixed seat', 'Live GPS', 'Named driver', 'Digital receipts'] as const;

/**
 * Pick a campus; the pass shows its times, fare and booking button. Equal fares
 * show once, on the pass; as soon as they differ, each campus shows its own.
 * With `institutions`, the pass links to the campus's page and campuses
 * without a route of their own are still listed.
 */
export default function FaresBoard({ routes, heading, institutions = [] }: { routes: LiveRoute[]; heading: ReactNode; institutions?: string[] }) {
  const [pickedId, setPickedId] = useState(routes[0]?.id);
  const group = useId();
  const picked = routes.find((route) => route.id === pickedId) ?? routes[0];
  if (!picked) return null;

  const flatFare = routes.length > 1 && routes.every((r) => r.price === routes[0].price);
  const pickedCampus = institutions.find((name) => routesToCampus(name, [picked]).length > 0) ?? null;
  const unrouted = institutions.filter((name) => routesToCampus(name, routes).length === 0);

  return (
    <div className="grid gap-x-8 gap-y-6 md:grid-cols-[0.85fr_1.15fr] md:items-start lg:grid-cols-[1.08fr_0.92fr] lg:grid-rows-[auto_1fr] lg:gap-x-14">
      <div className="min-w-0 md:col-span-2 lg:col-span-1 lg:pt-4">{heading}</div>

      <div className="min-w-0">
        <fieldset className="min-w-0">
          <legend className="sr-only">Pick your route</legend>
          <div className={`grid gap-2.5 ${routes.length > 1 ? 'grid-cols-2 md:grid-cols-1 lg:grid-cols-2' : ''}`}>
            {routes.map((route) => {
              const badge = seatBadge(route.seatsLeft, 'light');
              const { from, place, detail } = routeParts(route.name);
              const logo = institutionLogo(place);
              const active = route.id === picked.id;
              return (
                <label
                  key={route.id}
                  className={`relative flex min-h-[4.25rem] cursor-pointer items-center gap-2.5 rounded-xl border p-2.5 transition-[border-color,background-color,box-shadow] duration-200 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[#101418] sm:gap-3 sm:p-3 ${
                    active
                      ? 'border-[#F4B400] bg-[#FFF9E8] shadow-[0_0_0_1px_#F4B400]'
                      : 'border-[#E4E2DC] bg-white hover:border-[#2FA6DE] hover:bg-[#F4FAFD]'
                  }`}
                >
                  <input type="radio" name={group} value={route.id} checked={active} onChange={() => setPickedId(route.id)} className="sr-only" />
                  {logo && (
                    // eslint-disable-next-line @next/next/no-img-element -- small, already sized file
                    <img src={logo} alt="" width={36} height={36} loading="lazy" decoding="async" className="h-8 w-8 shrink-0 object-contain sm:h-9 sm:w-9" />
                  )}
                  <span className="min-w-0 flex-1 leading-5">
                    {from && <span className="block text-[13px] text-[#56606B]">{from} →</span>}
                    <span className="block text-[14.5px] font-bold text-[#101418] sm:text-[15px]">{institutionShortName(place)}</span>
                    {detail && <span className="block text-[13px] text-[#56606B]">{detail}</span>}
                    <span className={flatFare ? 'sr-only' : 'block text-[13px] font-semibold tabular-nums text-[#101418]'}>{formatPkr(route.price)}</span>
                    {badge && <span className="block text-[13px] font-semibold text-red-700">{badge.text}</span>}
                  </span>
                  {active && <Icon name="check" size={16} strokeWidth={2.8} className="shrink-0 self-start text-[#8A6200]" />}
                </label>
              );
            })}
          </div>
        </fieldset>

        <ul className="mt-6 grid grid-cols-2 gap-x-5 gap-y-2 text-[14.5px] font-medium text-[#101418] sm:max-md:flex sm:max-md:flex-wrap lg:flex lg:flex-wrap">
          {INCLUDED.map((item) => (
            <li key={item} className="flex items-center gap-1.5">
              <Icon name="check" size={16} strokeWidth={2.6} className="shrink-0 text-[#15703A]" />
              {item}
            </li>
          ))}
        </ul>

        {unrouted.length > 0 && (
          <p className="mt-5 text-[14.5px] leading-6 text-[#56606B]">
            We also drive to:{' '}
            {unrouted.map((name, index) => (
              <span key={name}>
                {index > 0 && ', '}
                <Link href={`/campus/${slugify(name)}`} className="font-semibold text-[#1F6F99] underline decoration-[#2FA6DE]/60 underline-offset-4 hover:text-[#101418]">
                  {institutionShortName(name)}
                </Link>
              </span>
            ))}
          </p>
        )}
      </div>

      <div className="min-w-0 max-md:mt-2 lg:col-start-2 lg:row-span-2 lg:row-start-1">
        <BoardingPassCard route={picked} campus={pickedCampus} />
      </div>
    </div>
  );
}

function ShiftBlock({ label, values }: { label: string; values: string[] }) {
  const shown = values.slice(0, 4);
  return (
    <div className="rounded-xl border border-[#D6ECF8] bg-[#EAF6FD]/75 px-3.5 py-2.5">
      <p className="text-[13px] font-semibold text-[#1F6F99]">{label}</p>
      <p className="mt-0.5 text-[14px] font-semibold tabular-nums leading-5 text-[#101418]">
        {shown.map(formatTime12).join(' · ')}
        {values.length > shown.length && <span className="text-[#56606B]"> · +{values.length - shown.length}</span>}
      </p>
    </div>
  );
}

/** Tactile physical Eagles Elite Boarding Pass with vertical 4-color spine & die-cut notches. */
function BoardingPassCard({ route, campus }: { route: LiveRoute; campus: string | null }) {
  const full = route.seatsLeft === 0;
  const times = route.times;
  const { from, place, detail } = routeParts(route.name);
  const badge = seatBadge(route.seatsLeft, 'light');
  const hasTimes = Boolean(times && (times.pickup.length > 0 || times.back.length > 0));

  return (
    <div className="relative overflow-hidden rounded-3xl border border-[#D6ECF8] bg-[#EAF6FD] p-3 sm:p-5 lg:p-8">
      {/* Subtle daylight mountain wave watermark */}
      <svg
        viewBox="0 0 600 180"
        preserveAspectRatio="none"
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-28 w-full opacity-55"
      >
        <path d="M0 180 L110 78 L210 132 L335 42 L465 128 L545 86 L600 130 V180 Z" fill="#D6ECF8" />
      </svg>

      <section
        aria-label="Fare Summary"
        className="relative z-10 flex overflow-hidden rounded-2xl border border-[#E4E2DC] bg-white shadow-[0_24px_54px_-22px_rgba(16,20,24,0.24)] transition-transform duration-300 lg:rotate-[1deg] lg:hover:rotate-0"
      >
        {/* Vertical 4-color Eagles Elite spine */}
        <div aria-hidden="true" className="flex w-2 shrink-0 flex-col">
          <span className="flex-1 bg-[#F4B400]" />
          <span className="flex-1 bg-[#8FD0F2]" />
          <span className="flex-1 bg-[#1E9B47]" />
          <span className="flex-1 bg-[#A4583C]" />
        </div>

        <div className="min-w-0 flex-1">
          {/* Top half of pass */}
          <div className="p-5 pb-5 sm:p-6 sm:pb-5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Emblem width={26} />
                <span className="text-[14px] font-bold text-[#101418]">
                  Eagles Elite pass
                </span>
              </div>
              {badge && <span className={`rounded-full border px-2.5 py-0.5 text-[12.5px] font-semibold ${badge.tone}`}>{badge.text}</span>}
            </div>

            {from && <p className="mt-4 text-[14.5px] text-[#56606B]">{from} to</p>}
            <p className={`${from ? '' : 'mt-4'} text-[1.35rem] font-extrabold leading-tight tracking-tight text-[#101418] sm:text-[1.5rem]`}>
              {place}
              {detail && <span className="block text-[14.5px] font-medium leading-6 tracking-normal text-[#56606B]">{detail}</span>}
            </p>
            {campus && (
              <Link
                href={`/campus/${slugify(campus)}`}
                className="mt-1 inline-flex min-h-9 items-center gap-1 text-[14px] font-semibold text-[#1F6F99] underline-offset-4 hover:underline"
              >
                About rides to {institutionShortName(campus)} <Icon name="arrow-right" size={14} />
              </Link>
            )}

            {hasTimes ? (
              <div className="mt-4 grid gap-2 sm:grid-cols-2">
                {times!.pickup.length > 0 && <ShiftBlock label="Morning" values={times!.pickup} />}
                {times!.back.length > 0 && <ShiftBlock label="Return" values={times!.back} />}
              </div>
            ) : (
              <p className="mt-3 text-[14.5px] leading-6 text-[#56606B]">You choose your pickup and return time for each day in the app.</p>
            )}
          </div>

          {/* Die-cut perforated tear line */}
          <div className="ee-pass-tear border-t border-dashed border-[#D5D2CA]" />

          {/* Bottom stub of pass */}
          <div className="p-5 pt-5 sm:p-6 sm:pt-5">
            <dl aria-live="polite">
              <dt className="text-[14px] font-medium text-[#56606B]">Monthly fare</dt>
              <dd className="whitespace-nowrap text-[2.1rem] font-extrabold tabular-nums leading-[1.1] tracking-tight sm:text-[2.75rem] lg:text-[2.35rem] xl:text-[2.75rem] text-[#101418]">
                {formatPkr(route.price)}
                <span className="ml-1.5 text-[15px] font-medium tracking-normal text-[#56606B]">a month</span>
              </dd>
            </dl>
            <p className="mt-2 text-[14px] leading-[1.5] text-[#56606B]">
              {formatPkr(RESERVE_FEE)} reserves your seat. Then you pay the full fee on the day you start, and every month on that date.
            </p>

            <div className="mt-4 grid gap-2" data-page-cta>
              {full ? (
                <a
                  href={whatsappLink(`Hi Eagles Elite, the ${route.name} route shows as full. Please add me to the waitlist.`)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ee-btn ee-btn-sun w-full"
                >
                  Join the waitlist
                </a>
              ) : (
                <Link
                  prefetch={false}
                  href="/auth/signup"
                  onClick={() => savePickedRoute(route.id)}
                  className="ee-btn ee-btn-sun w-full"
                >
                  Reserve seat on this route <Icon name="arrow-right" size={16} />
                </Link>
              )}
              <a
                href={whatsappLink(
                  `Hi Eagles Elite, I'm interested in the ${campusLabel(route.name)} route. ${times ? 'Where is my nearest stop?' : 'Could you confirm pickup points and timings?'}`,
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="ee-btn min-h-11 w-full text-[14.5px] font-medium text-[#56606B] underline-offset-4 transition hover:text-[#101418] hover:underline"
              >
                <Icon name="whatsapp" size={15} className="text-[#1E9B47]" />
                {times ? 'Ask about my stop' : 'Ask about pickup times'}
              </a>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
