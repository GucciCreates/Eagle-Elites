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
        className={`mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 rounded-2xl border border-[#E4E2DC] pl-3 pr-2 backdrop-blur-xl transition-[background-color,box-shadow] duration-300 sm:h-16 sm:pl-4 sm:pr-3 ${
          scrolled || open
            ? 'bg-white/95 shadow-[0_10px_32px_-16px_rgba(16,20,24,0.16)]'
            : 'bg-white/85 shadow-[0_2px_10px_-6px_rgba(16,20,24,0.06)]'
        }`}
      >
        <Link href="/" onClick={close} className="flex min-h-11 items-center gap-2.5 rounded-xl pr-2">
          <Emblem width={40} />
          <span className="leading-tight">
            <span className="block whitespace-nowrap text-[16px] font-bold tracking-tight text-[#101418]">{BRAND.name}</span>
            <span className="hidden whitespace-nowrap text-[11px] font-medium text-[#56606B] sm:block">Student &amp; Staff Transport</span>
          </span>
        </Link>

        <div className="hidden items-center gap-0.5 lg:flex">
          {NAV.map(([label, href]) => (
            <a
              key={href}
              href={href}
              aria-current={current === href.slice(2) ? 'location' : undefined}
              className={`rounded-lg px-3.5 py-2 text-[14px] transition ${
                current === href.slice(2)
                  ? 'bg-[#EAF6FD] font-semibold text-[#101418]'
                  : 'font-medium text-[#56606B] hover:bg-[#EAF6FD]/60 hover:text-[#101418]'
              }`}
            >
              {label}
            </a>
          ))}
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2.5">
          {!signedIn && (
            <Link
              prefetch={false}
              href="/auth/login"
              onClick={close}
              className="inline-flex min-h-10 items-center whitespace-nowrap rounded-xl border border-[#E4E2DC] bg-white px-3.5 text-[14px] font-medium text-[#101418] transition hover:border-[#2FA6DE] hover:bg-[#EAF6FD]/50"
            >
              Log in
            </Link>
          )}
          <Link
            prefetch={false}
            href={signedIn ? signedIn.href : '/auth/signup'}
            onClick={close}
            className="ee-btn ee-btn-sun hidden min-h-10 rounded-xl px-4 py-2 text-[14px] md:inline-flex"
          >
            {signedIn ? signedIn.label : 'Reserve my seat'} <Icon name="arrow-right" size={15} />
          </Link>
          <button
            ref={toggleRef}
            type="button"
            className="grid h-11 w-11 place-items-center rounded-xl text-[#101418] transition hover:bg-[#EAF6FD] lg:hidden"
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
        <div
          id="mobile-navigation"
          className="ee-pop absolute inset-x-3 top-full mt-2 rounded-2xl border border-[#E4E2DC] bg-white p-2 shadow-[0_18px_48px_-16px_rgba(16,20,24,0.18)] sm:inset-x-8 lg:hidden"
        >
          {NAV.map(([label, href]) => (
            <a
              key={href}
              href={href}
              onClick={close}
              className="flex min-h-12 items-center rounded-xl px-4 text-[15px] font-medium text-[#101418] transition hover:bg-[#EAF6FD]"
            >
              {label}
            </a>
          ))}
        </div>
      )}
    </header>
  );
}
