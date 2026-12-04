import Link from 'next/link';
import Logo from '@/components/brand/logo';
import MobileActionBar from '@/components/marketing/mobile-action-bar';
import Icon from '@/components/ui/icons';
import { BRAND, CONTACTS, WHATSAPP_GENERAL } from '@/lib/brand';

const LICENCE = BRAND.registration.match(/\d+/)?.[0] ?? '';

/** Decorative barcode drawn from the licence number, so it's the same on every visit. */
function Barcode({ seed }: { seed: string }) {
  const bars: { x: number; w: number }[] = [];
  let x = 0;
  for (const digit of `${seed}${seed.split('').reverse().join('')}${seed}`) {
    const d = Number(digit) || 1;
    const w = 1 + (d % 3);
    bars.push({ x, w });
    x += w + 1 + (d % 2);
  }
  return (
    <svg aria-hidden="true" viewBox={`0 0 ${x} 24`} preserveAspectRatio="none" className="h-9 w-full text-zinc-300/70">
      {bars.map((b, i) => (
        <rect key={i} x={b.x} y={0} width={b.w} height={24} fill="currentColor" />
      ))}
    </svg>
  );
}

function FooterLinks({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="font-mono text-[11px] uppercase tracking-[0.22em] text-yellow-200/80">{title}</p>
      <ul className="mt-3 grid gap-0.5 text-[15px]">{children}</ul>
    </div>
  );
}

const linkClass = 'group inline-flex min-h-10 items-center gap-2 text-zinc-300 transition hover:text-white';
const Arrow = () => <Icon name="arrow-right" size={14} className="-translate-x-1 text-yellow-200 opacity-0 transition group-hover:translate-x-0 group-hover:opacity-100" />;

