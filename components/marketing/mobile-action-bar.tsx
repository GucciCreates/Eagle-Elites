'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import Icon from '@/components/ui/icons';
import { useSessionDestination } from '@/lib/auth/use-session-destination';

const PAGE_CTA = '[data-page-cta]';

/**
 * Phones only: a crisp frosted bar along the bottom with sun-gold Reserve and
 * WhatsApp. Steps aside whenever a page CTA is visible on screen.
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
      className={`fixed inset-x-0 bottom-0 z-40 border-t border-[#E4E2DC] bg-white/90 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur-xl backdrop-saturate-150 transition-transform duration-300 ease-[var(--ease)] md:hidden ${shown ? 'translate-y-0' : 'pointer-events-none translate-y-[110%]'}`}
      inert={!shown}
    >
      <div className="flex items-center gap-3">
        <a
          href={whatsapp}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Chat with us on WhatsApp"
          className="ee-btn ee-btn-whatsapp h-14 w-14 shrink-0 rounded-[0.875rem] px-0"
        >
          <Icon name="whatsapp" size={26} />
        </a>
        <Link prefetch={false} href={signedIn ? session.href : '/auth/signup'} className="ee-btn ee-btn-sun ee-btn-lg flex-1">
          {signedIn ? session.label : 'Reserve my seat'} <Icon name="arrow-right" size={18} />
        </Link>
      </div>
    </div>
  );
}
