import Link from 'next/link';
import Icon, { type IconName } from '@/components/ui/icons';
import SignupCta from '@/components/marketing/signup-cta';
import { BRAND, CONTACTS } from '@/lib/brand';
import { EXPECTED_REVIEW_HOURS, formatPkr } from '@/lib/onboarding/pricing';
import { institutionLogo, institutionShortName, slugify } from '@/lib/public/institutions';

/** Sections shared by the home page and the campus pages. */

const STEPS = [
  { title: 'Create your account', body: 'Sign up with Google in one tap, or with your email.' },
  { title: 'Pick route & pickup', body: 'Choose your campus, nearest stop, AC preference and class timings.' },
  { title: 'Pay & upload proof', body: 'Transfer the first payment and upload the receipt. Your reference number makes it easy to match.' },
  { title: 'Seat confirmed', body: `The team verifies your payment, usually within ${EXPECTED_REVIEW_HOURS} business hours. Then your seat, vehicle and driver show up in your dashboard.` },
];

/** Facts a parent or rider can check. Each appears once on the page. */
const TRUST: { icon: IconName; title: string; body: string }[] = [
  { icon: 'shield', title: 'SECP registered', body: BRAND.registration.replace('SECP Registered · ', '') },
  { icon: 'user', title: 'Driver named in advance', body: 'Driver and contact are in your dashboard before each trip.' },
  { icon: 'clipboard', title: 'Attendance on every trip', body: 'The driver marks each passenger as they board.' },
  { icon: 'gps', title: 'GPS-tracked vehicles', body: 'Every route, every day.' },
];

/** What a parent gets, beyond the trust facts at the top of the page. */
const PARENT_FACTS: { icon: IconName; title: string; body: string }[] = [
  { icon: 'phone', title: 'Your number on file', body: 'Every application includes a parent or guardian contact, so the office can always reach you.' },
  { icon: 'calendar', title: 'No surprises', body: 'Holidays and changes are announced in the portal and on WhatsApp before anyone leaves home.' },
  { icon: 'clipboard', title: 'Receipts for every payment', body: 'Fee status, receipts and payment history are kept in the rider’s dashboard.' },
  { icon: 'shield', title: 'A registered company', body: `SECP registered (${BRAND.registration.replace('SECP Registered · ', '')}), with an office you can visit.` },
];

/** "Air University" → "AU", "NUST" → "NUST", "FAST-NUCES" → "FAST". */
function monogram(name: string) {
  const words = name.split(/[\s-]+/).filter(Boolean);
  if (words.length === 1) return words[0].slice(0, 4).toUpperCase();
  if (/^[A-Z]{2,}$/.test(words[0])) return words[0].slice(0, 4);
  return words.slice(0, 2).map((w) => w[0].toUpperCase()).join('');
}

export function SectionHeading({ eyebrow, title, body, id, tone = 'dark' }: { eyebrow?: string; title: string; body?: string; id?: string; tone?: 'dark' | 'light' }) {
  const light = tone === 'light';
  return (
    <div className="ee-reveal max-w-2xl">
      {eyebrow && <p className={`text-[13px] font-semibold ${light ? 'text-[#755708]' : 'text-yellow-200'}`}>{eyebrow}</p>}
      <h2 id={id} className={`ee-display mt-2 text-[2rem] sm:text-[2.6rem] ${light ? 'text-[#15110a]' : 'text-white'}`}>{title}</h2>
      {body && <p className={`mt-4 text-[17px] leading-7 ${light ? 'text-[#4a4232]' : 'text-zinc-300'}`}>{body}</p>}
    </div>
  );
}


/** Fare line for the closing section and hero pills: flat fare, or the lowest. */
export function fareSummary(prices: number[]) {
  if (!prices.length) return null;
  const lowest = Math.min(...prices);
  return prices.every((p) => p === lowest) ? `${formatPkr(lowest)} a month` : `From ${formatPkr(lowest)} a month`;
}

