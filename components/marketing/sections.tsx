import Link from 'next/link';
import Icon, { type IconName } from '@/components/ui/icons';
import RideCard from '@/components/marketing/ride-card';
import Landscape from '@/components/marketing/landscape';
import SignupCta from '@/components/marketing/signup-cta';
import { BRAND, CONTACTS } from '@/lib/brand';
import { EXPECTED_REVIEW_HOURS, formatPkr, RESERVE_FEE } from '@/lib/onboarding/pricing';
import { campusSummary } from '@/lib/public/campus-routes';
import type { LiveRoute } from '@/lib/public/landing-data';
import { institutionLogo, institutionShortName, slugify } from '@/lib/public/institutions';

/** Shared Brand Landscape sections for the home page and campus pages. */

const REGISTRATION = BRAND.registration.replace('SECP Registered · ', '');

const STEPS: { title: string; body: string; extra?: string }[] = [
  { title: 'Create account', body: 'Google in one tap, or your email.' },
  { title: 'Pick route & stop', body: 'Your campus and nearest stop.' },
  { title: 'Upload CNIC photos', body: 'Yours and your guardian’s.' },
  { title: 'Seat confirmed', body: `Usually in ${EXPECTED_REVIEW_HOURS} business hours.`, extra: `${formatPkr(RESERVE_FEE)} reserves your seat.` },
];

const TRUST: { icon: IconName; title: string; tone: string }[] = [
  { icon: 'shield', title: 'SECP registered', tone: 'text-[#1F6F99]' },
  { icon: 'calendar', title: 'Your own times each day', tone: 'text-[#15703A]' },
  { icon: 'receipt', title: 'Fees and receipts in the app', tone: 'text-[#8A6200]' },
  { icon: 'whatsapp', title: 'The office on WhatsApp', tone: 'text-[#A4583C]' },
];

const PARENT_FACTS = ['Guardian’s number on file', 'Fee receipts in the app', `SECP registered, ${REGISTRATION}`];

function monogram(name: string) {
  const words = name.split(/[\s-]+/).filter(Boolean);
  if (words.length === 1) return words[0].slice(0, 4).toUpperCase();
  if (/^[A-Z]{2,}$/.test(words[0])) return words[0].slice(0, 4);
  return words.slice(0, 2).map((w) => w[0].toUpperCase()).join('');
}

export function Eyebrow({ children, id, as: Tag = 'p', tone = 'light' }: { children: string; id?: string; as?: 'p' | 'h2'; tone?: 'dark' | 'light' }) {
  return (
    <Tag id={id} className={`text-[14.5px] font-semibold ${tone === 'dark' ? 'text-[#F4B400]' : 'text-[#8A6200]'}`}>
      {children}
    </Tag>
  );
}

export function SectionHeading({ eyebrow, title, body, id, tone = 'light' }: { eyebrow?: string; title: string; body?: string; id?: string; tone?: 'dark' | 'light' }) {
  const dark = tone === 'dark';
  return (
    <div className="ee-reveal max-w-2xl">
      {eyebrow && <Eyebrow tone={tone}>{eyebrow}</Eyebrow>}
      <h2 id={id} className={`ee-display text-balance text-[1.95rem] !leading-[1.1] sm:text-[2.5rem] ${eyebrow ? 'mt-2.5' : ''} ${dark ? 'text-white' : 'text-[#101418]'}`}>
        {title}
      </h2>
      {body && <p className={`mt-3.5 text-pretty text-[16px] leading-7 sm:text-[16.5px] ${dark ? 'text-zinc-300' : 'text-[#56606B]'}`}>{body}</p>}
    </div>
  );
}