/** Footer plus the always-reachable WhatsApp actions, shared by public pages. */
export default function SiteFooter({ whatsapp = WHATSAPP_GENERAL }: { whatsapp?: string }) {
  const year = new Date().getFullYear();
  return (
    <>
      <footer className="relative isolate overflow-hidden border-t border-white/[0.07] bg-[#06090d] pb-28 md:pb-0">
        <div aria-hidden="true" className="pointer-events-none absolute left-1/2 top-0 -z-10 h-72 w-[70rem] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(closest-side,rgba(232,187,64,0.14),transparent)]" />

        {/* The road: a van drives the dashed line along the top of the footer. */}
        <div aria-hidden="true" className="relative h-10 overflow-hidden">
          <span className="ee-ftr-lane absolute inset-x-0 top-1/2 h-[2px] -translate-y-1/2" />
          <span className="ee-ftr-van ee-motion-only absolute top-1/2 -translate-y-1/2 text-yellow-300 drop-shadow-[0_0_10px_rgba(241,207,108,0.6)]">
            <Icon name="van" size={22} />
          </span>
        </div>

        <div className="mx-auto max-w-7xl px-5 pt-6 sm:px-8">
          {/* Boarding pass */}
          <div className="relative grid overflow-hidden rounded-[28px] border border-white/10 bg-[linear-gradient(135deg,#0f151e,#0a0f15)] shadow-[0_30px_80px_rgba(0,0,0,0.45)] md:grid-cols-[minmax(17rem,0.8fr)_auto_2fr]">
            {/* Stub */}
            <div className="relative p-6 sm:p-8">
              <Logo />
              <p className="mt-5 text-sm font-semibold leading-snug text-zinc-200">{BRAND.legalName}</p>
              <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 font-mono text-[11px] uppercase tracking-[0.16em]">
                <div>
                  <dt className="text-zinc-500">Licence</dt>
                  <dd className="mt-1 text-[13px] tracking-[0.2em] text-yellow-200">{LICENCE}</dd>
                </div>
                <div>
                  <dt className="text-zinc-500">Registered</dt>
                  <dd className="mt-1 text-[13px] text-zinc-200">SECP</dd>
                </div>
                <div className="col-span-2">
                  <dt className="text-zinc-500">For</dt>
                  <dd className="mt-1 text-[13px] normal-case tracking-normal text-zinc-200">{BRAND.tagline}</dd>
                </div>
              </dl>
              <div className="mt-6">
                <Barcode seed={LICENCE || '0'} />
              </div>
            </div>

            {/* Perforation */}
            <div aria-hidden="true" className="relative hidden w-8 md:block">
              <span className="absolute -top-4 left-1/2 h-8 w-8 -translate-x-1/2 rounded-full border border-white/10 bg-[#06090d]" />
              <span className="absolute -bottom-4 left-1/2 h-8 w-8 -translate-x-1/2 rounded-full border border-white/10 bg-[#06090d]" />
              <span className="absolute inset-y-6 left-1/2 border-l-2 border-dashed border-white/12" />
            </div>
            <div aria-hidden="true" className="relative mx-6 h-px border-t-2 border-dashed border-white/12 md:hidden">
              <span className="absolute -left-10 top-1/2 h-8 w-8 -translate-y-1/2 rounded-full border border-white/10 bg-[#06090d]" />
              <span className="absolute -right-10 top-1/2 h-8 w-8 -translate-y-1/2 rounded-full border border-white/10 bg-[#06090d]" />
            </div>

            {/* Main ticket */}
            <nav aria-label="Footer" className="grid gap-8 p-6 sm:grid-cols-3 sm:p-8">
              <FooterLinks title="Ride">
                <li><Link prefetch={false} href="/auth/signup" className={linkClass}>Reserve a seat <Arrow /></Link></li>
                <li><Link href="/#fares" className={linkClass}>Fares <Arrow /></Link></li>
                <li><Link href="/#how-it-works" className={linkClass}>How it works <Arrow /></Link></li>
                <li><Link prefetch={false} href="/auth/login" className={linkClass}>Rider login <Arrow /></Link></li>
              </FooterLinks>
              <FooterLinks title="Help">
                <li><Link href="/#faq" className={linkClass}>FAQ <Arrow /></Link></li>
                <li><Link href="/#parents" className={linkClass}>For parents <Arrow /></Link></li>
                <li>
                  <a href={whatsapp} target="_blank" rel="noopener noreferrer" className={linkClass}>
                    <Icon name="whatsapp" size={16} className="text-[#25d366]" /> WhatsApp us
                  </a>
                </li>
                <li>
                  <a href={`mailto:${BRAND.email}`} className={`${linkClass} break-all`}>
                    <Icon name="mail" size={16} className="shrink-0 text-yellow-200" /> {BRAND.email}
                  </a>
                </li>
              </FooterLinks>
              <FooterLinks title="Call or visit">
                {CONTACTS.map((c) => (
                  <li key={c.e164}>
                    <a href={`tel:+${c.e164}`} className={`${linkClass} w-full justify-between gap-3`}>
                      <span>{c.name}</span>
                      <span className="font-mono text-[13px] text-yellow-200">{c.display}</span>
                    </a>
                  </li>
                ))}
                <li className="mt-1">
                  <a
                    href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(BRAND.address)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-start gap-2 py-1 text-[13px] leading-5 text-zinc-400 transition hover:text-white"
                  >
                    <Icon name="pin" size={16} className="mt-0.5 shrink-0 text-yellow-200" />
                    {BRAND.address}
                  </a>
                </li>
              </FooterLinks>
            </nav>
          </div>

          {/* Service line and staff links */}
          <div className="mt-8 flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
            <p className="flex flex-wrap items-center gap-x-3 gap-y-2 text-[13px] text-zinc-400">
              <span className="font-mono text-[11px] uppercase tracking-[0.22em] text-zinc-500">Serving</span>
              {BRAND.cities.map((city, i) => (
                <span key={city} className="flex items-center gap-2 sm:gap-3">
                  {i > 0 && <span aria-hidden="true" className="h-px w-4 bg-gradient-to-r from-yellow-300/60 to-yellow-300/10 sm:w-6" />}
                  <span className="flex items-center gap-2">
                    <span aria-hidden="true" className="h-2 w-2 rounded-full border-2 border-yellow-300" />
                    <span className="text-zinc-300">{city}</span>
                  </span>
                </span>
              ))}
            </p>
            <p className="text-[13px] text-zinc-500">
              Staff:{' '}
              <Link prefetch={false} href="/driver/login" className="text-zinc-300 underline-offset-4 hover:text-white hover:underline">Driver login</Link>
              {' · '}
              <Link prefetch={false} href="/admin/login" className="text-zinc-300 underline-offset-4 hover:text-white hover:underline">Admin login</Link>
            </p>
          </div>
        </div>

        <div className="mx-auto mt-8 flex max-w-7xl items-center justify-between gap-4 border-t border-white/[0.06] px-5 pt-5 sm:px-8">
          <p className="text-[13px] text-zinc-500">© {year} {BRAND.name}. All rights reserved.</p>
          <a href="#top" className="group inline-flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-full border border-white/10 bg-white/[0.03] px-4 text-[13px] text-zinc-300 transition hover:border-yellow-200/40 hover:text-white">
            Back to top
            <Icon name="arrow-right" size={14} className="-rotate-90 text-yellow-200 transition group-hover:-translate-y-0.5" />
          </a>
        </div>

        {/* Big wordmark, sinking below the edge like a van over the horizon. */}
        <div aria-hidden="true" className="ee-ftr-horizon pointer-events-none mt-6 select-none overflow-hidden">
          <p className="ee-ftr-wordmark whitespace-nowrap text-center font-extrabold uppercase leading-none tracking-[-0.04em]">{BRAND.name}</p>
        </div>
      </footer>

      {/* On phones WhatsApp and Reserve stay one tap away; desktop has them in the header. */}
      <MobileActionBar whatsapp={whatsapp} />
    </>
  );
}
