import Link from 'next/link';
import Icon, { type IconName } from '@/components/ui/icons';
import SignupCta from '@/components/marketing/signup-cta';
import { BRAND, CONTACTS } from '@/lib/brand';
import { EXPECTED_REVIEW_HOURS } from '@/lib/onboarding/pricing';
import { campusSummary } from '@/lib/public/campus-routes';
import type { LiveRoute } from '@/lib/public/landing-data';
import { institutionLogo, institutionShortName, slugify } from '@/lib/public/institutions';

/** Sections shared by the home page and the campus pages. */

const REGISTRATION = BRAND.registration.replace('SECP Registered · ', '');

const STEPS = [
  { title: 'Create account', body: 'With Google in one tap, or your email.' },
  { title: 'Pick route & stop', body: 'Your campus, nearest stop and AC.' },
  { title: 'Add CNIC photos', body: 'Yours and your father’s or guardian’s, from your phone.' },
  { title: 'Seat confirmed', body: `Usually within ${EXPECTED_REVIEW_HOURS} business hours, once the office has checked them. Ride first, then pay each month.` },
];

/** Facts a parent or rider can check. */
const TRUST: { icon: IconName; title: string }[] = [
  { icon: 'shield', title: 'SECP registered' },
  { icon: 'user', title: 'Driver named in advance' },
  { icon: 'clipboard', title: 'Boarding logged every trip' },
  { icon: 'gps', title: 'GPS on every route' },
];

/** What a parent gets. Only things the service really does. */
const PARENT_FACTS: { icon: IconName; title: string; body: string }[] = [
  { icon: 'phone', title: 'Guardian number on file', body: 'the office can always reach you' },
  { icon: 'clipboard', title: 'Boarding attendance', body: 'the driver marks each rider as they get on' },
  { icon: 'receipt', title: 'Digital fee receipts', body: 'fees and payments are kept in the rider’s dashboard' },
  { icon: 'shield', title: 'A registered company', body: `${REGISTRATION}, with an office you can visit` },
];

/** "Air University" → "AU", "NUST" → "NUST", "FAST-NUCES" → "FAST". */
function monogram(name: string) {
  const words = name.split(/[\s-]+/).filter(Boolean);
  if (words.length === 1) return words[0].slice(0, 4).toUpperCase();
  if (/^[A-Z]{2,}$/.test(words[0])) return words[0].slice(0, 4);
  return words.slice(0, 2).map((w) => w[0].toUpperCase()).join('');
}

/** Small gold label above a section, like a sign on a platform. */
export function Eyebrow({ children, id, as: Tag = 'p', tone = 'dark' }: { children: string; id?: string; as?: 'p' | 'h2'; tone?: 'dark' | 'light' }) {
  return <Tag id={id} className={`ee-mono text-[13.5px] font-medium uppercase tracking-[0.06em] ${tone === 'light' ? 'text-[#755708]' : 'text-yellow-300'}`}>{children}</Tag>;
}

export function SectionHeading({ eyebrow, title, body, id, tone = 'dark' }: { eyebrow?: string; title: string; body?: string; id?: string; tone?: 'dark' | 'light' }) {
  const light = tone === 'light';
  return (
    <div className="ee-reveal max-w-2xl">
      {eyebrow && <Eyebrow tone={tone}>{eyebrow}</Eyebrow>}
      <h2 id={id} className={`ee-display text-balance text-[2rem] sm:text-[2.5rem] ${eyebrow ? 'mt-3' : ''} ${light ? 'text-[#15110a]' : 'text-white'}`}>{title}</h2>
      {body && <p className={`mt-4 text-[17px] leading-7 ${light ? 'text-[#4a4232]' : 'text-zinc-300'}`}>{body}</p>}
    </div>
  );
}

