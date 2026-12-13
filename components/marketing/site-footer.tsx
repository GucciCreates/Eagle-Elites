import Link from 'next/link';
import MobileActionBar from '@/components/marketing/mobile-action-bar';
import { Emblem } from '@/components/brand/logo';
import { BRAND, WHATSAPP_GENERAL } from '@/lib/brand';

const linkClass = 'inline-flex min-h-8 items-center rounded-md text-zinc-300 transition hover:text-white';

/** One-line footer plus the always-reachable WhatsApp actions, shared by public pages. */
export default function SiteFooter({ whatsapp = WHATSAPP_GENERAL }: { whatsapp?: string }) {
  return (
    <>
      <footer className="px-5 pb-32 sm:px-8 md:pb-10">
        <div className="mx-auto flex max-w-6xl flex-col gap-4 border-t border-white/10 pt-7 text-[14px] lg:flex-row lg:items-start lg:justify-between">
          <div className="flex items-center gap-3.5">
            <Emblem width={52} />
            <div className="min-w-0">
              <p className="text-zinc-200">{BRAND.name} · {BRAND.registration}</p>
              <p className="mt-1 text-[13px] text-zinc-400">© {new Date().getFullYear()} {BRAND.legalName}</p>
            </div>
          </div>
          <nav aria-label="Footer" className="flex flex-wrap gap-x-6 gap-y-1">
            <Link href="/#campuses" className={linkClass}>Campuses</Link>
            <Link href="/#fares" className={linkClass}>Fares</Link>
            <Link href="/#faq" className={linkClass}>FAQ</Link>
            <a href={whatsapp} target="_blank" rel="noopener noreferrer" className={linkClass}>WhatsApp</a>
            <a href={`mailto:${BRAND.email}`} className={linkClass}>Email</a>
            <Link prefetch={false} href="/auth/login" className={linkClass}>Log in</Link>
            <Link prefetch={false} href="/staff" className={linkClass}>Staff</Link>
          </nav>
        </div>
      </footer>

      {/* On phones WhatsApp and Reserve stay one tap away; desktop has them in the header. */}
      <MobileActionBar whatsapp={whatsapp} />
    </>
  );
}
