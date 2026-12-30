import type { Metadata } from 'next';
import { cacheLife } from 'next/cache';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import SiteFooter from '@/components/marketing/site-footer';
import SiteHeader from '@/components/marketing/site-header';
import Icon from '@/components/ui/icons';
import { BRAND, whatsappLink } from '@/lib/brand';
import FaresBoard from '@/components/marketing/fare-calculator';
import HeroBackdrop from '@/components/marketing/hero-backdrop';
import StudentAppPreview from '@/components/marketing/student-app-preview';
import { CampusCards, FinalCta, JoinAndParents, SectionHeading, TrustStrip } from '@/components/marketing/sections';
import { formatPkr } from '@/lib/onboarding/pricing';
import { routesToCampus, timeWindow } from '@/lib/public/campus-routes';
import { fareSummary } from '@/lib/public/fare-summary';
import { institutionShortName, slugify } from '@/lib/public/institutions';
import { getLandingData, type LiveRoute } from '@/lib/public/landing-data';

type Params = { slug: string };

export async function generateStaticParams(): Promise<Params[]> {
  const { institutions } = await getLandingData();
  return institutions.map((name) => ({ slug: slugify(name) }));
}

async function loadCampus(slug: string) {
  'use cache';
  cacheLife('minutes');
  const data = await getLandingData();
  const name = data.institutions.find((item) => slugify(item) === slug);
  if (!name) return null;
  const short = institutionShortName(name);
  const direct = routesToCampus(name, data.routes);
  return { name, short, direct, routes: data.routes, institutions: data.institutions };
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const campus = await loadCampus((await params).slug);
  if (!campus) return {};
  const from = campus.direct.length ? Math.min(...campus.direct.map((r) => r.price)) : null;
  return {
    title: `Transport to ${campus.short}`,
    description: `Daily student and staff transport to ${campus.name} from ${BRAND.cities.join(', ')}.${from !== null ? ` Monthly fares from ${formatPkr(from)}.` : ''} Reserve your seat with ${BRAND.name}.`,
    alternates: { canonical: `/campus/${(await params).slug}` },
  };
}