export function TrustStrip({ className = '' }: { className?: string }) {
  return (
    <section aria-label="Why riders and parents trust us" className={`border-y border-white/10 bg-[#0a0e14] ${className}`}>
      <ul className="mx-auto grid max-w-6xl grid-cols-2 gap-y-1 px-3 py-3 sm:px-8 lg:grid-cols-4 lg:divide-x lg:divide-white/10 lg:py-5">
        {TRUST.map((item) => (
          <li key={item.title} className="flex items-center gap-2.5 px-2 py-2 text-[14px] font-medium leading-5 text-zinc-100 sm:text-[15px] lg:justify-center">
            <Icon name={item.icon} size={18} className="shrink-0 text-yellow-300" />
            {item.title}
          </li>
        ))}
      </ul>
    </section>
  );
}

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
    <section id={id} aria-labelledby="campuses-title" className={`scroll-mt-20 px-5 sm:px-8 ${className}`}>
      <div className="mx-auto max-w-6xl">
        <Eyebrow as="h2" id="campuses-title">{title}</Eyebrow>
        <ul className={`mt-5 grid gap-3 sm:grid-cols-2 sm:gap-4 ${list.length >= 5 ? 'lg:grid-cols-5' : 'lg:grid-cols-4'}`}>
          {list.map((name) => {
            const logo = institutionLogo(name);
            const short = institutionShortName(name);
            return (
              <li key={name}>
                <Link
                  href={`/campus/${slugify(name)}`}
                  className="group flex h-full items-center gap-3.5 rounded-2xl border border-white/10 bg-[#121821] p-3.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] transition hover:border-yellow-300/50 sm:p-4 lg:flex-col lg:items-stretch lg:gap-3"
                >
                  {logo ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={logo} alt="" width={42} height={42} className="h-[42px] w-[42px] shrink-0 object-contain" />
                  ) : (
                    // No official logo file yet (see lib/public/institutions.ts): a coin with its initials.
                    <span aria-hidden="true" className="ee-coin"><span className={monogram(short).length > 3 ? 'text-[10px]' : 'text-[13px]'}>{monogram(short)}</span></span>
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block text-[16px] font-semibold leading-5 text-white">{short}</span>
                    <span className="mt-1.5 flex items-center justify-between gap-2 text-[13px] leading-5 text-zinc-300">
                      {campusSummary(name, routes)}
                      <Icon name="arrow-right" size={16} className="shrink-0 text-zinc-300 transition group-hover:translate-x-1 group-hover:text-yellow-300" />
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}

/** The cream band: how joining works, then what parents ask about. */
export function JoinAndParents({ stepsId = 'how-it-works', parentsId = 'parents' }: { stepsId?: string; parentsId?: string }) {
  return (
    <div className="bg-[#f4efe2] px-5 py-14 text-[#15110a] sm:px-8 sm:py-20">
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
      <SectionHeading id={`${id}-title`} tone="light" eyebrow="How it works" title="Four stops to your first ride" />
      <ol className="relative mt-9 grid gap-7 md:grid-cols-4 md:gap-5">
        {/* The line through the stations; on phones each stop draws its own piece down to the next. */}
        <span aria-hidden="true" className="absolute left-[12.5%] right-[12.5%] top-[1.2rem] hidden h-[2px] bg-[#15110a] md:block" />
        {STEPS.map((step, i) => {
          const last = i === STEPS.length - 1;
          return (
            <li key={step.title} className="relative pl-14 md:pl-0 md:text-center">
              {!last && <span aria-hidden="true" className="absolute -bottom-7 left-[1.2rem] top-10 w-[2px] bg-[#15110a] md:hidden" />}
              <span
                aria-hidden="true"
                className={`absolute left-0 top-0 flex h-10 w-10 items-center justify-center rounded-full border-2 text-[15px] font-semibold md:relative md:mx-auto ${last ? 'border-[#b98d22] bg-[#efd58b] text-[#5f4512]' : 'border-[#15110a] bg-[#f4efe2]'}`}
              >
                {last ? <Icon name="check" size={18} strokeWidth={2.2} /> : i + 1}
              </span>
              <h3 className={`text-[16px] font-semibold md:mt-3 ${last ? 'inline-flex rounded-lg bg-[#ead9a8] px-2.5 py-1' : 'py-1'}`}>{step.title}</h3>
              <p className="mt-1 text-[14.5px] leading-6 text-[#4a4232] md:mx-auto md:max-w-[15rem]">{step.body}</p>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function ParentsSection({ id }: { id: string }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="mt-14 grid scroll-mt-24 gap-9 border-t border-[#15110a]/12 pt-12 lg:mt-16 lg:grid-cols-[1.15fr_0.85fr] lg:items-start lg:gap-14">
      <div>
        <Eyebrow tone="light">For parents</Eyebrow>
        <h2 id={`${id}-title`} className="mt-3 text-balance text-[1.6rem] font-bold leading-tight tracking-tight sm:text-[1.85rem]">Know who’s driving. Know they boarded.</h2>
        <ul className="mt-6 space-y-4">
          {PARENT_FACTS.map((fact) => (
            <li key={fact.title} className="flex items-start gap-3.5 text-[16px] leading-6">
              <Icon name={fact.icon} size={22} className="mt-0.5 shrink-0" />
              <p><span className="font-semibold">{fact.title}</span><span className="text-[#4a4232]">: {fact.body}</span></p>
            </li>
          ))}
        </ul>
      </div>

      <div className="rounded-2xl border border-[#15110a]/12 bg-white p-5 shadow-[0_18px_44px_-18px_rgba(21,17,10,0.28)] sm:p-6">
        <h3 className="text-[19px] font-bold tracking-tight">Talk to us directly</h3>
        <p className="mt-1 text-[15px] text-[#4a4232]">Call or message us about safety, routes or fees.</p>
        <ul className="mt-4 space-y-4">
          {CONTACTS.map((contact) => (
            <li key={contact.e164} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
              <p className="text-[15.5px]"><span className="font-semibold">{contact.name}</span><span className="ee-mono block text-[14.5px] text-[#4a4232]">{contact.display}</span></p>
              <div className="flex gap-2">
                <a href={`tel:+${contact.e164}`} aria-label={`Call ${contact.name}`} className="ee-btn ee-btn-ink-outline min-h-11 px-3.5 text-[14.5px]">
                  <Icon name="phone" size={16} /> Call
                </a>
                <a href={`https://wa.me/${contact.e164}`} target="_blank" rel="noopener noreferrer" aria-label={`WhatsApp ${contact.name}`} className="ee-btn ee-btn-whatsapp min-h-11 px-3.5 text-[14.5px]">
                  <Icon name="whatsapp" size={17} /> WhatsApp
                </a>
              </div>
            </li>
          ))}
        </ul>
        <a
          href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(BRAND.address)}`}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-5 flex min-h-11 items-center gap-2.5 border-t border-[#15110a]/12 pt-4 text-[15px] underline-offset-4 hover:underline"
        >
          <Icon name="pin" size={19} className="shrink-0 text-[#755708]" />
          <span><span className="sr-only">Visit our office: </span>{BRAND.address.replace(', Pakistan', '')}</span>
        </a>
      </div>
    </section>
  );
}

export function FinalCta({ title = 'Reserve your seat for this semester.', fare }: { title?: string; fare: string | null }) {
  return (
    <section aria-labelledby="final-title" className="px-5 py-12 sm:px-8 sm:py-16">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 rounded-2xl border border-yellow-400/50 bg-[#121821] p-6 shadow-[0_0_50px_rgba(232,187,64,0.14)] sm:p-8 lg:flex-row lg:items-center lg:justify-between lg:gap-10">
        <div>
          <h2 id="final-title" className="text-balance text-[1.6rem] font-bold leading-tight tracking-tight text-white sm:text-[1.9rem]">{title}</h2>
          <p className="mt-2 text-[16px] leading-6 text-zinc-300">
            {fare && <span className="font-semibold text-yellow-200">{fare}. </span>}
            Sign-up takes about five minutes.
          </p>
        </div>
        <SignupCta />
      </div>
    </section>
  );
}
