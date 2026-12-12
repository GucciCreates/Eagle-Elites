import type { Metadata } from 'next';
import { cacheLife } from 'next/cache';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import SiteFooter from '@/components/marketing/site-footer';
import SiteHeader from '@/components/marketing/site-header';
import Icon from '@/components/ui/icons';
import { BRAND, whatsappLink } from '@/lib/brand';
import FaresBoard from '@/components/marketing/fare-calculator';
import { CampusCards, FinalCta, HowItWorks, ParentsSection, SectionHeading, TrustStrip, fareSummary } from '@/components/marketing/sections';
import WhatsAppDemo from '@/components/marketing/whatsapp-demo';
import { formatPkr } from '@/lib/onboarding/pricing';
import { placeMatches, routeEnds } from '@/lib/public/coverage';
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
  // Routes whose destination names this campus, e.g. "Rawalpindi → H-11 / NUST".
  const direct = data.routes.filter((route) => {
    const to = routeEnds(route.name).to ?? route.name;
    return placeMatches(to, short) || placeMatches(to, name);
  });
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
  const cities = BRAND.cities;
  const placeList = cities.length > 1 ? `${cities.slice(0, -1).join(', ')} and ${cities.at(-1)}` : cities[0];

  return (
    <div id="top" className="relative min-h-screen overflow-x-clip bg-[#070b10] text-white">
      <SiteHeader />
      <main>
        {/* HERO: the same promise as the home page, for this campus */}
        <section className="relative isolate overflow-hidden">
          <div aria-hidden="true" className="pointer-events-none absolute inset-[-20%] -z-10 opacity-70 blur-[70px]">
            <span className="ee-aurora-a absolute left-[55%] top-[12%] h-[52%] w-[46%] rounded-full bg-[radial-gradient(circle,rgba(240,201,74,0.38),transparent_65%)]" />
            <span className="ee-aurora-b absolute left-[66%] top-[44%] h-[46%] w-[40%] rounded-full bg-[radial-gradient(circle,rgba(232,140,60,0.22),transparent_65%)]" />
          </div>
          <div className="mx-auto grid max-w-7xl gap-12 px-5 pb-14 pt-6 sm:px-8 sm:pt-12 lg:grid-cols-[1.08fr_0.92fr] lg:items-center lg:gap-14 lg:pb-20">
            <div className="ee-stagger min-w-0">
              <nav aria-label="Breadcrumb" className="text-[13px] text-zinc-400">
                <Link href="/" className="hover:text-white">Home</Link>
                <span aria-hidden="true" className="mx-1.5 text-zinc-600">/</span>
                <span className="font-semibold text-yellow-200" aria-current="page">{campus.short}</span>
              </nav>
              <h1 className="ee-display mt-5 max-w-[15ch] text-[2.6rem] text-white sm:text-[3.6rem] xl:text-[4.2rem]">
                Your daily ride to <span className="text-yellow-300">{campus.short}</span>, handled.
              </h1>
              <p className="mt-5 max-w-xl text-[17px] leading-7 text-zinc-300 sm:text-lg sm:leading-8">
                Door-to-campus vans for {campus.name} students and staff from {placeList}, with your driver named before every trip.
              </p>
              {fare && (
                <p className="mt-4 inline-flex items-center gap-2 rounded-full border border-yellow-300/25 bg-yellow-300/[0.07] px-3.5 py-1.5 text-[15px] font-semibold text-yellow-100">
                  <Icon name="wallet" size={16} className="text-yellow-300" />
                  {fare}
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
              <div className="mt-10 lg:hidden">
                <WhatsAppDemo variant="compact" campus={campus.short} />
              </div>
            </div>
            <div className="ee-enter hidden [animation-delay:120ms] lg:block">
              <WhatsAppDemo campus={campus.short} />
            </div>
          </div>
        </section>

        <TrustStrip />

        {/* FARES for this campus (or every route, if none names it) */}
        <section id="campus-fares" aria-labelledby="campus-fares-title" className="scroll-mt-20 px-5 py-16 sm:px-8 sm:py-20">
          <div className="mx-auto grid max-w-7xl gap-10 lg:grid-cols-[0.8fr_1.2fr] lg:gap-16">
            <div>
              <SectionHeading
                id="campus-fares-title"
                title={campus.direct.length ? `Fares to ${campus.short}` : 'Our routes'}
                body={
                  campus.direct.length
                    ? campus.direct.length > 1
                      ? 'Pick your campus and add AC to see your exact first payment.'
                      : 'Add AC to see your exact first payment.'
                    : `Ask us which route stops closest to ${campus.name}. We’ll confirm the exact pickup point and timings.`
                }
              />
              <p className="mt-6 text-[15px] text-zinc-400">
                <Link href="/#home" className="font-semibold text-yellow-200 underline-offset-4 hover:underline">Check if your area is covered</Link>
              </p>
            </div>
            {list.length ? (
              <FaresBoard routes={list} />
            ) : (
              <div className="rounded-2xl border border-amber-300/20 bg-amber-300/5 p-6">
                <h3 className="font-semibold text-amber-100">Fares are being updated</h3>
                <p className="mt-2 text-[15px] text-zinc-300">Message the team for a current fare and pickup details.</p>
                <a href={ask} target="_blank" rel="noopener noreferrer" className="ee-btn ee-btn-whatsapp mt-4">
                  <Icon name="whatsapp" size={18} /> Ask for a fare
                </a>
              </div>
            )}
          </div>
        </section>

        <HowItWorks id="campus-steps" />
        <CampusCards
          institutions={campus.institutions}
          exclude={campus.name}
          title="Other campuses we drive to"
          className="border-t border-white/[0.07] bg-[#0a0e14] px-5 py-14 sm:px-8"
        />
        <ParentsSection id="campus-parents" />
        <FinalCta title={`Reserve your seat to ${campus.short}.`} fare={fare} />
      </main>
      <SiteFooter whatsapp={ask} />
    </div>
  );
}