export function TrustStrip() {
  return (
    <section aria-label="Why riders and parents trust us" className="border-y border-white/[0.07] bg-[#0a0e14]">
      <ul className="mx-auto grid max-w-7xl gap-px bg-white/[0.07] sm:grid-cols-2 lg:grid-cols-4">
        {TRUST.map((item) => (
          <li key={item.title} className="flex gap-3.5 bg-[#0a0e14] px-5 py-5 sm:px-8 sm:py-7">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-yellow-300/[0.1] text-yellow-300">
              <Icon name={item.icon} size={20} />
            </span>
            <div>
              <p className="font-semibold text-white">{item.title}</p>
              <p className="mt-1 text-sm leading-6 text-zinc-300">{item.body}</p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function CampusCards({
  institutions,
  title,
  exclude,
  className = 'px-5 pt-12 sm:px-8',
}: {
  institutions: string[];
  title: string;
  exclude?: string;
  className?: string;
}) {
  const list = institutions.filter((name) => name !== exclude);
  if (!list.length) return null;
  return (
    <section aria-labelledby="campuses-title" className={className}>
      <div className="mx-auto max-w-7xl">
        <p id="campuses-title" className="text-[15px] font-semibold text-white">{title}</p>
        <ul className="mt-4 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
          {list.map((name) => {
            const logo = institutionLogo(name);
            const short = institutionShortName(name);
            return (
              <li key={name}>
                <Link href={`/campus/${slugify(name)}`} className="group flex min-h-16 items-center gap-3 rounded-2xl border border-white/[0.08] bg-white/[0.02] px-3.5 py-3 text-[15px] font-semibold text-zinc-100 transition hover:border-yellow-300/35 hover:text-white">
                  {logo ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={logo} alt="" width={36} height={36} className="h-9 w-9 shrink-0 object-contain" />
                  ) : (
                    // No official logo file yet (see lib/public/institutions.ts): a monogram instead.
                    <span aria-hidden="true" className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-yellow-300/[0.12] font-bold tracking-tight text-yellow-200 ${monogram(short).length > 3 ? 'text-[10px]' : 'text-[12px]'}`}>
                      {monogram(short)}
                    </span>
                  )}
                  <span className="min-w-0 flex-1 leading-5">{short}</span>
                  <Icon name="arrow-right" size={15} className="shrink-0 text-zinc-500 transition group-hover:translate-x-0.5 group-hover:text-yellow-300" />
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}

export function HowItWorks({ id = 'how-it-works' }: { id?: string }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-20 bg-[#f4efe2] px-5 py-16 text-[#15110a] sm:px-8 sm:py-20">
      <div className="mx-auto max-w-7xl">
        <SectionHeading id={`${id}-title`} tone="light" title="Four stops to your first ride" />
        <ol className="relative mt-10 grid gap-8 md:grid-cols-4 md:gap-6">
          <span aria-hidden="true" className="absolute bottom-4 left-[1.1rem] top-4 w-[3px] rounded-full bg-[#15110a]/80 md:bottom-auto md:left-4 md:right-4 md:top-[1.05rem] md:h-[3px] md:w-auto" />
          {STEPS.map((step, i) => (
            <li key={step.title} className="ee-reveal relative pl-14 md:pl-0">
              <span className={`ee-mono absolute left-0 top-0 flex h-[2.4rem] w-[2.4rem] items-center justify-center rounded-full border-[3px] border-[#15110a] text-sm md:relative ${i === STEPS.length - 1 ? 'bg-[#15110a] text-yellow-300' : 'bg-[#f4efe2] text-[#15110a]'}`}>
                {i === STEPS.length - 1 ? <Icon name="check" size={18} strokeWidth={2.4} /> : i + 1}
              </span>
              <h3 className="text-lg font-bold md:mt-5">{step.title}</h3>
              <p className="mt-2 text-[15px] leading-6 text-[#4a4232]">{step.body}</p>
            </li>
          ))}
        </ol>
        <p className="mt-10 flex max-w-2xl items-start gap-3 rounded-2xl border border-[#15110a]/15 bg-white/60 px-5 py-4 text-[15px] leading-6">
          <Icon name="seat" size={20} className="mt-0.5 shrink-0" />
          Your seat is locked in as soon as the team verifies your payment.
        </p>
      </div>
    </section>
  );
}

/** Light, so a page alternates dark and light. */
export function ParentsSection({ id = 'parents' }: { id?: string }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-20 bg-[#f4efe2] px-5 py-16 text-[#15110a] sm:px-8 sm:py-20">
      <div className="mx-auto grid max-w-7xl gap-10 lg:grid-cols-[1.1fr_0.9fr] lg:gap-16">
        <div>
          <SectionHeading
            id={`${id}-title`}
            tone="light"
            eyebrow="For parents"
            title="Know who’s driving. Know they boarded."
            body="Questions about safety, routes or fees? Call us directly, or come and see us."
          />
          <ul className="mt-8 grid gap-x-8 gap-y-6 sm:grid-cols-2">
            {PARENT_FACTS.map((fact) => (
              <li key={fact.title} className="flex gap-3">
                <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[#15110a] text-yellow-300">
                  <Icon name={fact.icon} size={16} />
                </span>
                <div>
                  <p className="font-semibold">{fact.title}</p>
                  <p className="mt-1 text-[15px] leading-6 text-[#4a4232]">{fact.body}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <div className="self-start rounded-[1.5rem] bg-white/70 p-4 shadow-[0_1px_0_rgba(21,17,10,0.08)] ring-1 ring-[#15110a]/10 sm:p-6">
          <p className="text-[13px] font-semibold text-[#755708]">Talk to us</p>
          <ul className="mt-3 divide-y divide-[#15110a]/10">
            {CONTACTS.map((contact) => (
              <li key={contact.e164} className="flex flex-wrap items-center justify-between gap-3 py-3.5">
                <div>
                  <p className="font-semibold">{contact.name}</p>
                  <p className="ee-mono mt-0.5 text-[15px] text-[#4a4232]">{contact.display}</p>
                </div>
                <div className="flex gap-2">
                  <a href={`tel:+${contact.e164}`} className="ee-btn ee-btn-ink min-h-12 px-4">
                    <Icon name="phone" size={18} /> Call
                  </a>
                  <a href={`https://wa.me/${contact.e164}`} target="_blank" rel="noopener noreferrer" aria-label={`WhatsApp ${contact.name}`} className="ee-btn ee-btn-whatsapp h-12 w-12 px-0">
                    <Icon name="whatsapp" size={20} />
                  </a>
                </div>
              </li>
            ))}
          </ul>
          <a
            href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(BRAND.address)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-2 flex items-start gap-3 rounded-xl border border-[#15110a]/15 px-4 py-3.5 transition hover:border-[#15110a]/40"
          >
            <Icon name="pin" size={20} className="mt-0.5 shrink-0" />
            <span className="text-[15px] leading-6">
              <span className="font-semibold">Visit our office</span>
              <span className="block text-[#4a4232]">{BRAND.address.replace(', Pakistan', '')}</span>
            </span>
          </a>
        </div>
      </div>
    </section>
  );
}

export function FinalCta({ title = 'Reserve your seat for this semester.', fare }: { title?: string; fare: string | null }) {
  return (
    <section aria-labelledby="final-title" className="px-5 py-16 sm:px-8 sm:py-24">
      <div className="mx-auto flex max-w-7xl flex-col gap-8 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h2 id="final-title" className="ee-display max-w-[18ch] text-[2.3rem] text-white sm:text-[3.4rem]">{title}</h2>
          <p className="mt-4 max-w-xl text-[17px] leading-7 text-zinc-300">
            {fare && <><span className="font-semibold text-yellow-200">{fare}.</span>{' '}</>}
            Sign-up takes about five minutes, with Google or your email.
          </p>
        </div>
        <SignupCta />
      </div>
    </section>
  );
}
