'use client';

import { useEffect, useRef, useState, type RefObject } from 'react';
import Icon from '@/components/ui/icons';

/** Example WhatsApp updates shown in the hero. Labelled as examples on the page. */
const NOTES = [
  'Your driver for today is confirmed. You’ll get their name before pickup.',
  'Your van has left and is on the way to your stop.',
  '5 minutes away. Please be at your pickup point.',
];

/** One loop of the demo: when each beat happens and what the screen shows. */
const BEATS = [
  { at: 700, notes: 1, eta: null, bar: 0 },
  { at: 2600, notes: 2, eta: '8 min', bar: 30 },
  { at: 4800, notes: 3, eta: '5 min', bar: 62 },
  { at: 6800, notes: 3, eta: '1 min', bar: 92 },
  { at: 8200, notes: 3, eta: 'Here', bar: 100 },
] as const;
const LOOP_MS = 11500;
/** The frame shown to reduced-motion users and before the demo starts. */
const STILL = 2;

const timeFormat = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Karachi', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const dateFormat = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Karachi', weekday: 'long', day: 'numeric', month: 'long' });

/** Plays the demo only while `ref` is on screen; reduced-motion users get one still frame. */
function useDemo(ref: RefObject<HTMLElement | null>) {
  const [beat, setBeat] = useState<number>(STILL);
  const [clock, setClock] = useState({ time: '', date: '' });

  // Pakistan time, set on the client so server and browser HTML match.
  useEffect(() => {
    const tick = () => {
      const now = new Date();
      setClock({ time: timeFormat.format(now), date: dateFormat.format(now) });
    };
    tick();
    const id = window.setInterval(tick, 10_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let timers: number[] = [];
    const stop = () => {
      timers.forEach((id) => window.clearTimeout(id));
      timers = [];
    };
    const play = () => {
      stop();
      // Each loop restarts on the first alert, never an empty screen.
      setBeat(0);
      BEATS.forEach((b, i) => i > 0 && timers.push(window.setTimeout(() => setBeat(i), b.at)));
      timers.push(window.setTimeout(play, LOOP_MS));
    };
    // A hidden copy (display: none) never intersects, so only the visible one plays.
    const observer = new IntersectionObserver(([entry]) => (entry.isIntersecting ? play() : stop()), { threshold: 0.25 });
    observer.observe(el);
    return () => {
      observer.disconnect();
      stop();
    };
  }, [ref]);

  const state = beat >= 0 ? BEATS[beat] : null;
  return { clock, shown: state?.notes ?? 0, eta: state?.eta ?? null, bar: state?.bar ?? 0 };
}

function Notifications({ shown, className }: { shown: number; className: string }) {
  return (
    <ul className={className}>
      {NOTES.slice(0, shown)
        .map((text, index) => ({ text, index }))
        .reverse()
        .map(({ text, index }, position) => (
          <li
            key={index}
            className={`ee-notif grid grid-cols-[34px_1fr] gap-2.5 rounded-[18px] border border-white/[0.06] bg-[rgba(40,42,48,0.72)] px-3 py-[11px] backdrop-blur-md transition duration-500 ${position > 0 ? 'scale-[0.97] opacity-60' : ''}`}
          >
            <span className="grid h-[34px] w-[34px] place-items-center rounded-[9px] bg-[#25d366] text-white">
              <Icon name="whatsapp" size={20} />
            </span>
            <span className="min-w-0">
              <span className="flex justify-between text-[13px] font-bold text-white">
                Eagle Elites<span className="font-medium text-zinc-400">now</span>
              </span>
              <span className="mt-0.5 block text-[13.5px] leading-[1.35] text-zinc-200">{text}</span>
            </span>
          </li>
        ))}
    </ul>
  );
}

function Tracker({ campus, eta, bar }: { campus: string; eta: string | null; bar: number }) {
  return (
    <div className="grid gap-2">
      <p className="flex items-center justify-between gap-3 text-[13px] font-bold text-white">
        <span className="truncate">Van to {campus}</span>
        <span className="ee-mono shrink-0 text-yellow-300">{eta ?? ''}</span>
      </p>
      <span className="block h-[5px] overflow-hidden rounded-full bg-white/15">
        <span className="block h-full rounded-full bg-gradient-to-r from-yellow-200 to-yellow-400 transition-[width] duration-[900ms]" style={{ width: `${bar}%` }} />
      </span>
    </div>
  );
}

/**
 * The hero's "lock screen": example WhatsApp updates arrive and a live
 * tracker shows the van getting closer.
 *
 * - `frame` (desktop): drawn inside a phone.
 * - `compact` (phones): no phone frame. A phone drawn inside a phone looks
 *   tiny, so the notifications appear at real size, the way they would on
 *   the visitor's own lock screen.
 */
export default function LockScreenPhone({ campus, variant = 'frame' }: { campus: string; variant?: 'frame' | 'compact' }) {
  const ref = useRef<HTMLDivElement>(null);
  const { clock, shown, eta, bar } = useDemo(ref);
  const open = Boolean(eta);

  if (variant === 'compact') {
    return (
      <div ref={ref} aria-hidden="true">
        <div className="overflow-hidden rounded-[26px] border border-white/10 bg-[radial-gradient(120%_80%_at_50%_0%,#2a2414,#0b0d12_65%)] p-3 shadow-[0_24px_60px_rgba(0,0,0,0.45)]">
          <div className="rounded-[18px] bg-black px-4 py-3">
            {open ? (
              <Tracker campus={campus} eta={eta} bar={bar} />
            ) : (
              <div className="grid gap-2">
                <p className="flex items-center justify-between text-[13px] font-bold text-white">
                  {clock.date || 'Today'}
                  <span className="ee-mono font-medium text-zinc-400">{clock.time}</span>
                </p>
                <span className="block h-[5px] rounded-full bg-white/10" />
              </div>
            )}
          </div>
          {/* Room for all three notifications, so the page doesn't jump as they arrive. */}
          <Notifications shown={shown} className="mt-2.5 grid min-h-[262px] content-start gap-2" />
        </div>
        <p className="mt-2 text-center text-xs text-zinc-500">Example notifications</p>
      </div>
    );
  }

  return (
    <div ref={ref} className="relative mx-auto flex w-full flex-col items-center">
      <div
        aria-hidden="true"
        className="relative h-[540px] w-[290px] rounded-[48px] bg-[#0e0f12] p-[10px] shadow-[0_0_0_2px_#2a2c31,0_50px_110px_rgba(0,0,0,0.7),0_0_90px_rgba(240,201,74,0.13)]"
      >
        <div className="relative flex h-full w-full flex-col items-center overflow-hidden rounded-[38px] bg-[radial-gradient(120%_70%_at_50%_0%,#2a2414,#0b0d12_60%)]">
          {/* Live tracker that grows out of the camera cut-out. */}
          <div
            className={`absolute left-1/2 top-[9px] z-10 -translate-x-1/2 overflow-hidden bg-black transition-[width,height,border-radius] duration-700 [transition-timing-function:cubic-bezier(.2,1.2,.3,1)] ${open ? 'h-[74px] w-[244px] rounded-[26px]' : 'h-[26px] w-[92px] rounded-2xl'}`}
          >
            <div className={`px-4 py-3 transition-opacity duration-300 ${open ? 'opacity-100 delay-200' : 'opacity-0'}`}>
              <Tracker campus={campus} eta={eta} bar={bar} />
            </div>
          </div>

          <p className="mt-[96px] min-h-5 text-sm font-semibold text-[#e8e3d3]">{clock.date}</p>
          <p className="min-h-[76px] text-[76px] font-light leading-none tracking-[-0.03em] text-white tabular-nums">{clock.time}</p>

          <Notifications shown={shown} className="absolute inset-x-2.5 top-[200px] grid gap-2" />
        </div>
      </div>
      <p className="mt-3 text-xs text-zinc-500">Example notifications</p>
    </div>
  );
}
