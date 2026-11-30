import Link from 'next/link';
import Logo from '@/components/brand/logo';
import Icon from '@/components/ui/icons';
import { BRAND, WHATSAPP_GENERAL } from '@/lib/brand';

/** Footer plus the always-reachable WhatsApp actions, shared by public pages. */
export default function SiteFooter({ whatsapp = WHATSAPP_GENERAL }: { whatsapp?: string }) {
  return (
    <>
      <footer className="border-t border-white/10 px-5 pb-28 pt-10 sm:px-8 md:pb-10">
        <div className="mx-auto flex max-w-7xl flex-col gap-8 md:flex-row md:items-start md:justify-between">
          <div>
            <Logo />
            <p className="mt-4 text-sm font-semibold text-zinc-300">{BRAND.legalName}</p>
            <p className="mt-1 text-[13px] text-zinc-400">{BRAND.registration}</p>
            <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(BRAND.address)}`} target="_blank" rel="noopener noreferrer" className="mt-3 flex max-w-xs items-start gap-2 text-[13px] leading-5 text-zinc-300 hover:text-white">
              <Icon name="pin" size={16} className="mt-0.5 shrink-0 text-yellow-200" />
              {BRAND.address}
            </a>
            <a href={`mailto:${BRAND.email}`} className="mt-2 flex items-center gap-2 text-[13px] text-zinc-300 hover:text-white">
              <Icon name="mail" size={16} className="shrink-0 text-yellow-200" />
              {BRAND.email}
            </a>
            <p className="mt-4 text-[13px] text-zinc-500">© {new Date().getFullYear()} {BRAND.name}. All rights reserved.</p>
          </div>
          <nav aria-label="Footer" className="grid grid-cols-2 gap-x-12 gap-y-1 text-[15px] text-zinc-300">
            <Link prefetch={false} href="/auth/signup" className="py-2 hover:text-white">Reserve a seat</Link>
            <Link prefetch={false} href="/auth/login" className="py-2 hover:text-white">Rider login</Link>
            <Link href="/#faq" className="py-2 hover:text-white">FAQ</Link>
            <a href="#top" className="py-2 hover:text-white">Back to top</a>
            <p className="col-span-2 mt-3 text-[13px] text-zinc-500">
              Staff:{' '}
              <Link prefetch={false} href="/driver/login" className="text-zinc-300 hover:text-white">Driver login</Link>
              {' · '}
              <Link prefetch={false} href="/admin/login" className="text-zinc-300 hover:text-white">Admin login</Link>
            </p>
          </nav>
        </div>
      </footer>

      {/* On phones WhatsApp and Reserve stay one tap away; desktop has them in the header. */}
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-[#070b10]/95 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur-xl md:hidden">
        <div className="grid grid-cols-2 gap-2">
          <a href={whatsapp} target="_blank" rel="noopener noreferrer" className="ee-btn ee-btn-whatsapp">
            <Icon name="whatsapp" size={20} /> WhatsApp
          </a>
          <Link prefetch={false} href="/auth/signup" className="ee-btn ee-btn-primary">
            Reserve my seat
          </Link>
        </div>
      </div>
    </>
  );
}
