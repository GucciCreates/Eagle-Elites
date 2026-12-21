'use client';

import Link from 'next/link';
import { useId, useState, type ReactNode } from 'react';
import Icon from '@/components/ui/icons';
import BrandStripe from '@/components/marketing/brand-stripe';
import { whatsappLink } from '@/lib/brand';
import { formatPkr } from '@/lib/onboarding/pricing';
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
 * Brand Landscape monthly fares: one default flat price per route, no AC add-on.
 */
export default function FaresBoard({ routes, heading }: { routes: LiveRoute[]; heading: ReactNode }) {
  const [pickedId, setPickedId] = useState(routes[0]?.id);
  const group = useId();
  const picked = routes.find((route) => route.id === pickedId) ?? routes[0];
  if (!picked) return null;

  return (
    <div className="grid gap-6 lg:grid-cols-[1.3fr_1fr] lg:items-start lg:gap-12">
      <div className="min-w-0">
        {heading}
        <fieldset className="mt-6 min-w-0 sm:mt-8">
          <legend className="sr-only">Pick your route</legend>
          <div className="ee-no-bar -mx-5 flex gap-2.5 overflow-x-auto px-5 py-1 sm:mx-0 sm:grid sm:gap-3 sm:overflow-visible sm:p-0">
            {routes.map((route) => {
              const badge = seatBadge(route.seatsLeft, 'light');
              const { from, place, detail } = routeParts(route.name);
              return (
                <label
                  key={route.id}
                  className="group relative flex shrink-0 cursor-pointer items-center rounded-full border border-[#E4E2DC] bg-white px-4 py-2.5 transition hover:border-[#2FA6DE]/60 has-[:checked]:border-[#F4B400] has-[:checked]:bg-[#FFF6DB] has-[:checked]:ring-1 has-[:checked]:ring-[#F4B400]/45 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[#101418] sm:gap-4 sm:rounded-2xl sm:px-5 sm:py-4"
                >
                  <input
                    type="radio"
                    name={group}
                    value={route.id}
                    checked={route.id === picked.id}
                    onChange={() => setPickedId(route.id)}
                    className="sr-only"
                  />
                  <span
                    aria-hidden="true"
                    className="hidden h-5 w-5 shrink-0 rounded-full border-2 border-[#E4E2DC] bg-white transition group-has-[:checked]:border-[6px] group-has-[:checked]:border-[#F4B400] sm:block"
                  />
                  <span className="min-w-0 sm:flex-1">
                    <span className="block whitespace-nowrap text-[14.5px] font-semibold text-[#56606B] group-has-[:checked]:text-[#101418] sm:whitespace-normal sm:text-[15.5px]">
                      {from && (
                        <span className="max-sm:sr-only">
                          {from} <Icon name="arrow-right" size={14} className="mx-0.5 inline text-[#2FA6DE]" />
                          <span className="sr-only">to</span>{' '}
                        </span>
                      )}
                      {place}
                      {detail && <span className="font-normal text-[#56606B] max-sm:text-[13px]"> · {detail}</span>}
                    </span>
                    <span className="mt-0.5 block max-sm:sr-only">
                      <span className="ee-mono text-[18px] font-semibold text-[#101418]">{formatPkr(route.price)}</span>
                      <span className="ml-1.5 text-[13.5px] text-[#56606B]">/ mo</span>
                    </span>
                  </span>
                  {badge && (
                    <span className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[12.5px] font-medium max-sm:sr-only ${badge.tone}`}>
                      {badge.text}
                    </span>
                  )}
                </label>
              );
            })}
          </div>
        </fieldset>
      </div>
      <FareSummaryCard route={picked} />
    </div>
  );
}

/** Up to four times, then "+N more", so a long list doesn't swamp the card. */
function TimeRow({ label, values }: { label: string; values: string[] }) {
  const shown = values.slice(0, 4);
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 rounded-xl border border-[#D6ECF8] bg-[#EAF6FD]/60 px-3.5 py-2.5">
      <p className="text-[13.5px] font-medium text-[#1F6F99]">{label}</p>
      <p className="ee-mono text-[13px] font-medium leading-6 text-[#101418]">
        {shown.map(formatTime12).join(' · ')}
        {values.length > shown.length && <span className="text-[#56606B]"> · +{values.length - shown.length} more</span>}
      </p>
    </div>
  );
}

/** Clean flat Fare Summary Card topped with the 4-color brand stripe. */
function FareSummaryCard({ route }: { route: LiveRoute }) {
  const full = route.seatsLeft === 0;
  const times = route.times;
  const { from, place, detail } = routeParts(route.name);
  const badge = seatBadge(route.seatsLeft, 'light');

  return (
    <section
      aria-label="Fare Summary"
      className="overflow-hidden rounded-2xl border border-[#E4E2DC] bg-white shadow-[0_18px_46px_-24px_rgba(16,20,24,0.16)] lg:sticky lg:top-28"
    >
      <BrandStripe className="rounded-none" />
      <div className="p-5 sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="ee-mono text-[11.5px] font-semibold uppercase tracking-[0.08em] text-[#8A6200]">Fare Summary</p>
            <p className="mt-1 text-[16.5px] font-semibold leading-snug text-[#101418]">
              {from && (
                <>
                  {from} <Icon name="arrow-right" size={14} className="mx-0.5 inline text-[#2FA6DE]" />{' '}
                </>
              )}
              {place}
              {detail && <span className="font-normal text-[#56606B]"> · {detail}</span>}
            </p>
          </div>
          {badge && (
            <span className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[12px] font-medium sm:hidden ${badge.tone}`}>
              {badge.text}
            </span>
          )}
        </div>

        {times && (times.pickup.length > 0 || times.back.length > 0) && (
          <div className="mt-4 space-y-2">
            {times.pickup.length > 0 && <TimeRow label="Morning pickups" values={times.pickup} />}
            {times.back.length > 0 && <TimeRow label="Return trips" values={times.back} />}
          </div>
        )}

        <dl className="ee-mono mt-5 border-t border-[#E4E2DC] pt-4 text-[13.5px]" aria-live="polite">
          <div className="flex items-baseline justify-between gap-4">
            <dt className="font-sans text-[14.5px] font-semibold text-[#101418]">Monthly fare</dt>
            <dd className="whitespace-nowrap text-[24px] font-bold tracking-tight text-[#101418]">
              {formatPkr(route.price)}
              <span className="ml-1 font-sans text-[13px] font-normal text-[#56606B]">/ mo</span>
            </dd>
          </div>
        </dl>

        <p className="mt-2.5 text-[13px] leading-5 text-[#56606B]">
          No reservation fee and nothing to pay at sign-up. You ride first, then pay every month on the date you started.
        </p>

        <div className="mt-5 grid gap-2" data-page-cta>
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
            className="ee-btn min-h-10 w-full text-[14px] font-medium text-[#56606B] underline-offset-4 transition hover:text-[#101418] hover:underline"
          >
            <Icon name="whatsapp" size={16} className="text-[#1E9B47]" />
            {times ? 'Ask about my stop' : 'Ask about pickup times'}
          </a>
        </div>
      </div>
    </section>
  );
}
