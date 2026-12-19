import Icon from '@/components/ui/icons';
import CorridorMap from '@/components/marketing/corridor-map';
import DayStory from '@/components/marketing/day-story';
import FaresBoard from '@/components/marketing/fare-calculator';
import FleetShowcase from '@/components/marketing/fleet-showcase';
import { CampusCards, Eyebrow, FinalCta, JoinAndParents, SectionHeading, TrustStrip } from '@/components/marketing/sections';
import SiteFooter from '@/components/marketing/site-footer';
import SiteHeader from '@/components/marketing/site-header';
import TransitHero from '@/components/marketing/transit-hero';
import { BRAND, CONTACTS, WHATSAPP_GENERAL, siteUrl } from '@/lib/brand';
import { formatPkr, EXPECTED_REVIEW_HOURS, AC_SURCHARGE } from '@/lib/onboarding/pricing';
import { fareSummary } from '@/lib/public/fare-summary';
import type { LandingData } from '@/lib/public/landing-data';

const FAQ = [
  {
    q: 'What do I pay on my first booking?',
    a: `Nothing when you sign up, and no reservation fee. You ride first: the monthly fee is due on the day you start, with a few days to pay it. AC vehicles add ${formatPkr(AC_SURCHARGE)} a month.`,
  },
  {
    q: 'How do I track the van live?',
    a: 'Open your dashboard on the morning of your ride. Once the driver starts the trip and shares the van’s location, Home shows the van on a map, how far away it is and when to leave home.',
  },
  {
    q: 'When are monthly fees due?',
    a: 'On the date you started. If your first ride is on the 15th, you pay on the 15th of every month. Your dashboard shows how long you’re paid for, and riders who opted in get a WhatsApp reminder three days before.',
  },
  {
    q: 'What do I need to sign up?',
    a: 'Your CNIC number, your mobile, and your father’s, mother’s or guardian’s name and mobile. Then, in your dashboard, photos of your CNIC and theirs, front and back. A B-Form works if you’re under 18. Only our office can see the photos.',
  },
  {
    q: 'Does applying guarantee my seat?',
    a: `Your seat is held once your CNIC photos are in, and confirmed when the office has checked them, usually within ${EXPECTED_REVIEW_HOURS} business hours. If a route is full you can join its waitlist.`,
  },
  {
    q: 'Can I switch pickup times?',
    a: 'Yes. Pick your pickup and return time for each day in the app, from the times the office runs. Change them as often as you like until the evening before (pickup) or the morning of the day (return).',
  },
  {
    q: 'What if I miss my morning van?',
    a: 'The driver waits a few minutes at your stop and then has to go on for the other riders. Your driver and the office are one tap away in your dashboard. If you know you’re not going, skip the ride in the app so the van doesn’t wait: missing it without telling us takes 10 points off your monthly score.',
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

  const faresHeading = (
    <SectionHeading
      id="fares-title"
      eyebrow="Transparent pricing"
      title="Clear monthly fares. Zero hidden charges."
      body={flatFare && routes.length > 1 ? 'The same monthly fare to every campus. Pick yours to see what you pay each month.' : 'One monthly fare per route. Pick yours to see what you pay each month.'}
    />
  );

  // One object with an @graph, not a bare list: some readers of this data
  // (browsers, extensions) expect an object and failed on the list.
  const structuredData = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'LocalBusiness',
        name: BRAND.name,
        legalName: BRAND.legalName,
        logo: `${siteUrl()}${BRAND.logoSrc}`,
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
    <div id="top" className="relative min-h-screen overflow-x-clip bg-[#06080c] text-white">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData).replace(/</g, '\\u003c') }}
      />
      <SiteHeader />

      {/* Phones put the fares straight after the area check, then the rest. */}
      <main className="flex flex-col">
        <TransitHero routes={routes} zones={pickupZones} stops={pickupStops} cities={BRAND.cities} registration={BRAND.registration} />

        <TrustStrip className="max-sm:order-2" />

        <CampusCards id="campuses" institutions={institutions} routes={routes} title="Campuses we drive to" className="pt-12 max-sm:order-2 sm:pt-16" />

        <CorridorMap routes={routes} pickupZones={pickupZones} pickupStops={pickupStops} institutions={institutions} className="max-sm:order-2" />

        {/* FARES */}
        <section id="fares" aria-labelledby="fares-title" className="scroll-mt-20 px-5 py-10 max-sm:order-1 sm:px-8 sm:py-16">
          <div className="mx-auto max-w-6xl">
            {!routesAvailable || routes.length === 0 ? (
              <>
                {faresHeading}
                <div className="mt-8 max-w-2xl rounded-2xl border border-amber-300/20 bg-amber-300/5 p-6">
                  <h3 className="font-semibold text-amber-100">
                    {routesAvailable ? 'Fares are being updated' : 'Route prices are temporarily unavailable'}
                  </h3>
                  <p className="mt-2 text-[15px] text-zinc-300">Message the team for a current fare and pickup details.</p>
                  <a className="ee-btn ee-btn-whatsapp mt-4" href={WHATSAPP_GENERAL} target="_blank" rel="noopener noreferrer">
                    <Icon name="whatsapp" size={18} /> Ask for a fare
                  </a>
                </div>
              </>
            ) : (
              <FaresBoard routes={routes} heading={faresHeading} />
            )}
          </div>
        </section>

        <FleetShowcase className="max-sm:order-2" />

        {/* A DAY WITH EAGLES ELITE */}
        <section id="your-day" aria-labelledby="day-title" className="scroll-mt-20 px-5 pb-14 pt-12 max-sm:order-2 sm:px-8 sm:pb-20 sm:pt-4">
          <div className="mx-auto max-w-6xl">
            <Eyebrow as="h2" id="day-title">A day with Eagles Elite</Eyebrow>
            <DayStory />
          </div>
        </section>

        <div className="max-sm:order-2">
          <JoinAndParents />
        </div>

        {/* FAQ, with the ways to reach us */}
        <section id="faq" aria-labelledby="faq-title" className="scroll-mt-20 px-5 pt-14 max-sm:order-2 sm:px-8 sm:pt-20">
          <div className="mx-auto grid max-w-6xl gap-x-12 gap-y-7 lg:grid-cols-[1fr_1.05fr] lg:items-start">
            <div id="contact" className="scroll-mt-24 lg:sticky lg:top-28">
              <SectionHeading id="faq-title" title="Questions riders and parents ask" body="Can’t find yours? Send it to us and a person will answer." />
              <div className="mt-6 flex flex-wrap gap-3">
                <a href={WHATSAPP_GENERAL} target="_blank" rel="noopener noreferrer" className="ee-btn ee-btn-whatsapp">
                  <Icon name="whatsapp" size={19} /> WhatsApp support
                </a>
                <a href={`mailto:${BRAND.email}`} className="ee-btn ee-btn-secondary">
                  <Icon name="mail" size={18} /> Email us
                </a>
              </div>
            </div>
            <div className="divide-y divide-white/10 rounded-2xl border border-white/12 bg-[#121821] px-5">
              {FAQ.map((item, i) => (
                // The first answer (what you pay at the start) is open: it's the most asked.
                <details key={item.q} open={i === 0} className="group [&_summary::-webkit-details-marker]:hidden">
                  <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-3.5 text-[16px] font-medium text-white transition hover:text-yellow-100">
                    {item.q}
                    <Icon name="plus" size={18} className="shrink-0 text-yellow-300 group-open:hidden" />
                    <Icon name="minus" size={18} className="hidden shrink-0 text-yellow-300 group-open:block" />
                  </summary>
                  <p className="ee-enter pb-5 text-[15px] leading-7 text-zinc-300">{item.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <div className="max-sm:order-2">
          <FinalCta fare={fareSummary(routes.map((route) => route.price))} />
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