export default async function CampusPage({ params }: { params: Promise<Params> }) {
  'use cache';
  cacheLife('minutes');
  const { slug } = await params;
  const campus = await loadCampus(slug);
  if (!campus) notFound();

  const list: LiveRoute[] = campus.direct.length ? campus.direct : campus.routes;
  const ask = whatsappLink(`Hi Eagles Elite, I study at ${campus.name}. Which route and pickup point suits me?`);
  const fare = fareSummary(list.map((route) => route.price));
  const pickups = timeWindow(campus.direct.flatMap((route) => route.times?.pickup ?? []));
  const cities = BRAND.cities;
  const placeList = cities.length > 1 ? `${cities.slice(0, -1).join(', ')} and ${cities.at(-1)}` : cities[0];

  const faresHeading = (
    <div>
      <SectionHeading
        id="campus-fares-title"
        title={campus.direct.length ? `Fares to ${campus.short}` : 'Our routes'}
        body={
          campus.direct.length
            ? campus.direct.length > 1
              ? 'Pick a route to see your monthly fare.'
              : 'One clear monthly fare, no add-ons.'
            : `Ask us which route stops closest to ${campus.name}. We’ll confirm the exact pickup point and timings.`
        }
      />
      <p className="mt-3 text-[14.5px]">
        <Link href="/#home" className="font-semibold text-[#1F6F99] underline decoration-[#2FA6DE]/60 underline-offset-4 hover:text-[#101418]">
          Check if your area is covered
        </Link>
      </p>
    </div>
  );

  return (
    <div id="top" className="relative min-h-screen overflow-x-clip bg-[#FBFAF6] text-[#101418]">
      <SiteHeader />
      <main>
        {/* Brand Landscape campus hero */}
        <section className="relative isolate -mt-[4.25rem] overflow-hidden pt-[4.25rem] sm:-mt-[5rem] sm:pt-[5rem]">
          <HeroBackdrop />
          <div className="mx-auto grid max-w-6xl gap-12 px-5 pb-28 pt-6 sm:px-8 sm:pb-[calc(11.2vw+1.25rem)] sm:pt-10 lg:grid-cols-[1.15fr_0.85fr] lg:items-center lg:gap-12">
            <div className="ee-stagger min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <nav aria-label="Breadcrumb" className="text-[14px] text-[#56606B]">
                  <Link href="/" className="-my-3 inline-block py-3 transition-colors hover:text-[#101418]">Home</Link>
                  <span aria-hidden="true" className="mx-1.5 text-[#56606B]">/</span>
                  <Link href="/#fares" className="-my-3 inline-block py-3 transition-colors hover:text-[#101418]">Campuses</Link>
                  <span aria-hidden="true" className="mx-1.5 text-[#56606B]">/</span>
                  <span className="font-semibold text-[#101418]" aria-current="page">{campus.short}</span>
                </nav>
                {campus.institutions.length > 1 && (
                  <a
                    href="#other-campuses"
                    className="inline-flex min-h-9 items-center gap-1 rounded-full border border-[#E4E2DC] bg-white/85 px-3 text-[13px] font-semibold text-[#1F6F99] transition-colors hover:border-[#CFCBC0] hover:bg-white hover:text-[#101418]"
                  >
                    Switch campus
                  </a>
                )}
              </div>
              <h1 className="ee-display mt-5 max-w-[15ch] text-[2.65rem] !leading-[1.05] text-[#101418] sm:text-[3.5rem] xl:text-[4rem]">
                Your daily ride to{' '}
                <span className="ee-gold-swash text-[#101418]">{campus.short}</span>
                , handled.
              </h1>
              <p className="mt-5 max-w-xl text-[16.5px] leading-7 text-[#56606B] sm:text-[17.5px]">
                Daily vans to {campus.name} for students and staff from {placeList}. Choose your times for each day, and see your stop and when to be there.
              </p>
              {fare && (
                <p className="mt-4 text-[16px] text-[#56606B] sm:text-[17px]">
                  <span>
                    <span className="font-semibold text-[#101418]">{fare}</span>
                    {pickups && <> · morning pickups <span className="whitespace-nowrap">{pickups}</span></>}
                  </span>
                </p>
              )}
              <div className="mt-8 flex flex-col gap-3 sm:flex-row" data-page-cta>
                <Link prefetch={false} href="/auth/signup" className="ee-btn ee-btn-sun ee-btn-lg">
                  Reserve my seat <Icon name="arrow-right" size={18} />
                </Link>
                <a href={ask} target="_blank" rel="noopener noreferrer" className="ee-btn ee-btn-ink-outline ee-btn-lg bg-white">
                  <Icon name="whatsapp" size={19} className="text-[#1E9B47]" /> Which route suits me?
                </a>
              </div>
            </div>
            <div className="ee-enter hidden [animation-delay:120ms] lg:block">
              <StudentAppPreview campus={campus.short} />
            </div>
          </div>
        </section>

        <TrustStrip />

        <section id="campus-fares" aria-labelledby="campus-fares-title" className="scroll-mt-24 px-5 py-12 sm:px-8 sm:py-16">
          <div className="mx-auto max-w-6xl">
            {list.length ? (
              <FaresBoard routes={list} heading={faresHeading} />
            ) : (
              <>
                {faresHeading}
                <div className="mt-8 max-w-2xl rounded-2xl border border-[#F4B400]/40 bg-[#FFF6DB] p-6">
                  <h3 className="font-semibold text-[#101418]">Fares are being updated</h3>
                  <p className="mt-2 text-[15px] text-[#56606B]">Message the team for a current fare and pickup details.</p>
                  <a href={ask} target="_blank" rel="noopener noreferrer" className="ee-btn ee-btn-whatsapp mt-4">
                    <Icon name="whatsapp" size={18} /> Ask for a fare
                  </a>
                </div>
              </>
            )}
          </div>
        </section>

        <JoinAndParents stepsId="campus-steps" parentsId="campus-parents" />
        <CampusCards
          id="other-campuses"
          institutions={campus.institutions}
          routes={campus.routes}
          exclude={campus.name}
          title="Other campuses we drive to"
          className="pt-14 sm:pt-20"
        />
        <FinalCta title={`Reserve your seat to ${campus.short}.`} fare={fare} />
      </main>
      <SiteFooter whatsapp={ask} />
    </div>
  );
}
