'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import Icon from '@/components/ui/icons';
import { useSessionDestination } from '@/lib/auth/use-session-destination';
import { BRAND } from '@/lib/brand';

const NAV = [
  ['Fares', '/#fares'],
  ['How it works', '/#how-it-works'],
  ['Parents', '/#parents'],
  ['FAQ', '/#faq'],
] as const;

/** A small floating pill: logo, a few links and one clear action. */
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
    <header className="sticky top-0 z-50 px-4 pt-3">
      <nav
        aria-label="Main navigation"
        className={`mx-auto flex h-12 max-w-3xl items-center justify-between rounded-full border pl-1.5 pr-1.5 transition-[background-color,border-color,box-shadow] duration-300 ${
          scrolled || open
            ? 'border-white/10 bg-[#0b1018]/85 shadow-[0_10px_30px_rgba(0,0,0,0.4)] backdrop-blur-xl'
            : 'border-white/10 bg-white/[0.04] backdrop-blur'
        }`}
      >
        <Link href="/" onClick={close} className="flex items-center gap-2.5 rounded-full pr-2">
          {/* eslint-disable-next-line @next/next/no-img-element -- SVG brand file */}
          <img src={BRAND.logoSrc} alt="" width={36} height={36} className="h-9 w-9 rounded-[14px]" />
          <span className="text-[15px] font-bold tracking-tight text-white">{BRAND.name}</span>
        </Link>

        <div className="hidden items-center gap-1 md:flex">
          {NAV.map(([label, href]) => (
            <a
              key={href}
              href={href}
              aria-current={current === href.slice(2) ? 'location' : undefined}
              className={`rounded-full px-3 py-1.5 text-[13px] transition hover:bg-white/[0.05] hover:text-white ${current === href.slice(2) ? 'bg-white/[0.07] text-white' : 'text-zinc-300'}`}
            >
              {label}
            </a>
          ))}
        </div>

        <div className="flex items-center gap-1">
          {!signedIn && (
            <Link prefetch={false} href="/auth/login" className="hidden rounded-full px-3 py-1.5 text-[13px] text-zinc-300 transition hover:text-white md:inline-block">
              Log in
            </Link>
          )}
          <button
            ref={toggleRef}
            type="button"
            className="grid h-9 w-9 place-items-center rounded-full text-zinc-300 transition hover:bg-white/[0.06] md:hidden"
            aria-label={open ? 'Close menu' : 'Open menu'}
            aria-expanded={open}
            aria-controls="mobile-navigation"
            onClick={() => setOpen((v) => !v)}
          >
            {open ? (
              <Icon name="close" size={18} />
            ) : (
              <svg viewBox="0 0 24 24" width={20} height={20} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" aria-hidden="true">
                <path d="M4 8h16M4 16h10" />
              </svg>
            )}
          </button>
          <Link
            prefetch={false}
            href={signedIn ? signedIn.href : '/auth/signup'}
            onClick={close}
            // Phones get Reserve from the page and the bottom bar, so it isn't shown twice here.
            className="hidden h-9 items-center rounded-full bg-yellow-300 px-4 text-[13px] font-semibold text-[#15110a] transition hover:bg-yellow-200 active:scale-[0.97] md:inline-flex"
          >
            {signedIn ? signedIn.label : 'Reserve'}
          </Link>
        </div>
      </nav>

      {open && (
        <div id="mobile-navigation" className="ee-pop mx-auto mt-2 max-w-3xl rounded-3xl border border-white/10 bg-[#0b1018] p-2 shadow-[0_18px_50px_rgba(0,0,0,0.5)] backdrop-blur-xl md:hidden">
          {NAV.map(([label, href]) => (
            <a key={href} href={href} onClick={close} className="flex min-h-11 items-center rounded-2xl px-4 text-[15px] text-zinc-200 hover:bg-white/[0.05]">
              {label}
            </a>
          ))}
          {!signedIn && (
            <Link prefetch={false} href="/auth/login" onClick={close} className="flex min-h-11 items-center rounded-2xl px-4 text-[15px] text-zinc-400 hover:bg-white/[0.05]">
              Log in
            </Link>
          )}
        </div>
      )}
    </header>
  );
}
