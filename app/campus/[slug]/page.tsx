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
import { CampusCards, FinalCta, JoinAndParents, SectionHeading, TrustStrip } from '@/components/marketing/sections';
import WhatsAppDemo from '@/components/marketing/whatsapp-demo';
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
  const ask = whatsappLink(`Hi Eagle Elites, I study at ${campus.name}. Which route and pickup point suits me?`);
  const fare = fareSummary(list.map((route) => route.price));
  const pickups = timeWindow(campus.direct.flatMap((route) => route.times?.pickup ?? []));
  const cities = BRAND.cities;
  const placeList = cities.length > 1 ? `${cities.slice(0, -1).join(', ')} and ${cities.at(-1)}` : cities[0];

  const faresHeading = (
    <div>
      <SectionHeading
        id="campus-fares-title"
        eyebrow="Transparent pricing"
        title={campus.direct.length ? `Fares to ${campus.short}` : 'Our routes'}
        body={
          campus.direct.length
            ? campus.direct.length > 1
              ? 'Pick your campus and add AC to see your exact first payment.'
              : 'Add AC to see your exact first payment.'
            : `Ask us which route stops closest to ${campus.name}. We’ll confirm the exact pickup point and timings.`
        }
      />
      <p className="mt-3 text-[15px]">
        <Link href="/#home" className="font-semibold text-yellow-200 underline-offset-4 hover:underline">Check if your area is covered</Link>
      </p>
    </div>
  );

  return (
    <div id="top" className="relative min-h-screen overflow-x-clip bg-[#06080c] text-white">
      <SiteHeader />
      <main>
        {/* HERO: the same promise as the home page, for this campus */}
        <section className="relative isolate -mt-[4.25rem] overflow-hidden pt-[4.25rem] sm:-mt-[5.25rem] sm:pt-[5.25rem]">
          <HeroBackdrop />
          <div className="mx-auto grid max-w-[76rem] gap-12 px-5 pb-12 pt-7 sm:px-8 sm:pt-12 lg:grid-cols-[1.12fr_0.88fr] lg:items-center lg:gap-12 lg:pb-16">
            <div className="ee-stagger min-w-0">
              <nav aria-label="Breadcrumb" className="text-[13px] text-zinc-400">
                <Link href="/" className="hover:text-white">Home</Link>
                <span aria-hidden="true" className="mx-1.5 text-zinc-600">/</span>
                <span className="font-semibold text-yellow-200" aria-current="page">{campus.short}</span>
              </nav>
              <h1 className="ee-display mt-5 max-w-[15ch] text-[2.6rem] text-white sm:text-[3.6rem] xl:text-[4.2rem]">
                Your daily ride to <span className="text-yellow-400">{campus.short}</span>, handled.
              </h1>
              <p className="mt-5 max-w-xl text-[17px] leading-7 text-zinc-300 sm:text-lg sm:leading-8">
                Door-to-campus vans for {campus.name} students and staff from {placeList}, with live van tracking and your driver named before every trip.
              </p>
              {fare && (
                <p className="mt-5 inline-flex flex-wrap items-center gap-x-2.5 rounded-full border border-white/12 bg-white/[0.04] px-3.5 py-1.5 text-[14.5px] text-zinc-300">
                  <span aria-hidden="true" className="h-2 w-2 rounded-full bg-yellow-400" />
                  <span><span className="font-semibold text-white">{fare}</span>{pickups && ` · morning pickups ${pickups}`}</span>
                </p>
              )}
              <div className="mt-8 flex flex-col gap-3 sm:flex-row" data-page-cta>
                <Link prefetch={false} href="/auth/signup" className="ee-btn ee-btn-primary ee-btn-lg">
                  Reserve my seat <Icon name="arrow-right" size={18} />
                </Link>
                <a href={ask} target="_blank" rel="noopener noreferrer" className="ee-btn ee-btn-secondary ee-btn-lg">
                  <Icon name="whatsapp" size={20} className="text-[#25d366]" /> Which route suits me?
                </a>
              </div>
            </div>
            <div className="ee-enter hidden [animation-delay:120ms] lg:block">
              <WhatsAppDemo campus={campus.short} />
            </div>
          </div>
        </section>

        <TrustStrip />

        {/* FARES for this campus (or every route, if none names it) */}
        <section id="campus-fares" aria-labelledby="campus-fares-title" className="scroll-mt-20 px-5 py-12 sm:px-8 sm:py-16">
          <div className="mx-auto max-w-6xl">
            {list.length ? (
              <FaresBoard routes={list} heading={faresHeading} />
            ) : (
              <>
                {faresHeading}
                <div className="mt-8 max-w-2xl rounded-2xl border border-amber-300/20 bg-amber-300/5 p-6">
                  <h3 className="font-semibold text-amber-100">Fares are being updated</h3>
                  <p className="mt-2 text-[15px] text-zinc-300">Message the team for a current fare and pickup details.</p>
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
