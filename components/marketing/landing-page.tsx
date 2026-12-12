import Icon from '@/components/ui/icons';
import DayStory from '@/components/marketing/day-story';
import FaresBoard from '@/components/marketing/fare-calculator';
import { CampusCards, FinalCta, HowItWorks, ParentsSection, SectionHeading, TrustStrip } from '@/components/marketing/sections';
import SiteFooter from '@/components/marketing/site-footer';
import SiteHeader from '@/components/marketing/site-header';
import TransitHero from '@/components/marketing/transit-hero';
import { BRAND, CONTACTS, WHATSAPP_GENERAL } from '@/lib/brand';
import { formatPkr, EXPECTED_REVIEW_HOURS, RESERVATION_FEE, AC_SURCHARGE } from '@/lib/onboarding/pricing';
import type { LandingData } from '@/lib/public/landing-data';

const FAQ = [
  {
    q: 'How much will I pay at the start?',
    a: `Your route’s monthly fee, plus a one-time ${formatPkr(RESERVATION_FEE)} reservation fee. AC vehicles add ${formatPkr(AC_SURCHARGE)} a month. The fare calculator shows your exact first payment.`,
  },
  {
    q: 'When are monthly fees due?',
    a: 'A reminder goes out on the 1st of each month and the fee is due by the 10th. Opted-in riders get both reminders on WhatsApp.',
  },
  {
    q: 'Does applying guarantee my seat?',
    a: `No. Your seat is confirmed once the team verifies your payment, usually within ${EXPECTED_REVIEW_HOURS} business hours. If a route is full you can join its waitlist.`,
  },
  {
    q: 'Can I change my pickup or drop-off time?',
    a: 'Yes. Pick your pickup and return time for each day in the app, from the times the office runs. Change them as often as you like until the evening before (pickup) or the morning of the day (return).',
  },
  {
    q: 'What if my application needs changes?',
    a: 'You’ll see exactly what to fix in your portal (and on WhatsApp if you opted in). Update it and resubmit, with no need to start over.',
  },
  {
    q: 'Do you serve faculty and staff?',
    a: 'Yes. Faculty and staff can apply through the same portal and choose their institution.',
  },
  {
    q: 'What about holidays and cancelled classes?',
    a: 'Holidays are announced in the portal and on WhatsApp, so you’ll know before you leave home.',
  },
  {
    q: 'What vehicles do you use?',
    a: 'Coasters, Executive Coasters (extra legroom), Toyota Hiace, Hiace Grand Cabin (high roof, AC) and Mercedes vans. The vehicle for your trip is shown in your dashboard before you leave.',
  },
  {
    q: 'What else is in the rider dashboard?',
    a: 'Fee status, receipts and payment history, a help desk with tracked replies, announcements and holiday notices. Registered passengers also get a free annual trip.',
  },
];

