import Link from 'next/link';
import Icon, { type IconName } from '@/components/ui/icons';
import Landscape from '@/components/marketing/landscape';
import SignupCta from '@/components/marketing/signup-cta';
import { BRAND, CONTACTS } from '@/lib/brand';
import { EXPECTED_REVIEW_HOURS } from '@/lib/onboarding/pricing';
import { campusSummary } from '@/lib/public/campus-routes';
import type { LiveRoute } from '@/lib/public/landing-data';
import { institutionLogo, institutionShortName, slugify } from '@/lib/public/institutions';

/** Shared Brand Landscape sections for the home page and campus pages. */

const REGISTRATION = BRAND.registration.replace('SECP Registered · ', '');

const STEPS = [
  { title: 'Create account', body: 'With Google in one tap, or your email.' },
  { title: 'Pick route & stop', body: 'Your campus and nearest stop.' },
  { title: 'Upload CNIC photos', body: 'Yours and your father’s or guardian’s, from your phone.' },
  { title: 'Seat confirmed', body: `Usually within ${EXPECTED_REVIEW_HOURS} business hours. Ride first, then pay each month.` },
];

/** Rotating tinted icon chips drawn strictly from the Eagles Elite seal palette. */
const CHIP_TONES = [
  'bg-[#EAF6FD] text-[#1F6F99]',
  'bg-[#E8F6EC] text-[#15703A]',
  'bg-[#FFF6DB] text-[#8A6200]',
  'bg-[#F7EDE7] text-[#A4583C]',
] as const;

const TRUST: { icon: IconName; title: string; dot: string }[] = [
  { icon: 'shield', title: 'SECP registered', dot: 'bg-[#2FA6DE]' },
  { icon: 'user', title: 'Driver named in advance', dot: 'bg-[#1E9B47]' },
  { icon: 'clipboard', title: 'Boarding logged every trip', dot: 'bg-[#F4B400]' },
  { icon: 'gps', title: 'Live GPS on every route', dot: 'bg-[#A4583C]' },
];

const PARENT_FACTS: { icon: IconName; title: string; body: string }[] = [
  { icon: 'phone', title: 'Guardian number on file', body: 'the office can always reach you' },
  { icon: 'clipboard', title: 'Boarding attendance', body: 'the driver marks each rider as they get on' },
  { icon: 'receipt', title: 'Digital fee receipts', body: 'fees and payments stay in the rider’s dashboard' },
  { icon: 'shield', title: 'A registered company', body: `${REGISTRATION}, with an office you can visit` },
];

function monogram(name: string) {
  const words = name.split(/[\s-]+/).filter(Boolean);
  if (words.length === 1) return words[0].slice(0, 4).toUpperCase();
  if (/^[A-Z]{2,}$/.test(words[0])) return words[0].slice(0, 4);
  return words.slice(0, 2).map((w) => w[0].toUpperCase()).join('');
}

export function Eyebrow({ children, id, as: Tag = 'p', tone = 'light' }: { children: string; id?: string; as?: 'p' | 'h2'; tone?: 'dark' | 'light' }) {
  return (
    <Tag id={id} className={`ee-mono text-[12.5px] font-semibold uppercase tracking-[0.08em] ${tone === 'dark' ? 'text-[#F4B400]' : 'text-[#8A6200]'}`}>
      {children}
    </Tag>
  );
}

export function SectionHeading({ eyebrow, title, body, id, tone = 'light' }: { eyebrow?: string; title: string; body?: string; id?: string; tone?: 'dark' | 'light' }) {
  const dark = tone === 'dark';
  return (
    <div className="ee-reveal max-w-2xl">
      {eyebrow && <Eyebrow tone={tone}>{eyebrow}</Eyebrow>}
      <h2 id={id} className={`ee-display text-balance text-[1.95rem] leading-[1.12] tracking-tight sm:text-[2.4rem] ${eyebrow ? 'mt-2.5' : ''} ${dark ? 'text-white' : 'text-[#101418]'}`}>
        {title}
      </h2>
      {body && <p className={`mt-3.5 text-[16px] leading-7 sm:text-[16.5px] ${dark ? 'text-zinc-300' : 'text-[#56606B]'}`}>{body}</p>}
    </div>
  );
}

