'use client';

import Link from 'next/link';
import { useId, useState, type ReactNode } from 'react';
import { Emblem } from '@/components/brand/logo';
import Icon from '@/components/ui/icons';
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

/** Rotating brand dot colors for the boarding-tag route pills. */
const TAG_DOTS = ['bg-[#F4B400]', 'bg-[#2FA6DE]', 'bg-[#1F6F99]', 'bg-[#8FD0F2]', 'bg-[#1E9B47]', 'bg-[#A4583C]'] as const;

const INCLUDED = ['Fixed seat', 'Live GPS', 'Named driver', 'Digital receipts'] as const;

/**
 * Mockup A3 Transparent Pricing:
 * Editorial giant flat-fare centerpiece + color-coded boarding-tag route pills
 * on the left, paired with a slightly tilted die-cut physical Eagles Elite
 * Boarding Pass on a soft sky stage on the right.
 */
export default function FaresBoard({ routes, heading }: { routes: LiveRoute[]; heading: ReactNode }) {
  const [pickedId, setPickedId] = useState(routes[0]?.id);
  const group = useId();
  const picked = routes.find((route) => route.id === pickedId) ?? routes[0];
  if (!picked) return null;

  const flatFare = routes.length > 1 && routes.every((r) => r.price === routes[0].price);

  return (
    <div className="grid gap-10 lg:grid-cols-[1.08fr_0.92fr] lg:items-center lg:gap-12">
      {/* Left: Editorial Flat-Fare Centerpiece + Boarding-Tag Route Pills */}
      <div className="min-w-0">
        {heading}

        {/* Giant editorial monthly price readout */}
        <div className="mt-5 flex flex-wrap items-center gap-x-3.5 gap-y-2">
          <p className="ee-mono text-[2.4rem] font-extrabold leading-none tracking-tight text-[#101418] sm:text-[2.85rem]">
            {formatPkr(picked.price)}
            <span className="ml-1.5 font-sans text-[15px] font-medium text-[#56606B]">/ month</span>
          </p>
          <span className="rounded-full border border-[#F4B400]/45 bg-[#FFF6DB] px-3 py-1 text-[12.5px] font-semibold text-[#8A6200]">
            Zero signup fee · Ride first
          </span>
        </div>

        {/* Boarding-tag route selector pills */}
        <fieldset className="mt-6 min-w-0">
          <legend className="sr-only">Pick your route</legend>
          <div className="flex flex-wrap gap-2.5">
            {routes.map((route, i) => {
              const badge = seatBadge(route.seatsLeft, 'light');
              const { from, place, detail } = routeParts(route.name);
              const active = route.id === picked.id;
              return (
                <label
                  key={route.id}
                  className={`group relative inline-flex cursor-pointer flex-wrap items-center gap-2 rounded-full border px-4 py-2.5 text-[14px] font-semibold transition has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[#101418] ${
                    active
                      ? 'border-[#101418] bg-[#101418] text-white shadow-[0_10px_24px_-12px_rgba(16,20,24,0.45)]'
                      : 'border-[#E4E2DC] bg-white text-[#101418] hover:border-[#2FA6DE] hover:bg-[#EAF6FD]/50'
                  }`}
                >
                  <input
                    type="radio"
                    name={group}
                    value={route.id}
                    checked={active}
                    onChange={() => setPickedId(route.id)}
                    className="sr-only"
                  />
                  <span
                    aria-hidden="true"
                    className={`h-2.5 w-2.5 shrink-0 rounded-full ${active ? 'bg-[#F4B400]' : TAG_DOTS[i % TAG_DOTS.length]}`}
                  />
                  <span>
                    {from && (
                      <span className={active ? 'text-zinc-300' : 'text-[#56606B]'}>
                        {from} →{' '}
                      </span>
                    )}
                    <span>{place}</span>
                    {detail && (
                      <span className={`font-normal ${active ? 'text-zinc-300' : 'text-[#56606B]'}`}>
                        {' '}· {detail}
                      </span>
                    )}
                  </span>
                  <span className={flatFare ? 'sr-only' : `ee-mono text-[12.5px] font-semibold ${active ? 'text-[#F4B400]' : 'text-[#56606B]'}`}>
                    {formatPkr(route.price)}
                  </span>
                  {badge && (
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                        active ? 'border-white/20 bg-white/10 text-[#F4B400]' : badge.tone
                      }`}
                    >
                      {badge.text}
                    </span>
                  )}
                </label>
              );
            })}
          </div>
        </fieldset>

        {/* Clean 4-item inclusions strip */}
        <ul className="mt-7 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-[#E4E2DC] pt-5 text-[13.5px] font-medium text-[#101418]">
          {INCLUDED.map((item) => (
            <li key={item} className="flex items-center gap-1.5">
              <Icon name="check" size={15} strokeWidth={2.6} className="shrink-0 text-[#1E9B47]" />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </div>

      {/* Right: Soft Sky Stage + Die-Cut Physical Eagles Elite Boarding Pass */}
      <BoardingPassCard route={picked} />
    </div>
  );
}

function ShiftBlock({ label, values }: { label: string; values: string[] }) {
  const shown = values.slice(0, 4);
  return (
    <div className="rounded-xl border border-[#D6ECF8] bg-[#EAF6FD]/75 px-3.5 py-2.5">
      <p className="ee-mono text-[10.5px] font-bold uppercase tracking-[0.08em] text-[#1F6F99]">{label}</p>
      <p className="ee-mono mt-1 text-[13px] font-semibold leading-5 text-[#101418]">
        {shown.map(formatTime12).join(' · ')}
        {values.length > shown.length && <span className="text-[#56606B]"> · +{values.length - shown.length}</span>}
      </p>
    </div>
  );
}

/** Tactile physical Eagles Elite Boarding Pass with vertical 4-color spine & die-cut notches. */
function BoardingPassCard({ route }: { route: LiveRoute }) {
  const full = route.seatsLeft === 0;
  const times = route.times;
  const { from, place, detail } = routeParts(route.name);
  const badge = seatBadge(route.seatsLeft, 'light');
  const hasTimes = Boolean(times && (times.pickup.length > 0 || times.back.length > 0));

  return (
    <div className="relative overflow-hidden rounded-3xl border border-[#D6ECF8] bg-[#EAF6FD] p-5 sm:p-8 lg:sticky lg:top-28">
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
                <span className="ee-mono text-[11.5px] font-bold uppercase tracking-[0.09em] text-[#101418]">
                  Eagles Elite Pass
                </span>
              </div>
              {badge ? (
                <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide ${badge.tone}`}>
                  {badge.text}
                </span>
              ) : (
                <span className="rounded-full border border-[#1E9B47]/25 bg-[#E8F6EC] px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-[#15703A]">
                  Seats open
                </span>
              )}
            </div>

            <p className="mt-4 text-[15.5px] font-extrabold leading-snug tracking-tight text-[#101418] sm:text-[16.5px]">
              <span className="text-[#56606B]">{from ?? 'Islamabad · Rwp · Wah'}</span>{' '}
              <Icon name="arrow-right" size={14} className="mx-0.5 inline text-[#2FA6DE]" />{' '}
              <span>{place}</span>
              {detail && <span className="font-semibold text-[#56606B]"> ({detail})</span>}
            </p>

            {hasTimes ? (
              <div className="mt-4 grid gap-2 sm:grid-cols-2">
                {times!.pickup.length > 0 && <ShiftBlock label="Morning" values={times!.pickup} />}
                {times!.back.length > 0 && <ShiftBlock label="Return" values={times!.back} />}
              </div>
            ) : (
              <div className="mt-4 grid gap-2 sm:grid-cols-2">
                <div className="rounded-xl border border-[#D6ECF8] bg-[#EAF6FD]/75 px-3.5 py-2.5">
                  <p className="ee-mono text-[10.5px] font-bold uppercase tracking-[0.08em] text-[#1F6F99]">Morning &amp; Return</p>
                  <p className="mt-0.5 text-[12.5px] font-semibold text-[#101418]">Multiple daily shifts</p>
                </div>
                <div className="rounded-xl border border-[#D6ECF8] bg-[#EAF6FD]/75 px-3.5 py-2.5">
                  <p className="ee-mono text-[10.5px] font-bold uppercase tracking-[0.08em] text-[#1F6F99]">Boarding</p>
                  <p className="mt-0.5 text-[12.5px] font-semibold text-[#101418]">Door-to-campus GPS</p>
                </div>
              </div>
            )}
          </div>

          {/* Die-cut perforated tear line */}
          <div className="ee-pass-tear border-t border-dashed border-[#D5D2CA]" />

          {/* Bottom stub of pass */}
          <div className="p-5 pt-5 sm:p-6 sm:pt-5">
            <dl className="ee-mono" aria-live="polite">
              <dt className="text-[10.5px] font-bold uppercase tracking-[0.09em] text-[#56606B]">Flat monthly fare</dt>
              <dd className="mt-0.5 text-[26px] font-extrabold leading-tight tracking-tight text-[#101418]">
                {formatPkr(route.price)}
                <span className="ml-1 font-sans text-[13.5px] font-medium text-[#56606B]">/ mo</span>
              </dd>
            </dl>
            <p className="mt-1.5 text-[12.5px] leading-5 text-[#56606B]">
              No reservation fee and nothing to pay at sign-up. You ride first, then pay every month on the date you started.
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
                className="ee-btn min-h-9 w-full text-[13.5px] font-medium text-[#56606B] underline-offset-4 transition hover:text-[#101418] hover:underline"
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