export default function LandingPage({ data }: { data: LandingData }) {
  const { routes, routesAvailable, pickupZones, pickupStops, institutions } = data;
  const lowestFare = routes.length ? Math.min(...routes.map((r) => r.price)) : null;
  const flatFare = lowestFare !== null && routes.every((r) => r.price === lowestFare);

  // One object with an @graph, not a bare list: some readers of this data
  // (browsers, extensions) expect an object and failed on the list.
  const structuredData = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'LocalBusiness',
        name: BRAND.name,
        legalName: BRAND.legalName,
        description: 'Daily student and staff transport to universities across Islamabad, Rawalpindi and Wah Cantt.',
        email: BRAND.email,
        telephone: `+${CONTACTS[0].e164}`,
        address: { '@type': 'PostalAddress', streetAddress: 'Office 01, GT Road, Barrier No. 03', addressLocality: 'Wah Cantt', addressCountry: 'PK' },
        areaServed: BRAND.cities,
        ...(lowestFare !== null && { priceRange: `From ${formatPkr(lowestFare)} / month` }),
      },
      {
        '@type': 'FAQPage',
        mainEntity: FAQ.map((item) => ({ '@type': 'Question', name: item.q, acceptedAnswer: { '@type': 'Answer', text: item.a } })),
      },
    ],
  };

  return (
    <div id="top" className="relative min-h-screen overflow-x-clip bg-[#070b10] text-white">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData).replace(/</g, '\\u003c') }}
      />
      <SiteHeader />

      <main>
        <TransitHero routes={routes} zones={pickupZones} stops={pickupStops} cities={BRAND.cities} registration={BRAND.registration} />

        <TrustStrip />

        <CampusCards institutions={institutions} title="Campuses we drive to" />

        {/* FARES */}
        <section id="fares" aria-labelledby="fares-title" className="scroll-mt-20 px-5 py-16 sm:px-8 sm:py-20">
          <div className="mx-auto grid max-w-7xl gap-10 lg:grid-cols-[0.8fr_1.2fr] lg:gap-16">
            <div>
              <SectionHeading
                id="fares-title"
                title="Clear monthly fares"
                body={flatFare ? 'The same monthly fare to every campus. Pick yours and add AC to see your exact first payment.' : 'One monthly fare per route. Open a route to add AC and see your exact first payment.'}
              />
            </div>
            {!routesAvailable || routes.length === 0 ? (
              <div className="rounded-2xl border border-amber-300/20 bg-amber-300/5 p-6">
                <h3 className="font-semibold text-amber-100">
                  {routesAvailable ? 'Fares are being updated' : 'Route prices are temporarily unavailable'}
                </h3>
                <p className="mt-2 text-[15px] text-zinc-300">Message the team for a current fare and pickup details.</p>
                <a className="ee-btn ee-btn-whatsapp mt-4" href={WHATSAPP_GENERAL} target="_blank" rel="noopener noreferrer">
                  <Icon name="whatsapp" size={18} /> Ask for a fare
                </a>
              </div>
            ) : (
              <FaresBoard routes={routes} />
            )}
          </div>
        </section>

        <HowItWorks />

        {/* A DAY WITH EAGLE ELITES */}
        <section id="your-day" aria-labelledby="day-title" className="scroll-mt-20 border-t border-white/[0.07] bg-[#0a0e14] px-5 py-16 sm:px-8 sm:py-20">
          <div className="mx-auto max-w-7xl">
            <SectionHeading
              id="day-title"
              eyebrow="Your dashboard"
              title="A day with Eagle Elites"
              body="Sample screens from the rider dashboard."
            />
            <DayStory />
          </div>
        </section>

        <ParentsSection />

        {/* FAQ, with the ways to reach us */}
        <section id="faq" aria-labelledby="faq-title" className="scroll-mt-20 border-t border-white/[0.07] bg-[#0a0e14] px-5 py-16 sm:px-8 sm:py-20">
          <div className="mx-auto grid max-w-7xl gap-x-10 gap-y-8 lg:grid-cols-[0.8fr_1.2fr] lg:grid-rows-[auto_1fr]">
            <SectionHeading id="faq-title" title="Questions riders and parents ask" />
            <div className="divide-y divide-white/10 border-y border-white/10 lg:col-start-2 lg:row-span-2 lg:row-start-1">
              {FAQ.map((item, i) => (
                // The first answer (what you pay at the start) is open: it's the most asked.
                <details key={item.q} open={i === 0} className="group [&_summary::-webkit-details-marker]:hidden">
                  <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-4 py-4 text-[17px] font-semibold text-white transition hover:text-yellow-100">
                    {item.q}
                    <Icon name="plus" size={20} className="shrink-0 text-yellow-300 transition-transform duration-300 group-open:rotate-45" />
                  </summary>
                  <p className="ee-enter max-w-2xl pb-6 text-[15px] leading-7 text-zinc-300">{item.a}</p>
                </details>
              ))}
            </div>
            <div id="contact" className="space-y-2 scroll-mt-24 self-start lg:col-start-1 lg:row-start-2">
              <a href={WHATSAPP_GENERAL} target="_blank" rel="noopener noreferrer" className="flex min-h-14 items-center gap-3 rounded-xl border border-white/10 px-4 transition hover:border-[#25d366]/50">
                <Icon name="whatsapp" size={22} className="shrink-0 text-[#25d366]" />
                <span className="text-[15px] text-zinc-200"><span className="font-semibold text-white">WhatsApp us</span>, any time</span>
              </a>
              <a href={`mailto:${BRAND.email}`} className="flex min-h-14 items-center gap-3 rounded-xl border border-white/10 px-4 transition hover:border-yellow-300/40">
                <Icon name="mail" size={20} className="shrink-0 text-yellow-200" />
                <span className="min-w-0 break-all text-[15px] text-zinc-200">{BRAND.email}</span>
              </a>
            </div>
          </div>
        </section>

        <FinalCta fare={lowestFare === null ? null : flatFare ? `${formatPkr(lowestFare)} a month, any campus` : `From ${formatPkr(lowestFare)} a month`} />
      </main>

      <SiteFooter />
    </div>
  );
}