/** Clean floating pill trust bar (Mockup A3 top bar). */
export function TrustStrip({ className = '' }: { className?: string }) {
  return (
    <section aria-label="Why riders and parents trust us" className={`px-5 pt-7 sm:px-8 sm:pt-9 ${className}`}>
      <div className="mx-auto flex max-w-6xl justify-center">
        <ul className="inline-flex flex-wrap items-center justify-center gap-x-5 gap-y-2 rounded-2xl border border-[#E4E2DC] bg-white/95 px-5 py-2.5 shadow-[0_8px_24px_-18px_rgba(16,20,24,0.16)] sm:rounded-full">
          {TRUST.map((item, i) => (
            <li key={item.title} className="flex items-center gap-2 text-[13px] font-medium text-[#101418] sm:text-[13.5px]">
              {i > 0 && <span aria-hidden="true" className="hidden h-1 w-1 rounded-full bg-[#D5D2CA] sm:inline-block" />}
              <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full ${item.dot}`} />
              <span>{item.title}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/**
 * Connected Campus Transit Line (Mockup A3):
 * Real university logo cards suspended above a curved gold-to-river-blue rail
 * with glowing circular station nodes beneath each campus.
 */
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
    <section id={id} aria-labelledby="campuses-title" className={`relative scroll-mt-24 overflow-hidden px-5 pb-8 sm:px-8 sm:pb-12 ${className}`}>
      <div className="relative mx-auto max-w-6xl">
        <Eyebrow as="h2" id="campuses-title">{title}</Eyebrow>
        <ul className={`relative z-10 mt-5 grid gap-3.5 sm:grid-cols-2 lg:gap-4 ${list.length >= 5 ? 'lg:grid-cols-5' : 'lg:grid-cols-4'}`}>
          {list.map((name, idx) => {
            const logo = institutionLogo(name);
            const short = institutionShortName(name);
            const isLead = idx === 0 && !exclude;
            return (
              <li key={name} className="group flex flex-col items-center">
                <Link
                  href={`/campus/${slugify(name)}`}
                  className={`relative flex h-full w-full items-center gap-3.5 rounded-2xl border bg-white p-4 transition duration-200 hover:-translate-y-1 hover:border-[#F4B400] hover:shadow-[0_18px_36px_-20px_rgba(16,20,24,0.22)] lg:flex-col lg:items-center lg:gap-3 lg:px-4 lg:py-5 lg:text-center ${
                    isLead
                      ? 'border-[#F4B400] shadow-[0_14px_32px_-20px_rgba(244,180,0,0.45)] ring-1 ring-[#F4B400]/35'
                      : 'border-[#E4E2DC] shadow-[0_8px_24px_-18px_rgba(16,20,24,0.12)]'
                  }`}
                >
                  {isLead && (
                    <span className="ee-mono hidden rounded-full bg-[#FFF6DB] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.08em] text-[#8A6200] lg:inline-block">
                      Featured corridor
                    </span>
                  )}
                  {logo ? (
                    <span className="grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-2xl border border-[#E4E2DC] bg-[#FBFAF6] p-1.5 transition group-hover:scale-105">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={logo} alt="" width={44} height={44} className="h-full w-full object-contain" />
                    </span>
                  ) : (
                    <span
                      aria-hidden="true"
                      className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl border border-[#D6ECF8] bg-[#EAF6FD] font-bold text-[#1F6F99]"
                    >
                      <span className={monogram(short).length > 3 ? 'text-[11px]' : 'text-[14px]'}>{monogram(short)}</span>
                    </span>
                  )}
                  <span className="min-w-0 flex-1 lg:flex-initial">
                    <span className="block text-[15.5px] font-bold leading-5 text-[#101418]">{short}</span>
                    <span className="mt-1.5 inline-flex items-center gap-1.5 rounded-full bg-[#FBFAF6] px-2.5 py-0.5 text-[12px] font-medium text-[#56606B] ring-1 ring-[#E4E2DC] transition group-hover:bg-[#EAF6FD] group-hover:text-[#1F6F99] group-hover:ring-[#8FD0F2]">
                      <span>{campusSummary(name, routes)}</span>
                      <Icon name="arrow-right" size={13} className="shrink-0 transition group-hover:translate-x-0.5" />
                    </span>
                  </span>
                </Link>

                {/* Desktop station node sitting directly on the curved transit rail */}
                <span
                  aria-hidden="true"
                  className={`mt-4 hidden h-4 w-4 rounded-full border-[3px] border-white transition duration-200 lg:block ${
                    isLead
                      ? 'bg-[#F4B400] shadow-[0_0_0_5px_rgba(244,180,0,0.22)]'
                      : 'bg-[#2FA6DE] shadow-[0_0_0_4px_rgba(47,166,222,0.16)] group-hover:scale-110 group-hover:bg-[#F4B400] group-hover:shadow-[0_0_0_5px_rgba(244,180,0,0.25)]'
                  }`}
                />
              </li>
            );
          })}
        </ul>

        {/* Curved gold-to-river-blue Campus Transit Line (desktop only, aligned behind station nodes) */}
        <svg
          viewBox="0 0 1200 68"
          preserveAspectRatio="none"
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-1.5 left-1/2 hidden h-16 w-[108%] -translate-x-1/2 lg:block"
        >
          <defs>
            <linearGradient id="ee-transit-rail" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#F4B400" />
              <stop offset="28%" stopColor="#F4B400" />
              <stop offset="56%" stopColor="#1E9B47" />
              <stop offset="100%" stopColor="#2FA6DE" />
            </linearGradient>
          </defs>
          <path
            d="M 0 10 Q 95 54, 240 54 L 960 54 Q 1105 54, 1200 10"
            fill="none"
            stroke="url(#ee-transit-rail)"
            strokeWidth="4.5"
            strokeLinecap="round"
            opacity="0.9"
          />
        </svg>
      </div>
    </section>
  );
}

/** Soft sky-tinted band uniting onboarding steps and parent reassurance. */
export function JoinAndParents({ stepsId = 'how-it-works', parentsId = 'parents' }: { stepsId?: string; parentsId?: string }) {
  return (
    <div className="border-y border-[#D6ECF8] bg-[#EAF6FD] px-5 py-14 text-[#101418] sm:px-8 sm:py-20">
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
      <SectionHeading id={`${id}-title`} eyebrow="How it works" title="Four stops to your first ride" />
      <ol className="relative mt-9 grid gap-7 md:grid-cols-4 md:gap-5">
        <span aria-hidden="true" className="absolute left-[12.5%] right-[12.5%] top-[1.2rem] hidden h-px bg-[#1F6F99]/30 md:block" />
        {STEPS.map((step, i) => {
          const last = i === STEPS.length - 1;
          return (
            <li key={step.title} className="relative pl-14 md:pl-0 md:text-center">
              {!last && <span aria-hidden="true" className="absolute -bottom-7 left-[1.2rem] top-10 w-px bg-[#1F6F99]/30 md:hidden" />}
              <span
                aria-hidden="true"
                className={`absolute left-0 top-0 flex h-10 w-10 items-center justify-center rounded-full text-[14.5px] font-semibold md:relative md:mx-auto ${
                  last
                    ? 'border border-[#1E9B47] bg-[#1E9B47] text-white shadow-[0_6px_16px_-6px_rgba(30,155,71,0.55)]'
                    : 'border border-[#101418]/25 bg-white text-[#101418]'
                }`}
              >
                {last ? <Icon name="check" size={17} strokeWidth={2.5} /> : i + 1}
              </span>
              <h3
                className={`text-[15.5px] font-semibold md:mt-3.5 ${
                  last ? 'inline-flex rounded-full bg-[#E8F6EC] px-3 py-0.5 text-[#15703A]' : 'py-0.5 text-[#101418]'
                }`}
              >
                {step.title}
              </h3>
              <p className="mt-1 text-[14px] leading-6 text-[#56606B] md:mx-auto md:max-w-[15rem]">{step.body}</p>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function ParentsSection({ id }: { id: string }) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      className="mt-14 grid scroll-mt-24 gap-9 border-t border-[#1F6F99]/15 pt-12 lg:mt-16 lg:grid-cols-[1.15fr_0.85fr] lg:items-start lg:gap-14"
    >
      <div>
        <Eyebrow>For parents</Eyebrow>
        <h2 id={`${id}-title`} className="mt-2.5 text-balance text-[1.6rem] font-bold leading-tight tracking-tight text-[#101418] sm:text-[1.9rem]">
          Know who’s driving. Know they boarded.
        </h2>
        <ul className="mt-6 space-y-4">
          {PARENT_FACTS.map((fact, i) => (
            <li key={fact.title} className="flex items-start gap-3.5 text-[15.5px] leading-6">
              <span className={`mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-black/5 bg-white ${CHIP_TONES[i % CHIP_TONES.length]}`}>
                <Icon name={fact.icon} size={17} />
              </span>
              <p className="pt-0.5">
                <span className="font-semibold text-[#101418]">{fact.title}</span>
                <span className="text-[#56606B]">: {fact.body}</span>
              </p>
            </li>
          ))}
        </ul>
      </div>

      <div className="rounded-2xl border border-[#D6ECF8] bg-white p-5 shadow-[0_14px_36px_-22px_rgba(31,111,153,0.28)] sm:p-6">
        <h3 className="text-[18.5px] font-bold tracking-tight text-[#101418]">Talk to us directly</h3>
        <p className="mt-1 text-[14.5px] text-[#56606B]">Call or message us about safety, routes or fees.</p>
        <ul className="mt-5 divide-y divide-[#E4E2DC]">
          {CONTACTS.map((contact) => (
            <li key={contact.e164} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 py-3.5 first:pt-0 last:pb-0">
              <p className="text-[15px]">
                <span className="font-semibold text-[#101418]">{contact.name}</span>
                <span className="ee-mono block text-[13.5px] text-[#56606B]">{contact.display}</span>
              </p>
              <div className="flex gap-2">
                <a
                  href={`tel:+${contact.e164}`}
                  aria-label={`Call ${contact.name}`}
                  className="ee-btn ee-btn-ink-outline min-h-10 bg-white px-3.5 text-[14px]"
                >
                  <Icon name="phone" size={15} /> Call
                </a>
                <a
                  href={`https://wa.me/${contact.e164}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`WhatsApp ${contact.name}`}
                  className="ee-btn ee-btn-whatsapp min-h-10 px-3.5 text-[14px]"
                >
                  <Icon name="whatsapp" size={16} /> WhatsApp
                </a>
              </div>
            </li>
          ))}
        </ul>
        <a
          href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(BRAND.address)}`}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-5 flex min-h-10 items-center gap-2.5 border-t border-[#E4E2DC] pt-4 text-[14px] text-[#56606B] underline-offset-4 transition hover:text-[#101418] hover:underline"
        >
          <Icon name="pin" size={17} className="shrink-0 text-[#A4583C]" />
          <span>
            <span className="sr-only">Visit our office: </span>
            {BRAND.address.replace(', Pakistan', '')}
          </span>
        </a>
      </div>
    </section>
  );
}

export function FinalCta({ title = 'Reserve your seat for this semester.', fare }: { title?: string; fare: string | null }) {
  return (
    <section aria-labelledby="final-title" className="px-5 py-12 sm:px-8 sm:py-16">
      <div className="relative mx-auto max-w-6xl overflow-hidden rounded-3xl bg-[#101418] text-white shadow-[0_24px_60px_-28px_rgba(16,20,24,0.48)]">
        <div className="relative z-10 flex flex-col gap-6 p-7 pb-16 sm:p-10 sm:pb-20 lg:flex-row lg:items-center lg:justify-between lg:gap-10">
          <div>
            <h2 id="final-title" className="text-balance text-[1.6rem] font-bold leading-tight tracking-tight text-white sm:text-[2rem]">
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
          <Landscape tone="dark" className="!h-16 sm:!h-20" />
        </div>
      </div>
    </section>
  );
}