/** Four plain facts under the hero: a 2 × 2 grid on phones, one line on wide screens. */
export function TrustStrip({ className = '' }: { className?: string }) {
  return (
    <section aria-label="Why riders and parents trust us" className={`px-5 pt-7 sm:px-8 sm:pt-9 ${className}`}>
      <div className="mx-auto max-w-6xl">
        <ul className="grid grid-cols-2 gap-x-4 gap-y-3 sm:flex sm:flex-wrap sm:justify-between sm:gap-x-6">
          {TRUST.map((item) => (
            <li key={item.title} className="flex items-center gap-2.5 text-[14px] font-medium leading-5 text-[#101418] sm:text-[15px]">
              <Icon name={item.icon} size={19} className={`shrink-0 ${item.tone}`} />
              <span>{item.title}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/** The campuses: one list on phones, a row of cards on wide screens. */
export function CampusCards({
  id,
  institutions,
  routes,
  title,
  exclude,
  className = '',
}: {
  id?: string;
  institutions: string[];
  routes: LiveRoute[];
  title: string;
  exclude?: string;
  className?: string;
}) {
  const list = institutions.filter((name) => name !== exclude);
  if (!list.length) return null;
  return (
    <section id={id} aria-labelledby="campuses-title" className={`relative scroll-mt-24 overflow-hidden px-5 pb-6 sm:px-8 sm:pb-10 ${className}`}>
      <div className="relative mx-auto max-w-6xl">
        <h2 id="campuses-title" className="ee-display text-balance text-[1.6rem] !leading-[1.15] text-[#101418] sm:text-[2rem]">{title}</h2>
        <ul
          className={`relative z-10 mt-5 max-lg:overflow-hidden max-lg:rounded-2xl max-lg:border max-lg:border-[#E4E2DC] max-lg:bg-white lg:mt-7 lg:grid lg:gap-4 ${
            list.length >= 5 ? 'lg:grid-cols-5' : 'lg:grid-cols-4'
          }`}
        >
          {list.map((name) => {
            const logo = institutionLogo(name);
            const short = institutionShortName(name);
            return (
              <li key={name} className="group flex flex-col items-center max-lg:border-b max-lg:border-[#E4E2DC] max-lg:last:border-b-0">
                <Link
                  href={`/campus/${slugify(name)}`}
                  className="flex h-full w-full items-center gap-3.5 px-4 py-3 transition-[border-color,background-color,transform,box-shadow] duration-200 ease-[var(--ease)] hover:bg-[#FBFAF6] max-lg:focus-visible:outline-offset-[-2px] lg:flex-col lg:rounded-2xl lg:border lg:border-[#E4E2DC] lg:bg-white lg:px-3 lg:py-6 lg:text-center lg:hover:-translate-y-0.5 lg:hover:border-[#CFCBC0] lg:hover:bg-white lg:hover:shadow-[0_20px_40px_-28px_rgba(16,20,24,0.35)]"
                >
                  <span className="grid h-11 w-11 shrink-0 place-items-center lg:h-16 lg:w-16">
                    {logo ? (
                      // eslint-disable-next-line @next/next/no-img-element -- small, already sized file
                      <img src={logo} alt="" width={64} height={64} loading="lazy" decoding="async" className="h-full w-full object-contain" />
                    ) : (
                      <span aria-hidden="true" className={`grid h-full w-full place-items-center rounded-full bg-[#EAF6FD] font-bold text-[#1F6F99] ${monogram(short).length > 3 ? 'text-[11px]' : 'text-[14px]'}`}>
                        {monogram(short)}
                      </span>
                    )}
                  </span>
                  <span className="min-w-0 flex-1 lg:flex-initial">
                    <span className="block text-[16px] font-semibold leading-6 text-[#101418]">{short}</span>
                    <span className="block text-[13.5px] leading-5 text-[#56606B]">{campusSummary(name, routes)}</span>
                  </span>
                  <Icon name="arrow-right" size={17} className="shrink-0 text-[#1F6F99] lg:hidden" />
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}

/** Pale sky fading into the page: the steps, then parents and the office. */
export function JoinAndParents({ stepsId = 'how-it-works', parentsId = 'parents' }: { stepsId?: string; parentsId?: string }) {
  return (
    <div className="relative isolate overflow-hidden bg-gradient-to-b from-[#EAF6FD] to-[#FBFAF6] px-5 pb-8 pt-16 text-[#101418] sm:px-8 sm:pb-12 sm:pt-24">
      <div className="mx-auto max-w-6xl">
        <HowItWorks id={stepsId} />
        <ParentsSection id={parentsId} />
      </div>
    </div>
  );
}

function HowItWorks({ id }: { id: string }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-24">
      <SectionHeading id={`${id}-title`} title="Four stops to your first ride" />
      {/* One line through four stops: down the side on phones, across on wide screens. */}
      <ol className="mt-9 grid lg:mt-12 lg:grid-cols-4">
        {STEPS.map((step, i) => {
          const last = i === STEPS.length - 1;
          return (
            <li key={step.title} className="relative flex gap-4 pb-8 last:pb-0 lg:flex-col lg:gap-5 lg:pb-0 lg:pr-8">
              {!last && <span aria-hidden="true" className="absolute bottom-0 left-[17.5px] top-9 w-px bg-[#1F6F99]/25 lg:bottom-auto lg:left-9 lg:right-0 lg:top-[17.5px] lg:h-px lg:w-auto" />}
              <span
                aria-hidden="true"
                className={`relative grid h-9 w-9 shrink-0 place-items-center rounded-full border text-[15px] font-semibold tabular-nums ${last ? 'border-[#15803D] bg-[#15803D] text-white' : 'border-[#1F6F99]/25 bg-white text-[#101418]'}`}
              >
                {last ? <Icon name="check" size={17} strokeWidth={2.4} /> : i + 1}
              </span>
              <div className="max-lg:pt-1">
                <h3 className="text-[17px] font-semibold leading-6 tracking-[-0.018em] text-[#101418]">{step.title}</h3>
                <p className="mt-1 text-[15px] leading-[1.5] text-[#56606B]">{step.body}</p>
                {step.extra && <p className="text-[15px] font-medium leading-[1.5] text-[#15703A]">{step.extra}</p>}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function ParentsSection({ id }: { id: string }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="mt-20 grid scroll-mt-24 gap-10 lg:mt-28 lg:grid-cols-2 lg:items-center lg:gap-14">
      <div>
        <Eyebrow>For parents</Eyebrow>
        <h2 id={`${id}-title`} className="ee-display mt-2.5 text-balance text-[1.7rem] !leading-[1.15] text-[#101418] sm:text-[2rem]">
          Know their stop. Know their times.
        </h2>

        {/* The next ride from the student's app, with sample times. */}
        <figure className="mt-6 max-w-[30rem]">
          <RideCard />
          <p className="mt-4 flex items-start gap-2 text-[14.5px] leading-5 text-[#56606B]">
            <Icon name="calendar" size={17} className="mt-px shrink-0 text-[#15703A]" />
            <span>Not going one day? They press “Not coming” and the office sees it.</span>
          </p>
          <figcaption className="mt-2 pl-[25px] text-[13px] text-[#56606B]">Example from the student’s app.</figcaption>
        </figure>

        <ul className="mt-5 flex flex-wrap gap-x-5 gap-y-2">
          {PARENT_FACTS.map((fact) => (
            <li key={fact} className="flex items-center gap-1.5 text-[14px] font-medium text-[#101418]">
              <Icon name="check" size={15} strokeWidth={2.6} className="shrink-0 text-[#15703A]" /> {fact}
            </li>
          ))}
        </ul>
      </div>

      <div className="overflow-hidden rounded-[20px] border border-[#E4E2DC] bg-white shadow-[0_1px_2px_rgba(16,20,24,0.04),0_32px_64px_-40px_rgba(16,20,24,0.24)]">
        <div className="px-5 pb-3 pt-5 sm:px-7 sm:pb-4 sm:pt-7">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h3 className="text-[1.3rem] font-bold leading-tight tracking-[-0.025em] text-[#101418] sm:text-[1.4rem]">Talk to us directly</h3>
              <p className="mt-1.5 text-[14.5px] leading-5 text-[#56606B]">Call or message us about safety, routes or fees.</p>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={BRAND.emblemSrc} alt="" width={48} height={48} className="h-12 w-12 shrink-0" />
          </div>
          <ul className="mt-5 divide-y divide-[#E4E2DC] border-y border-[#E4E2DC]">
            {CONTACTS.map((contact) => (
              <li key={contact.e164} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 py-4">
                <p className="text-[15.5px]">
                  <span className="font-semibold text-[#101418]">{contact.name}</span>
                  <span className="block text-[14px] tabular-nums text-[#56606B]">{contact.display}</span>
                </p>
                <div className="flex flex-wrap gap-2">
                  <a href={`tel:+${contact.e164}`} aria-label={`Call ${contact.name}`} className="ee-btn ee-btn-ink-outline min-h-11 bg-white px-4 text-[14px]">
                    <Icon name="phone" size={15} /> Call
                  </a>
                  <a
                    href={`https://wa.me/${contact.e164}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`WhatsApp ${contact.name}`}
                    className="ee-btn ee-btn-whatsapp min-h-11 px-4 text-[14px]"
                  >
                    <Icon name="whatsapp" size={18} /> WhatsApp
                  </a>
                </div>
              </li>
            ))}
          </ul>
          <a
            href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(BRAND.address)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="group mt-2 flex min-h-11 py-2 sm:py-0 flex-wrap items-center justify-between gap-x-4 gap-y-1 text-[14px]"
          >
            <span className="flex items-center gap-2 text-[#56606B]">
              <Icon name="pin" size={17} className="shrink-0 text-[#A4583C]" />
              <span>
                <span className="sr-only">Visit our office: </span>
                {BRAND.address.replace(', Pakistan', '')}
              </span>
            </span>
            <span className="inline-flex items-center gap-1 pl-[25px] font-semibold text-[#1F6F99] underline-offset-4 group-hover:underline sm:pl-0">
              Open in Maps <Icon name="arrow-right" size={14} />
            </span>
          </a>
        </div>
      </div>
    </section>
  );
}

export function FinalCta({ title = 'Reserve your seat for this semester.', fare }: { title?: string; fare: string | null }) {
  return (
    <section aria-labelledby="final-title" className="px-5 py-12 sm:px-8 sm:py-16">
      <div className="relative mx-auto max-w-6xl ee-night overflow-hidden rounded-3xl bg-[#101418] text-white">
        <div className="relative z-10 flex flex-col gap-6 p-6 pb-28 sm:p-10 sm:pb-36 lg:flex-row lg:items-center lg:justify-between lg:gap-10">
          <div>
            <h2 id="final-title" className="ee-display text-balance text-[1.7rem] !leading-[1.12] text-white sm:text-[2.2rem]">
              {title}
            </h2>
            <p className="mt-2 text-[15.5px] leading-6 text-zinc-300">
              {fare && <span className="font-semibold text-[#F4B400]">{fare}. </span>}
              Sign-up takes about five minutes.
            </p>
          </div>
          <SignupCta />
        </div>
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-0">
          <Landscape tone="dark" />
        </div>
      </div>
    </section>
  );
}
