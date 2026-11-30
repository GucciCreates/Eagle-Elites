'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import Icon from '@/components/ui/icons';
import { useSessionDestination } from '@/lib/auth/use-session-destination';

/** Elements that already show the Reserve action; the bar hides while one is on screen. */
const PAGE_CTA = '[data-page-cta]';

/**
 * Phones only: a floating dock with one clear action (Reserve) and WhatsApp
 * as a small round button beside it. It steps aside while the page's own
 * Reserve button is on screen, so the two never show at once.
 */
export default function MobileActionBar({ whatsapp }: { whatsapp: string }) {
  const session = useSessionDestination();
  const signedIn = session.state === 'signed-in';
  const [shown, setShown] = useState(true);

  useEffect(() => {
    const targets = document.querySelectorAll(PAGE_CTA);
    if (!targets.length) return;
    const visible = new Set<Element>();
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => (entry.isIntersecting ? visible.add(entry.target) : visible.delete(entry.target)));
      setShown(visible.size === 0);
    });
    targets.forEach((target) => observer.observe(target));
    return () => observer.disconnect();
  }, []);

  return (
    <div
      className={`fixed inset-x-0 bottom-0 z-40 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] transition-[transform,opacity] duration-300 ease-out md:hidden ${shown ? 'translate-y-0 opacity-100' : 'pointer-events-none translate-y-[120%] opacity-0'}`}
      inert={!shown}
    >
      <div className="flex items-center gap-2 rounded-[22px] border border-white/10 bg-[#0b1018]/90 p-2 shadow-[0_18px_50px_rgba(0,0,0,0.55)] backdrop-blur-xl">
        <a
          href={whatsapp}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Chat with us on WhatsApp"
          className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl border border-white/10 bg-white/[0.04] text-[#25d366] transition active:scale-95"
        >
          <Icon name="whatsapp" size={24} />
        </a>
        <Link prefetch={false} href={signedIn ? session.href : '/auth/signup'} className="ee-btn ee-btn-primary min-h-12 flex-1">
          {signedIn ? session.label : 'Reserve my seat'} <Icon name="arrow-right" size={18} />
        </Link>
      </div>
    </div>
  );
}
