'use client';

import { useEffect, useRef, useState, type RefObject } from 'react';
import Icon, { type IconName } from '@/components/ui/icons';

/** What riders get on a school morning, in order. The map's label follows along. */
const UPDATES = (campus: string) => [
  { text: `Good morning Ayesha. Coaster EE-12 with Imran Ali is your van to ${campus} today.`, when: '6:40 am', van: 'Leaving soon', at: 0 },
  { text: `Your van to ${campus} has left and is on the way to your stop.`, when: '6:52 am', van: '9 mins away', at: 1 },
  { text: 'Your van is 4 minutes away. Please be at your pickup point.', when: 'Just now', van: '4 mins away', at: 2 },
];

const STEP_MS = 4200;
/** The last update: what shows with reduced motion, and before the demo starts. */
const STILL = 2;

/** Steps through the updates while `ref` is on screen; stays still with reduced motion. */
function useSteps(ref: RefObject<HTMLElement | null>, count: number) {
  const [step, setStep] = useState(STILL);
  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let timer = 0;
    const stop = () => window.clearInterval(timer);
    const observer = new IntersectionObserver(
      ([entry]) => {
        stop();
        if (entry.isIntersecting) timer = window.setInterval(() => setStep((value) => (value + 1) % count), STEP_MS);
      },
      { threshold: 0.25 },
    );
    observer.observe(el);
    return () => {
      observer.disconnect();
      stop();
    };
  }, [ref, count]);
  return step;
}

/** Where the van is at each step, on the drawn route (viewBox 300 × 620). */
const VAN = [
  { x: 92, y: 430 },
  { x: 150, y: 398 },
  { x: 168, y: 330 },
];
const ROUTE = 'M92 430 L150 398 L168 330 L112 262 L172 196 L238 152';

function RouteMap({ campus, step }: { campus: string; step: number }) {
  return (
    <svg viewBox="0 0 300 620" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 h-full w-full">
      <defs>
        <pattern id="hp-blocks" width="26" height="26" patternUnits="userSpaceOnUse" patternTransform="rotate(-33)">
          <rect width="26" height="26" fill="#151c27" />
          <path d="M0 0H26M0 0V26" stroke="#263143" strokeWidth="1.3" />
        </pattern>
        <radialGradient id="hp-glow">
          <stop offset="0" stopColor="#e8bb40" stopOpacity="0.5" />
          <stop offset="1" stopColor="#e8bb40" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="300" height="620" fill="url(#hp-blocks)" />
      {/* Hills to the north, parks, and the main roads. */}
      <path d="M0 0H300V92C252 70 214 118 160 92S62 66 0 108Z" fill="#16261f" />
      <path d="M196 232l48-26 22 42-46 28Z M28 300l40-24 20 34-42 26Z M206 470l52-30 24 46-50 30Z" fill="#16281f" />
      <g fill="none" stroke="#35425a" strokeLinecap="round">
        <path d="M-10 352 310 148" strokeWidth="7" />
        <path d="M-10 520 310 316" strokeWidth="5" />
        <path d="M34 120 250 470" strokeWidth="5" />
        <path d="M170 90 320 330" strokeWidth="4" />
        <path d="M-10 190 190 620" strokeWidth="4" />
      </g>
      {/* The route: gold, with a soft glow under it. */}
      <path d={ROUTE} fill="none" stroke="#e8bb40" strokeOpacity="0.22" strokeWidth="13" strokeLinecap="round" strokeLinejoin="round" />
      <path d={ROUTE} fill="none" stroke="#f1cf6c" strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round" />
      <g fill="#0b1018" stroke="#f1cf6c" strokeWidth="3">
        <circle cx="112" cy="262" r="6" />
        <circle cx="172" cy="196" r="6" />
      </g>
      <circle cx="238" cy="152" r="22" fill="url(#hp-glow)" />
      <circle cx="238" cy="152" r="8" fill="#f1cf6c" stroke="#0b1018" strokeWidth="2.5" />
      <g className="ee-hero-van" style={{ transform: `translate(${VAN[step].x}px, ${VAN[step].y}px)` }}>
        <circle r="44" fill="url(#hp-glow)" />
        <circle r="17" fill="#e8bb40" stroke="#0b1018" strokeWidth="2" />
        <path d="M-9 -5.5h14.5l3.5 4.5v5H-9Z M-9 -1H8.5 M-3 -5.5V-1 M2.5 -5.5V-1" fill="none" stroke="#15110a" strokeWidth="1.6" strokeLinejoin="round" />
        <circle cx="-5" cy="4.5" r="1.8" fill="#15110a" />
        <circle cx="4.5" cy="4.5" r="1.8" fill="#15110a" />
      </g>
      <g className="text-[11px] font-semibold" fill="#eceef2">
        <text x="102" y="250" textAnchor="end">Your stop</text>
        <text x="238" y="134" textAnchor="middle">{campus.length > 18 ? 'Campus' : campus}</text>
      </g>
    </svg>
  );
}

