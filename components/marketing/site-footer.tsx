import Link from 'next/link';
import MobileActionBar from '@/components/marketing/mobile-action-bar';
import { BRAND, WHATSAPP_GENERAL } from '@/lib/brand';

const linkClass = 'rounded-md text-zinc-400 transition hover:text-white';

/** Small centred footer plus the always-reachable WhatsApp actions, shared by public pages. */
export default function SiteFooter({ whatsapp = WHATSAPP_GENERAL }: { whatsapp?: string }) {
  return (
    <>
      <footer className="px-5 pb-28 pt-12 text-center md:pb-10">
        <div className="mx-auto max-w-3xl">
          <a href="#top" aria-label="Back to top" className="inline-flex rounded-full">
            {/* eslint-disable-next-line @next/next/no-img-element -- SVG brand file */}
            <img src={BRAND.logoSrc} alt="" width={32} height={32} className="h-8 w-8 rounded-xl" />
          </a>
          <nav aria-label="Footer" className="mt-4 flex flex-wrap justify-center gap-x-5 gap-y-2 text-[13px]">
            <Link href="/#fares" className={linkClass}>Fares</Link>
            <Link href="/#faq" className={linkClass}>FAQ</Link>
            <a href={whatsapp} target="_blank" rel="noopener noreferrer" className={linkClass}>WhatsApp</a>
            <a href={`mailto:${BRAND.email}`} className={linkClass}>Email</a>
            <Link prefetch={false} href="/auth/login" className={linkClass}>Log in</Link>
          </nav>
          <p className="mt-4 text-[12px] text-zinc-500">{BRAND.cities.join('  ·  ')}</p>
          <p className="mt-1 text-[11px] text-zinc-400">
            © {new Date().getFullYear()} {BRAND.legalName} · {BRAND.registration}
          </p>
          <p className="mt-2 text-[11px] text-zinc-400">
            Staff:{' '}
            <Link prefetch={false} href="/driver/login" className="text-zinc-500 hover:text-white">Driver</Link>
            {' · '}
            <Link prefetch={false} href="/admin/login" className="text-zinc-500 hover:text-white">Admin</Link>
          </p>
        </div>
      </footer>

      {/* On phones WhatsApp and Reserve stay one tap away; desktop has them in the header. */}
      <MobileActionBar whatsapp={whatsapp} />
    </>
  );
}
