'use client';

import Link from 'next/link';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import Logo from '@/components/brand/logo';
import Icon from '@/components/ui/icons';
import { useSessionDestination } from '@/lib/auth/use-session-destination';
import { BRAND, CONTACTS, WHATSAPP_GENERAL } from '@/lib/brand';

/** Page sections, in the order a visitor meets them. The header treats them as stops on a route. */
const NAV = [
  { id: 'fares', label: 'Fares', hint: 'Monthly price by route' },
  { id: 'your-day', label: 'Dashboard', hint: 'What riding looks like' },
  { id: 'how-it-works', label: 'How it works', hint: 'Four steps to your first ride' },
  { id: 'parents', label: 'Parents', hint: 'Safety and updates' },
  { id: 'faq', label: 'FAQ', hint: 'Questions people ask' },
] as const;

type Stop = { id: string; at: number };

const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

export default function SiteHeader() {
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [active, setActive] = useState<string | null>(null);
  const [stops, setStops] = useState<Stop[]>([]);
  const [marker, setMarker] = useState<{ left: number; width: number } | null>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const progressRef = useRef<HTMLSpanElement>(null);
  const linksRef = useRef<HTMLDivElement>(null);
  const session = useSessionDestination();

  // Scroll: compact bar, page progress along the route line, and stop positions.
  useEffect(() => {
    let frame = 0;
    const measure = () => {
      const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      setStops(
        NAV.flatMap(({ id }) => {
          const el = document.getElementById(id);
          return el ? [{ id, at: Math.min(1, Math.max(0, (el.getBoundingClientRect().top + window.scrollY - 80) / max)) }] : [];
        }),
      );
    };
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
        setScrolled(window.scrollY > 12);
        if (progressRef.current) progressRef.current.style.transform = `scaleX(${Math.min(1, window.scrollY / max)})`;
      });
    };
    measure();
    onScroll();
    const resize = new ResizeObserver(() => {
      measure();
      onScroll();
    });
    resize.observe(document.body);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      window.removeEventListener('scroll', onScroll);
    };
  }, []);

  // Which section is on screen now.
  useEffect(() => {
    const sections = NAV.map(({ id }) => document.getElementById(id)).filter((el): el is HTMLElement => Boolean(el));
    if (!sections.length) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const hit = entries.filter((e) => e.isIntersecting).sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
        if (hit) setActive(hit.target.id);
      },
      { rootMargin: '-40% 0px -55% 0px', threshold: [0, 0.01] },
    );
    sections.forEach((s) => observer.observe(s));
    const clearAtTop = () => window.scrollY < window.innerHeight * 0.5 && setActive(null);
    window.addEventListener('scroll', clearAtTop, { passive: true });
    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', clearAtTop);
    };
  }, []);

  // The gold marker slides under the active link.
  const placeMarker = useCallback(() => {
    const link = active ? linksRef.current?.querySelector<HTMLElement>(`[data-stop="${active}"]`) : null;
    setMarker(link ? { left: link.offsetLeft, width: link.offsetWidth } : null);
  }, [active]);
  useIsoLayoutEffect(placeMarker, [placeMarker]);
  useEffect(() => {
    window.addEventListener('resize', placeMarker);
    return () => window.removeEventListener('resize', placeMarker);
  }, [placeMarker]);

  // Menu: Escape closes it; the page behind doesn't scroll.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      toggleRef.current?.focus();
    };
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = overflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const close = () => setOpen(false);
  const signedIn = session.state === 'signed-in' ? session : null;
  const solid = scrolled || open;

  return (
    <header className="sticky top-0 z-50">
      {/* Route strip: the cities we run between, with a van travelling the line. Folds away on scroll. */}
      <div
        className={`grid transition-[grid-template-rows,opacity] duration-300 ease-out ${solid ? 'grid-rows-[0fr] opacity-0' : 'grid-rows-[1fr] opacity-100'}`}
        inert={solid}
      >
        <div className="overflow-hidden">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-5 pt-3 text-[12px] text-zinc-400 sm:px-8">
            <p className="flex min-w-0 items-center gap-3">
              <span className="sr-only">We run between </span>
              <span aria-hidden="true" className="hidden font-mono text-[10px] uppercase tracking-[0.22em] text-yellow-200/80 sm:inline">Route</span>
              <span className="relative flex min-w-0 items-center gap-2.5">
                {BRAND.cities.map((city, i) => (
                  <span key={city} className="flex items-center gap-2.5 whitespace-nowrap">
                    {i > 0 && <span aria-hidden="true" className="ee-hdr-track relative block h-px w-6 sm:w-12" />}
                    <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-yellow-300 shadow-[0_0_8px_rgba(241,207,108,0.8)]" />
                    <span className="text-zinc-300">{city}</span>
                  </span>
                ))}
              </span>
            </p>
            <a
              href={`tel:+${CONTACTS[0].e164}`}
              className="hidden items-center gap-1.5 whitespace-nowrap rounded-md font-mono text-[11px] tracking-wide text-zinc-400 transition hover:text-white md:inline-flex"
            >
              <Icon name="phone" size={13} className="text-yellow-200" />
              {CONTACTS[0].display}
            </a>
          </div>
        </div>
      </div>

      <div className={`px-3 transition-[padding] duration-300 sm:px-6 ${solid ? 'pt-2' : 'pt-3'}`}>
        <nav
          aria-label="Main navigation"
          className={`relative mx-auto flex max-w-7xl items-center justify-between gap-4 overflow-hidden rounded-[22px] border px-3 py-2 transition-[background-color,border-color,box-shadow] duration-300 sm:px-4 ${
            solid
              ? 'border-white/10 bg-[#0a0f16]/85 shadow-[0_14px_40px_rgba(0,0,0,0.45)] backdrop-blur-xl'
              : 'border-white/[0.06] bg-white/[0.02]'
          }`}
        >
          <Link href="/" onClick={close} className="rounded-xl" aria-label={`${BRAND.name} home`}>
            <Logo size={solid ? 38 : 42} />
          </Link>

          <div ref={linksRef} className="relative hidden items-center lg:flex">
            {NAV.map(({ id, label }) => (
              <a
                key={id}
                href={`/#${id}`}
                data-stop={id}
                aria-current={active === id ? 'location' : undefined}
                className={`relative rounded-lg px-3.5 py-2.5 text-sm transition-colors ${active === id ? 'text-white' : 'text-zinc-400 hover:text-white'}`}
              >
                {label}
              </a>
            ))}
            {/* Road under the links; the gold marker is the van. */}
            <span aria-hidden="true" className="ee-hdr-road pointer-events-none absolute inset-x-3 bottom-0.5 h-px" />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute bottom-0 h-[3px] rounded-full bg-gradient-to-r from-yellow-500/0 via-yellow-300 to-yellow-100 shadow-[0_0_12px_rgba(241,207,108,0.9)] transition-[transform,width,opacity] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]"
              style={{ width: marker?.width ?? 0, transform: `translateX(${marker?.left ?? 0}px)`, opacity: marker ? 1 : 0 }}
            />
          </div>

          <div className="flex items-center gap-2">
            <a href={WHATSAPP_GENERAL} target="_blank" rel="noopener noreferrer" aria-label="Chat on WhatsApp" className="ee-btn ee-btn-ghost hidden h-11 w-11 px-0 text-[#25d366] md:inline-flex">
              <Icon name="whatsapp" size={22} />
            </a>
            {signedIn ? (
              <Link prefetch={false} href={signedIn.href} className="ee-btn ee-btn-primary hidden min-h-11 px-4 md:inline-flex">
                {signedIn.label} <Icon name="arrow-right" size={16} />
              </Link>
            ) : (
              <>
                <Link prefetch={false} href="/auth/login" className="ee-btn ee-btn-ghost hidden min-h-11 px-3 md:inline-flex">
                  Log in
                </Link>
                <Link prefetch={false} href="/auth/signup" className="ee-btn ee-btn-primary ee-hdr-shine hidden min-h-11 px-4 md:inline-flex">
                  Reserve my seat
                </Link>
              </>
            )}
            <button
              ref={toggleRef}
              type="button"
              className="ee-btn ee-btn-secondary relative h-12 w-12 px-0 lg:hidden"
              aria-label={open ? 'Close menu' : 'Open menu'}
              aria-expanded={open}
              aria-controls="mobile-navigation"
              onClick={() => setOpen((v) => !v)}
            >
              <span aria-hidden="true" className="relative block h-3.5 w-5">
                <span className={`absolute left-0 top-0 h-[1.8px] w-5 rounded-full bg-current transition-transform duration-300 ${open ? 'translate-y-[6px] rotate-45' : ''}`} />
                <span className={`absolute left-0 top-[6px] h-[1.8px] w-5 rounded-full bg-current transition-opacity duration-200 ${open ? 'opacity-0' : ''}`} />
                <span className={`absolute left-0 top-[12px] h-[1.8px] rounded-full bg-current transition-[transform,width] duration-300 ${open ? 'w-5 -translate-y-[6px] -rotate-45' : 'w-3'}`} />
              </span>
            </button>
          </div>

          {/* Journey line: how far down the page you are, with a stop for each section. */}
          <span aria-hidden="true" className="pointer-events-none absolute inset-x-5 bottom-0 h-px bg-white/[0.06]">
            <span ref={progressRef} className="absolute inset-0 origin-left scale-x-0 bg-gradient-to-r from-yellow-600 via-yellow-300 to-yellow-100" />
            {stops.map((stop) => (
              <span
                key={stop.id}
                className={`absolute top-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full border transition-colors duration-300 ${
                  active === stop.id ? 'border-yellow-200 bg-yellow-300' : 'border-white/25 bg-[#0a0f16]'
                }`}
                style={{ left: `${stop.at * 100}%` }}
              />
            ))}
          </span>
        </nav>
      </div>

      {open && (
        <div id="mobile-navigation" className="ee-enter absolute inset-x-0 top-full h-[calc(100dvh-100%)] overflow-y-auto overscroll-contain bg-[#070b10]/97 px-5 pb-10 pt-6 backdrop-blur-xl lg:hidden">
          <p className="font-mono text-[11px] uppercase tracking-[0.24em] text-yellow-200/80">Stops on this page</p>
          <ol className="relative mt-4">
            <span aria-hidden="true" className="absolute bottom-6 left-[15px] top-6 w-px bg-gradient-to-b from-yellow-300 via-yellow-300/40 to-white/10" />
            {NAV.map(({ id, label, hint }, i) => (
              <li key={id} className="ee-stagger">
                <a href={`/#${id}`} onClick={close} aria-current={active === id ? 'location' : undefined} className="group relative flex min-h-16 items-center gap-4 py-2">
                  <span
                    aria-hidden="true"
                    className={`relative z-10 grid h-8 w-8 shrink-0 place-items-center rounded-full border font-mono text-[11px] transition ${
                      active === id ? 'border-yellow-200 bg-yellow-300 text-[#15110a]' : 'border-white/15 bg-[#0d131b] text-zinc-400 group-hover:border-yellow-200/60'
                    }`}
                  >
                    {String(i + 1).padStart(2, '0')}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-lg font-semibold text-white">{label}</span>
                    <span className="block text-[13px] text-zinc-400">{hint}</span>
                  </span>
                  <Icon name="arrow-right" size={18} className="text-zinc-600 transition group-hover:translate-x-0.5 group-hover:text-yellow-200" />
                </a>
              </li>
            ))}
          </ol>

          <div className="mt-6 grid grid-cols-2 gap-2">
            {signedIn ? (
              <Link prefetch={false} href={signedIn.href} onClick={close} className="ee-btn ee-btn-primary col-span-2">
                {signedIn.label}
              </Link>
            ) : (
              <>
                <Link prefetch={false} href="/auth/login" onClick={close} className="ee-btn ee-btn-secondary">
                  Log in
                </Link>
                <Link prefetch={false} href="/auth/signup" onClick={close} className="ee-btn ee-btn-primary">
                  Reserve my seat
                </Link>
              </>
            )}
          </div>

          <div className="mt-6 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
            <p className="text-[13px] font-semibold text-zinc-300">Talk to a person</p>
            <ul className="mt-2 grid gap-1">
              {CONTACTS.map((c) => (
                <li key={c.e164}>
                  <a href={`tel:+${c.e164}`} className="flex min-h-11 items-center justify-between rounded-lg text-sm text-zinc-300 hover:text-white">
                    <span>{c.name}</span>
                    <span className="font-mono text-[13px] text-yellow-200">{c.display}</span>
                  </a>
                </li>
              ))}
            </ul>
            <a href={WHATSAPP_GENERAL} target="_blank" rel="noopener noreferrer" className="ee-btn ee-btn-whatsapp mt-3 w-full">
              <Icon name="whatsapp" size={20} /> Chat on WhatsApp
            </a>
          </div>
        </div>
      )}
    </header>
  );
}