function FactPill({ icon, children }: { icon: IconName; children: string }) {
  return (
    <span className="flex items-center gap-2 whitespace-nowrap rounded-xl border border-white/12 bg-[#0d1219]/95 px-3 py-2 text-[13px] font-medium text-zinc-100 shadow-[0_12px_30px_rgba(0,0,0,0.5)]">
      <Icon name={icon} size={15} className="text-yellow-300" /> {children}
    </span>
  );
}

/**
 * The hero's phone: the live van on a map, with the WhatsApp update a rider
 * gets at that moment. Sample names and times, labelled as an example.
 */
export default function WhatsAppDemo({ campus }: { campus: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const updates = UPDATES(campus);
  const step = useSteps(ref, updates.length);
  const update = updates[step];

  return (
    <div ref={ref} className="mx-auto w-full max-w-[27rem]">
      <div aria-hidden="true" className="relative pb-6">
        <div className="relative mx-auto h-[540px] w-[268px] rounded-[46px] bg-[#0b0d11] p-[9px] shadow-[0_0_0_2px_#3a3d44,0_50px_110px_rgba(0,0,0,0.7),0_0_120px_rgba(232,187,64,0.22)] xl:ml-auto xl:mr-10">
          <div className="relative h-full w-full overflow-hidden rounded-[37px] bg-[#151c27]">
            <RouteMap campus={campus} step={step} />
            <span className="absolute left-1/2 top-2.5 h-[22px] w-[78px] -translate-x-1/2 rounded-full bg-black" />
            <div className="absolute left-4 top-12 rounded-xl border border-white/10 bg-[#0b1018]/95 px-3 py-2 text-[12px] leading-[1.45] shadow-[0_10px_24px_rgba(0,0,0,0.5)]">
              <span className="block font-semibold text-yellow-300">Live van</span>
              <span className="block text-zinc-200"><span className="ee-mono">EE-12</span> · {update.van}</span>
            </div>
          </div>
        </div>

        {/* The same moment, as it reaches the rider on WhatsApp. */}
        <div className="absolute bottom-10 left-0 flex w-[19.5rem] gap-3 rounded-2xl border border-white/12 bg-[#0d1219]/95 p-3.5 shadow-[0_24px_60px_rgba(0,0,0,0.6)] backdrop-blur">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[#25d366] text-white"><Icon name="whatsapp" size={21} /></span>
          <div className="min-w-0 flex-1">
            <p className="flex items-baseline justify-between gap-2">
              <span className="text-[13.5px] font-semibold text-white">Eagle Elites live update</span>
              <span className="shrink-0 text-[11px] text-zinc-400">{update.when}</span>
            </p>
            {/* Room for the longest message, so the card keeps its size. */}
            <p key={step} className="ee-chat-in mt-1 min-h-[3.75rem] text-[13px] leading-5 text-zinc-300">{update.text}</p>
          </div>
        </div>
        <div className="absolute bottom-0 right-0 flex flex-col items-end gap-2 xl:bottom-14 xl:translate-x-6">
          <FactPill icon="user">Driver named</FactPill>
          <FactPill icon="snow">AC available</FactPill>
        </div>
      </div>
      <p className="text-center text-xs text-zinc-400">Example trip</p>
    </div>
  );
}
