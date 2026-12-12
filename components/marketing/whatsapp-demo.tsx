'use client';

import { useEffect, useRef, useState, type RefObject } from 'react';
import Icon from '@/components/ui/icons';
import { BRAND } from '@/lib/brand';

/**
 * The hero's phone: a WhatsApp chat with the office on a school morning.
 * This is what riders really get (messages, not an app), so it's what we show.
 * Labelled as an example on the page.
 */
const MESSAGES = (campus: string) => [
  { at: '6:40', text: 'Good morning! Today’s ride: Coaster EE-12 with Asif Mehmood. Driver and contact are in your dashboard.' },
  { at: '6:52', text: `Your van to ${campus} has left and is on the way to your stop.` },
  { at: '7:03', text: '5 minutes away. Please be at your pickup point.' },
];

/** One loop: a "typing…" moment before each message lands. */
const BEATS = [
  { at: 0, shown: 0, typing: true },
  { at: 1100, shown: 1, typing: false },
  { at: 2600, shown: 1, typing: true },
  { at: 3500, shown: 2, typing: false },
  { at: 5000, shown: 2, typing: true },
  { at: 5900, shown: 3, typing: false },
] as const;
const LOOP_MS = 10500;
/** All three messages: for reduced motion, and before the demo starts. */
const STILL = BEATS.length - 1;

/** Plays only while `ref` is on screen; reduced-motion users get the full chat, still. */
function useDemo(ref: RefObject<HTMLElement | null>) {
  const [beat, setBeat] = useState<number>(STILL);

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
      BEATS.forEach((b, i) => timers.push(window.setTimeout(() => setBeat(i), b.at)));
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

  return BEATS[beat];
}

function ChatHeader({ typing }: { typing: boolean }) {
  return (
    <div className="flex items-center gap-2.5 bg-[#1f2c34] px-3 py-2.5">
      <Icon name="arrow-left" size={18} className="shrink-0 text-zinc-300" />
      {/* eslint-disable-next-line @next/next/no-img-element -- SVG brand file */}
      <img src={BRAND.logoSrc} alt="" width={34} height={34} className="h-[34px] w-[34px] shrink-0 rounded-full" />
      <span className="min-w-0 leading-tight">
        <span className="block truncate text-[14px] font-semibold text-white">{BRAND.name}</span>
        <span className={`block text-[11.5px] ${typing ? 'text-[#25d366]' : 'text-zinc-400'}`}>{typing ? 'typing…' : 'Business account'}</span>
      </span>
    </div>
  );
}

function Bubble({ text, at, faded = false }: { text: string; at: string; faded?: boolean }) {
  return (
    <li className={`ee-chat-in max-w-[88%] rounded-[12px] rounded-tl-[4px] px-2.5 pb-1.5 pt-2 text-[13px] leading-[1.38] ${faded ? 'bg-[#1a252c] text-zinc-300' : 'bg-[#202c33] text-zinc-100'}`}>
      {text}
      <span className="float-right ml-2 mt-1.5 text-[10.5px] leading-none text-zinc-400">{at}</span>
    </li>
  );
}

function Typing() {
  return (
    <li className="ee-chat-in flex w-fit gap-1 rounded-[12px] rounded-tl-[4px] bg-[#202c33] px-3 py-3" aria-hidden="true">
      {[0, 150, 300].map((delay) => (
        <span key={delay} className="ee-typing-dot h-1.5 w-1.5 rounded-full bg-zinc-400" style={{ animationDelay: `${delay}ms` }} />
      ))}
    </li>
  );
}

function DatePill({ children }: { children: string }) {
  return <li className="mx-auto w-fit rounded-md bg-[#182229] px-2.5 py-1 text-[10.5px] font-semibold uppercase tracking-wide text-zinc-400">{children}</li>;
}

function Chat({ campus, shown, typing, className }: { campus: string; shown: number; typing: boolean; className: string }) {
  const messages = MESSAGES(campus);
  return (
    <ul className={className}>
      <DatePill>Yesterday</DatePill>
      <Bubble faded at="8:15 pm" text="Your ride for tomorrow is set: pickup 7:10 at B-17 MultiGardens." />
      <DatePill>Today</DatePill>
      {messages.slice(0, shown).map((m) => (
        <Bubble key={m.at} text={m.text} at={m.at} />
      ))}
      {typing && <Typing />}
    </ul>
  );
}

/**
 * - `frame` (desktop): drawn inside a phone.
 * - `compact` (phones): no phone frame. A phone drawn inside a phone looks
 *   tiny, so the chat appears at real size.
 */
export default function WhatsAppDemo({ campus, variant = 'frame' }: { campus: string; variant?: 'frame' | 'compact' }) {
  const ref = useRef<HTMLDivElement>(null);
  const { shown, typing } = useDemo(ref);

  if (variant === 'compact') {
    return (
      <div ref={ref} aria-hidden="true">
        <div className="overflow-hidden rounded-[22px] border border-white/10 bg-[#0b141a] shadow-[0_24px_60px_rgba(0,0,0,0.45)]">
          <ChatHeader typing={typing} />
          {/* Room for every message, so the page doesn't jump as they arrive. */}
          <Chat campus={campus} shown={shown} typing={typing} className="flex min-h-[360px] flex-col justify-end gap-1.5 px-3 py-3" />
        </div>
        <p className="mt-2 text-center text-xs text-zinc-400">Example messages</p>
      </div>
    );
  }

  return (
    <div ref={ref} className="relative mx-auto flex w-full flex-col items-center">
      <div
        aria-hidden="true"
        className="relative h-[560px] w-[290px] rounded-[48px] bg-[#0e0f12] p-[10px] shadow-[0_0_0_2px_#2a2c31,0_50px_110px_rgba(0,0,0,0.7),0_0_90px_rgba(240,201,74,0.13)]"
      >
        <div className="relative flex h-full w-full flex-col overflow-hidden rounded-[38px] bg-[#0b141a]">
          <div className="flex h-9 shrink-0 items-end justify-between bg-[#1f2c34] px-6 pb-1 text-[11px] font-semibold text-white">
            <span className="tabular-nums">7:03</span>
            <span aria-hidden="true" className="absolute left-1/2 top-2 h-[22px] w-[80px] -translate-x-1/2 rounded-full bg-black" />
            <span className="flex gap-1 text-zinc-300">
              <Icon name="gps" size={11} />
            </span>
          </div>
          <ChatHeader typing={typing} />
          <Chat campus={campus} shown={shown} typing={typing} className="flex flex-1 flex-col justify-end gap-1.5 overflow-hidden px-2.5 py-3" />
          <div className="flex shrink-0 items-center gap-2 px-2 pb-4 pt-1">
            <span className="flex h-9 flex-1 items-center rounded-full bg-[#1f2c34] px-3.5 text-[12.5px] text-zinc-400">Message</span>
            <span className="grid h-9 w-9 place-items-center rounded-full bg-[#00a884] text-[#0b141a]">
              <Icon name="chat" size={16} />
            </span>
          </div>
        </div>
      </div>
      <p className="mt-3 text-xs text-zinc-400">Example messages</p>
    </div>
  );
}
