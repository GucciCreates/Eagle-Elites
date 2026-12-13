'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { Emblem } from '@/components/brand/logo';
import Icon from '@/components/ui/icons';
import { useSessionDestination } from '@/lib/auth/use-session-destination';
import { BRAND } from '@/lib/brand';

const NAV = [
  ['Campuses', '/#campuses'],
  ['Fares', '/#fares'],
  ['Your day', '/#your-day'],
  ['For parents', '/#parents'],
  ['FAQ', '/#faq'],
] as const;

/** A floating glass bar: logo, the page's sections and one clear action. */
export default function SiteHeader() {
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [current, setCurrent] = useState<string | null>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const session = useSessionDestination();

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Desktop menu: highlight the section being read. Only on pages that have them.
  useEffect(() => {
    const sections = NAV.map(([, href]) => document.getElementById(href.slice(2))).filter((el): el is HTMLElement => el !== null);
    if (!sections.length) return;
    const onScreen = new Map<string, number>();
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => (entry.isIntersecting ? onScreen.set(entry.target.id, entry.intersectionRatio) : onScreen.delete(entry.target.id)));
        // The first nav section (in page order) inside the reading band wins.
        const id = sections.find((section) => onScreen.has(section.id))?.id ?? null;
        setCurrent(id);
      },
      // A band across the middle of the screen: a section counts once it reaches it.
      { rootMargin: '-35% 0px -55% 0px' },
    );
    sections.forEach((section) => observer.observe(section));
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      toggleRef.current?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const close = () => setOpen(false);
  const signedIn = session.state === 'signed-in' ? session : null;

  return (
    <header className="sticky top-0 z-50 px-3 pt-3 sm:px-8 sm:pt-5">
      <nav
        aria-label="Main navigation"
        className={`mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 rounded-2xl border border-white/10 pl-3.5 pr-2 backdrop-blur-xl transition-[background-color,box-shadow] duration-300 sm:h-16 sm:pl-4 sm:pr-3 ${
          scrolled || open ? 'bg-[#0d1219]/90 shadow-[0_14px_40px_rgba(0,0,0,0.45)]' : 'bg-[#0d1219]/70'
        }`}
      >
        <Link href="/" onClick={close} className="flex min-h-11 items-center gap-2.5 rounded-xl pr-2">
          <Emblem width={38} />
          <span className="whitespace-nowrap text-[17px] font-bold tracking-tight text-yellow-300">{BRAND.name}</span>
        </Link>

        <div className="hidden items-center gap-0.5 lg:flex">
          {NAV.map(([label, href]) => (
            <a
              key={href}
              href={href}
              aria-current={current === href.slice(2) ? 'location' : undefined}
              className={`rounded-lg px-3.5 py-2 text-[14.5px] transition hover:text-white ${current === href.slice(2) ? 'bg-white/[0.07] text-white' : 'text-zinc-300'}`}
            >
              {label}
            </a>
          ))}
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2.5">
          {!signedIn && (
            <Link prefetch={false} href="/auth/login" onClick={close} className="inline-flex min-h-10 items-center whitespace-nowrap rounded-xl border border-white/15 px-3.5 text-[14px] font-medium text-white transition hover:border-white/35 hover:bg-white/[0.05]">
              Log in
            </Link>
          )}
          <Link
            prefetch={false}
            href={signedIn ? signedIn.href : '/auth/signup'}
            onClick={close}
            // Phones get Reserve from the page and the bottom bar, so it isn't shown twice here.
            className="ee-btn ee-btn-primary hidden min-h-10 rounded-xl px-4 py-2 text-[14px] md:inline-flex"
          >
            {signedIn ? signedIn.label : 'Reserve my seat'} <Icon name="arrow-right" size={15} />
          </Link>
          <button
            ref={toggleRef}
            type="button"
            className="grid h-11 w-11 place-items-center rounded-xl text-zinc-200 transition hover:bg-white/[0.06] lg:hidden"
            aria-label={open ? 'Close menu' : 'Open menu'}
            aria-expanded={open}
            aria-controls="mobile-navigation"
            onClick={() => setOpen((v) => !v)}
          >
            <Icon name={open ? 'close' : 'menu'} size={20} />
          </button>
        </div>
      </nav>

      {open && (
        <div id="mobile-navigation" className="ee-pop absolute inset-x-3 top-full mt-2 rounded-2xl sm:inset-x-8 border border-white/10 bg-[#0d1219] p-2 shadow-[0_18px_50px_rgba(0,0,0,0.5)] lg:hidden">
          {NAV.map(([label, href]) => (
            <a key={href} href={href} onClick={close} className="flex min-h-12 items-center rounded-xl px-4 text-[15px] text-zinc-200 hover:bg-white/[0.05]">
              {label}
            </a>
          ))}
        </div>
      )}
    </header>
  );
}
