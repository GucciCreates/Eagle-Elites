import Link from 'next/link';
import Icon, { type IconName } from '@/components/ui/icons';
import BrandStripe from '@/components/marketing/brand-stripe';
import Landscape from '@/components/marketing/landscape';
import SignupCta from '@/components/marketing/signup-cta';
import { BRAND, CONTACTS } from '@/lib/brand';
import { EXPECTED_REVIEW_HOURS, formatPkr, RESERVE_FEE } from '@/lib/onboarding/pricing';
import { campusSummary } from '@/lib/public/campus-routes';
import type { LiveRoute } from '@/lib/public/landing-data';
import { institutionLogo, institutionShortName, slugify } from '@/lib/public/institutions';

/** Shared Brand Landscape sections for the home page and campus pages. */

const REGISTRATION = BRAND.registration.replace('SECP Registered · ', '');

/** Each step sits one stair higher than the last on wide screens. */
const STEPS: { title: string; body: string; extra?: string; badge: string; stair: string }[] = [
  { title: 'Create account', body: 'Google in one tap, or your email.', badge: 'bg-[#F4B400] text-[#101418]', stair: 'lg:mt-[132px]' },
  { title: 'Pick route & stop', body: 'Your campus and nearest stop.', badge: 'bg-[#8FD0F2] text-[#101418]', stair: 'lg:mt-[88px]' },
  { title: 'Upload CNIC photos', body: 'Yours and your guardian’s.', badge: 'bg-[#A4583C] text-white', stair: 'lg:mt-[44px]' },
  {
    title: 'Seat confirmed',
    body: `Usually in ${EXPECTED_REVIEW_HOURS} business hours.`,
    extra: `${formatPkr(RESERVE_FEE)} reserves your seat.`,
    badge: 'bg-[#15803D] text-white',
    stair: '',
  },
];

const TRUST: { icon: IconName; title: string; tone: string }[] = [
  { icon: 'shield', title: 'SECP registered', tone: 'text-[#1F6F99]' },
  { icon: 'user', title: 'Driver named in advance', tone: 'text-[#15703A]' },
  { icon: 'clipboard', title: 'Boarding logged every trip', tone: 'text-[#8A6200]' },
  { icon: 'gps', title: 'Live GPS on every route', tone: 'text-[#A4583C]' },
];

/** The office's checks, as the rider's app shows them on the driver card. */
const DRIVER_CHECKS = ['ID checked', 'Licence valid', 'Police check'];

const PARENT_FACTS = ['Guardian’s number on file', 'Fee receipts in the app', `SECP registered, ${REGISTRATION.replace('License', 'Licence')}`];

function monogram(name: string) {
  const words = name.split(/[\s-]+/).filter(Boolean);
  if (words.length === 1) return words[0].slice(0, 4).toUpperCase();
  if (/^[A-Z]{2,}$/.test(words[0])) return words[0].slice(0, 4);
  return words.slice(0, 2).map((w) => w[0].toUpperCase()).join('');
}

