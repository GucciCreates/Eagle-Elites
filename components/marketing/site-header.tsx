'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { Emblem } from '@/components/brand/logo';
import Icon from '@/components/ui/icons';
import { useSessionDestination } from '@/lib/auth/use-session-destination';
import { BRAND } from '@/lib/brand';

const NAV = [
  ['Campuses & fares', '/#fares'],
  ['Fleet', '/#fleet'],
  ['For parents', '/#parents'],
  ['FAQ', '/#faq'],
] as const;

/** A crisp frosted navigation bar: official seal, streamlined links, and sun-gold primary CTA. */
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

  useEffect(() => {
    const sections = NAV.map(([, href]) => document.getElementById(href.slice(2))).filter((el): el is HTMLElement => el !== null);
    if (!sections.length) return;
    const onScreen = new Map<string, number>();
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => (entry.isIntersecting ? onScreen.set(entry.target.id, entry.intersectionRatio) : onScreen.delete(entry.target.id)));
        const id = sections.find((section) => onScreen.has(section.id))?.id ?? null;
        setCurrent(id);
      },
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
    <header className="sticky top-0 z-50 px-3 pt-3 sm:px-8 sm:pt-4">
      <nav
        aria-label="Main navigation"
        className={`mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 rounded-2xl border pl-3 pr-1.5 backdrop-blur-xl backdrop-saturate-150 transition-[background-color,border-color,box-shadow] duration-300 sm:h-16 sm:pl-4 sm:pr-3 ${
          scrolled || open
            ? 'border-[#E4E2DC] bg-white/90 shadow-[0_12px_32px_-20px_rgba(16,20,24,0.22)]'
            : 'border-[#101418]/[0.06] bg-white/70'
        }`}
      >
        <Link href="/" onClick={close} className="flex min-h-11 min-w-0 items-center gap-2.5 rounded-xl pr-2">
          <Emblem width={36} />
          <span className="min-w-0 leading-tight">
            <span className="block text-[16px] font-bold tracking-tight text-[#101418]">{BRAND.name}</span>
            <span className="hidden whitespace-nowrap text-[12px] text-[#56606B] sm:block">Student &amp; Staff Transport</span>
          </span>
        </Link>

        <div className="hidden items-center gap-1 lg:flex">
          {NAV.map(([label, href]) => (
            <a
              key={href}
              href={href}
              aria-current={current === href.slice(2) ? 'location' : undefined}
              className={`inline-flex min-h-10 items-center rounded-xl px-3.5 text-[14.5px] transition-colors ${
                current === href.slice(2)
                  ? 'bg-[#F4F2EC] font-semibold text-[#101418]'
                  : 'font-medium text-[#56606B] hover:bg-[#101418]/[0.04] hover:text-[#101418]'
              }`}
            >
              {label}
            </a>
          ))}
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
          {!signedIn && (
            <Link
              prefetch={false}
              href="/auth/login"
              onClick={close}
              className="inline-flex min-h-11 items-center whitespace-nowrap rounded-xl px-3.5 text-[14.5px] font-semibold text-[#101418] transition-colors hover:bg-[#101418]/[0.05]"
            >
              Log in
            </Link>
          )}
          <Link
            prefetch={false}
            href={signedIn ? signedIn.href : '/auth/signup'}
            onClick={close}
            className="ee-btn ee-btn-sun hidden min-h-11 px-4 py-2 text-[14.5px] md:inline-flex"
          >
            {signedIn ? signedIn.label : 'Reserve my seat'} <Icon name="arrow-right" size={15} />
          </Link>
          <button
            ref={toggleRef}
            type="button"
            className="grid h-11 w-11 place-items-center rounded-xl text-[#101418] transition-colors hover:bg-[#101418]/[0.05] lg:hidden"
            aria-label={open ? 'Close menu' : 'Open menu'}
            aria-expanded={open}
            aria-controls="mobile-navigation"
            onClick={() => setOpen((v) => !v)}
          >
            <Icon name={open ? 'close' : 'menu'} size={20} />
          </button>
        </div>
      </nav>

      {/* Tap outside the mobile menu to close it. */}
      {open && (
        <div
          aria-hidden="true"
          onClick={close}
          className="fixed inset-0 -z-10 bg-[#101418]/18 backdrop-blur-[2px] lg:hidden"
        />
      )}

      {/* Always here, so that it can also leave softly. Closed, it can't be reached or read out. */}
      <div
        id="mobile-navigation"
        inert={!open}
        className={`absolute inset-x-3 top-full mt-2 origin-top rounded-2xl border border-[#E4E2DC] bg-white p-2 shadow-[0_24px_48px_-20px_rgba(16,20,24,0.24)] transition-[opacity,transform,visibility] duration-[220ms] ease-[var(--ease)] sm:inset-x-8 lg:hidden ${open ? 'visible' : 'invisible -translate-y-2 scale-[0.985] opacity-0'}`}
      >
        {NAV.map(([label, href]) => (
          <a
            key={href}
            href={href}
            onClick={close}
            className="flex min-h-12 items-center rounded-xl px-4 text-[16px] font-medium text-[#101418] transition-colors hover:bg-[#F4F2EC] active:bg-[#F4F2EC]"
          >
            {label}
          </a>
        ))}
        <div className="mt-1.5 border-t border-[#E4E2DC] p-1.5 pt-2.5 md:hidden">
          <Link
            prefetch={false}
            href={signedIn ? signedIn.href : '/auth/signup'}
            onClick={close}
            className="ee-btn ee-btn-sun w-full"
          >
            {signedIn ? signedIn.label : 'Reserve my seat'} <Icon name="arrow-right" size={16} />
          </Link>
        </div>
      </div>
    </header>
  );
}
