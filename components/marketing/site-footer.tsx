import Link from 'next/link';
import BrandStripe from '@/components/marketing/brand-stripe';
import MobileActionBar from '@/components/marketing/mobile-action-bar';
import { Emblem } from '@/components/brand/logo';
import { BRAND, WHATSAPP_GENERAL } from '@/lib/brand';

const linkClass = 'inline-flex min-h-11 items-center rounded-md text-[#56606B] transition-colors hover:text-[#101418]';

/** Brand Landscape footer topped with the 4-color seal stripe, plus the phone action bar. */
export default function SiteFooter({ whatsapp = WHATSAPP_GENERAL }: { whatsapp?: string }) {
  return (
    <>
      <footer className="px-5 pb-32 sm:px-8 md:pb-10">
        <div className="mx-auto max-w-6xl overflow-hidden rounded-t-md">
          <BrandStripe className="mb-8 !h-[3px] rounded-full" />
          <div className="flex flex-col gap-5 text-[14px] lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-center gap-3.5">
              <Emblem width={40} />
              <div className="min-w-0">
                <p className="font-medium text-[#101418]">
                  {BRAND.name} <span className="font-normal text-[#56606B]">· {BRAND.registration}</span>
                </p>
                <p className="mt-0.5 text-[13px] text-[#56606B]">
                  © {new Date().getFullYear()} {BRAND.legalName}
                </p>
              </div>
            </div>
            <nav aria-label="Footer" className="flex flex-wrap gap-x-6">
              <Link href="/#fares" className={linkClass}>Campuses &amp; fares</Link>
              <Link href="/#fleet" className={linkClass}>Fleet</Link>
              <Link href="/#faq" className={linkClass}>FAQ</Link>
              <a href={whatsapp} target="_blank" rel="noopener noreferrer" className={linkClass}>WhatsApp</a>
              <a href={`mailto:${BRAND.email}`} className={linkClass}>Email</a>
              <Link prefetch={false} href="/privacy" className={linkClass}>Privacy</Link>
              <Link prefetch={false} href="/auth/login" className={linkClass}>Log in</Link>
              <Link prefetch={false} href="/staff" className={linkClass}>Staff</Link>
            </nav>
          </div>
        </div>
      </footer>

      <MobileActionBar whatsapp={whatsapp} />
    </>
  );
}