export function Eyebrow({ children, id, as: Tag = 'p', tone = 'light' }: { children: string; id?: string; as?: 'p' | 'h2'; tone?: 'dark' | 'light' }) {
  return (
    <Tag id={id} className={`text-[15px] font-semibold ${tone === 'dark' ? 'text-[#F4B400]' : 'text-[#8A6200]'}`}>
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
            <li key={item.title} className="flex items-center gap-2 text-[14px] font-semibold leading-5 text-[#101418] sm:text-[15px]">
              <Icon name={item.icon} size={19} className={`shrink-0 ${item.tone}`} />
              <span>{item.title}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/** The campuses as stations on one line: a compact list on phones, stops along a rail on wide screens. */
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
          className={`relative z-10 mt-5 max-lg:overflow-hidden max-lg:rounded-2xl max-lg:border max-lg:border-[#E4E2DC] max-lg:bg-white max-lg:shadow-[0_14px_32px_-24px_rgba(16,20,24,0.28)] lg:mt-7 lg:grid lg:gap-4 ${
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
                  className="flex h-full w-full items-center gap-3.5 px-4 py-3 transition-[border-color,background-color,transform,box-shadow] duration-200 hover:bg-[#F4FAFD] max-lg:focus-visible:outline-offset-[-2px] lg:flex-col lg:rounded-2xl lg:border lg:border-[#E4E2DC] lg:bg-white lg:px-3 lg:py-6 lg:text-center lg:hover:-translate-y-1 lg:hover:border-[#2FA6DE] lg:hover:bg-white lg:hover:shadow-[0_18px_36px_-20px_rgba(31,111,153,0.35)]"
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
                    <span className="block text-[16px] font-bold leading-6 text-[#101418]">{short}</span>
                    <span className="block text-[13.5px] leading-5 text-[#56606B]">{campusSummary(name, routes)}</span>
                  </span>
                  <Icon name="arrow-right" size={17} className="shrink-0 text-[#1F6F99] lg:hidden" />
                </Link>

                <span
                  aria-hidden="true"
                  className="mt-5 hidden h-4 w-4 rounded-full border-[3px] border-white bg-[#2FA6DE] shadow-[0_0_0_4px_rgba(47,166,222,0.18)] transition duration-200 group-hover:scale-125 group-hover:bg-[#F4B400] group-hover:shadow-[0_0_0_5px_rgba(244,180,0,0.28)] lg:block"
                />
              </li>
            );
          })}
        </ul>

        {/* The line runs through every stop and carries on past both ends. */}
        <div aria-hidden="true" className="absolute bottom-[6px] left-1/2 hidden h-1 w-screen -translate-x-1/2 bg-[linear-gradient(90deg,transparent,#F4B400_14%,#1E9B47_52%,#2FA6DE_86%,transparent)] lg:block" />
      </div>
    </section>
  );
}

/** Pale sky fading into the page: the steps climb the ridge, parents and the office sit below it. */
export function JoinAndParents({ stepsId = 'how-it-works', parentsId = 'parents' }: { stepsId?: string; parentsId?: string }) {
  return (
    <div className="relative isolate overflow-hidden bg-gradient-to-b from-[#DFF1FB] via-[#F1F8FA] to-[#FBFAF6] px-5 pb-8 pt-14 text-[#101418] sm:px-8 sm:pb-10 sm:pt-20">
      <Ridge />
      <div className="mx-auto max-w-6xl">
        <HowItWorks id={stepsId} />
        <ParentsSection id={parentsId} />
      </div>
    </div>
  );
}

/** Line-drawn peaks behind the steps, from the seal. */
function Ridge() {
  return (
    <svg
      viewBox="0 0 1440 200"
      preserveAspectRatio="xMidYMax slice"
      fill="none"
      stroke="#1F6F99"
      strokeWidth="1.25"
      strokeLinejoin="round"
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 top-[262px] -z-10 hidden h-[200px] w-full opacity-25 lg:block"
    >
      <path d="M0 96 L46 62 L84 84 L132 40 L206 128 L250 112 L340 176 L420 152 L520 192" />
      <path d="M132 40 L124 78 L142 98 L132 128" />
      <path d="M620 194 L742 126 L786 142 L884 72 L930 104 L1086 12 L1150 70 L1204 46 L1306 128 L1356 108 L1440 158" />
      <path d="M1086 12 L1070 62 L1098 88 L1082 132 M1204 46 L1210 84 L1236 106 M884 72 L876 104 L892 122" />
    </svg>
  );
}

function HowItWorks({ id }: { id: string }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-24">
      <SectionHeading id={`${id}-title`} title="Four stops to your first ride" />
      <ol className="mt-8 grid gap-3.5 sm:grid-cols-2 lg:-mt-10 lg:grid-cols-4 lg:items-start lg:gap-7">
        {STEPS.map((step, i) => {
          const last = i === STEPS.length - 1;
          return (
            <li key={step.title} className={`relative ${step.stair}`}>
              {last && <span aria-hidden="true" className="absolute -right-7 -top-8 hidden h-24 w-24 rounded-full bg-[#F4B400]/75 shadow-[0_0_48px_12px_rgba(244,180,0,0.28)] lg:block" />}
              <div
                className={`relative flex h-full gap-3.5 rounded-2xl border p-4 shadow-[0_14px_32px_-20px_rgba(16,20,24,0.28)] lg:flex-col lg:gap-3 lg:p-5 ${
                  last ? 'border-[#1E9B47]/45 bg-[#EFF9F2]' : 'border-[#E4E2DC] bg-white'
                }`}
              >
                <span aria-hidden="true" className={`grid h-9 w-9 shrink-0 place-items-center rounded-full text-[15px] font-bold ${step.badge}`}>
                  {last ? <Icon name="check" size={18} strokeWidth={2.6} /> : i + 1}
                </span>
                <div>
                  <h3 className="text-[16.5px] font-bold leading-6 text-[#101418]">{step.title}</h3>
                  <p className="mt-0.5 text-[14px] leading-[1.45] text-[#56606B]">{step.body}</p>
                  {step.extra && <p className="text-[14px] font-semibold leading-[1.45] text-[#15703A]">{step.extra}</p>}
                </div>
              </div>
              {!last && (
                <svg viewBox="0 0 66 34" fill="none" stroke="#1F6F99" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="absolute -right-[25px] -top-[33px] hidden h-[34px] w-[66px] lg:block">
                  <path d="M3 30 C10 15, 28 8, 60 9" strokeDasharray="4 5" />
                  <path d="M54 3.5 L61 9 L54.5 15" />
                </svg>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function ParentsSection({ id }: { id: string }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="mt-16 grid scroll-mt-24 gap-10 lg:mt-20 lg:grid-cols-2 lg:items-center lg:gap-14">
      <div>
        <Eyebrow>For parents</Eyebrow>
        <h2 id={`${id}-title`} className="ee-display mt-2.5 text-balance text-[1.7rem] !leading-[1.15] text-[#101418] sm:text-[2rem]">
          Know who’s driving. Know they boarded.
        </h2>

        {/* The driver card from the rider's app, with sample details. */}
        <figure className="mt-6 max-w-[30rem]">
          <div className="relative z-10 rounded-2xl border border-[#E4E2DC] bg-white p-4 shadow-[0_14px_32px_-20px_rgba(16,20,24,0.28)] sm:p-5">
            <div className="flex items-center gap-3.5">
              <span aria-hidden="true" className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-[#EAF6FD] text-[#1F6F99]">
                <Icon name="user" size={23} />
              </span>
              <p className="min-w-0">
                <span className="block text-[16.5px] font-bold leading-6 text-[#101418]">Your driver: Imran</span>
                <span className="block text-[14px] text-[#56606B]">Coaster EE-12</span>
              </p>
            </div>
            <ul className="mt-4 flex flex-wrap gap-2">
              {DRIVER_CHECKS.map((check) => (
                <li key={check} className="inline-flex items-center gap-1.5 rounded-full bg-[#E8F6EC] px-2.5 py-1 text-[13px] font-semibold text-[#15703A]">
                  <Icon name="check" size={14} strokeWidth={2.6} /> {check}
                </li>
              ))}
            </ul>
          </div>
          <p className="mx-3 -mt-3 flex items-start gap-2 rounded-b-2xl border border-[#E4E2DC] bg-[#FBFAF6] px-4 pb-3 pt-6 text-[14px] leading-5 text-[#56606B]">
            <Icon name="clipboard" size={17} className="mt-px shrink-0 text-[#15703A]" />
            <span>The driver marks each rider as they board.</span>
          </p>
          <figcaption className="mt-3 text-[13px] text-[#56606B]">Example of the driver card in the rider’s app.</figcaption>
        </figure>

        <ul className="mt-5 flex flex-wrap gap-x-5 gap-y-2">
          {PARENT_FACTS.map((fact) => (
            <li key={fact} className="flex items-center gap-1.5 text-[14px] font-medium text-[#101418]">
              <Icon name="check" size={15} strokeWidth={2.6} className="shrink-0 text-[#15703A]" /> {fact}
            </li>
          ))}
        </ul>
      </div>

      <div className="overflow-hidden rounded-2xl border border-[#E4E2DC] bg-white shadow-[0_20px_44px_-26px_rgba(16,20,24,0.32)]">
        <BrandStripe className="!h-1.5 !rounded-none" />
        <div className="px-5 pb-3 pt-5 sm:px-7 sm:pb-4 sm:pt-7">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h3 className="text-[1.35rem] font-bold leading-tight tracking-tight text-[#101418] sm:text-[1.5rem]">Talk to us directly</h3>
              <p className="mt-1.5 text-[14.5px] leading-5 text-[#56606B]">Call or message us about safety, routes or fees.</p>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={BRAND.emblemSrc} alt="" width={56} height={56} className="h-14 w-14 shrink-0" />
          </div>
          <ul className="mt-5 divide-y divide-[#E4E2DC] border-y border-[#E4E2DC]">
            {CONTACTS.map((contact) => (
              <li key={contact.e164} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 py-4">
                <p className="text-[15.5px]">
                  <span className="font-semibold text-[#101418]">{contact.name}</span>
                  <span className="block text-[14px] tabular-nums text-[#56606B]">{contact.display}</span>
                </p>
                <div className="flex gap-2">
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
            <span className="inline-flex items-center gap-1 pl-[25px] font-semibold text-[#8A6200] underline-offset-4 group-hover:underline sm:pl-0">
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
      <div className="relative mx-auto max-w-6xl overflow-hidden rounded-3xl bg-[#101418] text-white shadow-[0_24px_60px_-28px_rgba(16,20,24,0.48)]">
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
