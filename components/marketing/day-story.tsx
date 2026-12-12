'use client';

import { useRef, useState, type ReactNode } from 'react';
import Icon, { type IconName } from '@/components/ui/icons';

type Step = { time: string; title: string; body: string; icon: IconName; screen: ReactNode };

const DAYS = [
  ['Mon', '7:10', '4:30'],
  ['Tue', '8:40', '2:15'],
  ['Wed', '7:10', '4:30'],
  ['Thu', '10:10', '4:30'],
  ['Fri', '7:10', '12:30'],
] as const;

const STEPS: Step[] = [
  {
    time: 'The evening before',
    title: 'Pick your times for each day',
    body: 'Choose your stop, pickup and return from the times the office runs. Classes moved? Change that day until the evening before; the return stays open until the morning.',
    icon: 'calendar',
    screen: (
      <>
        <ScreenTitle eyebrow="My week" title="My rides" />
        <ul className="mt-3 space-y-1.5">
          {DAYS.map(([day, pickup, back]) => (
            <li key={day} className="flex items-center justify-between rounded-xl border border-white/[0.07] bg-white/[0.03] px-3 py-2.5">
              <span className="text-xs font-semibold text-white">{day}</span>
              <span className="ee-mono text-[11px] text-zinc-300">
                {pickup} <span aria-hidden="true" className="text-zinc-500">→</span><span className="sr-only">to</span> {back}
              </span>
            </li>
          ))}
        </ul>
        <p className="mt-2 flex items-center gap-1.5 text-[11px] text-zinc-400"><Icon name="pin" size={12} /> B-17 MultiGardens</p>
        <span className="mt-3 flex min-h-10 items-center justify-center rounded-xl bg-yellow-300 text-xs font-bold text-[#15110a]">Save changes</span>
      </>
    ),
  },
  {
    time: '6:45 AM',
    title: 'Know your van and driver before you leave',
    body: 'Your vehicle, driver and their number are in your dashboard before the trip. Confirm your seat in one tap.',
    icon: 'van',
    screen: (
      <>
        <ScreenTitle eyebrow="Today’s trip" title="Morning pickup · 7:10" />
        <div className="mt-3 rounded-2xl border border-yellow-300/20 bg-yellow-300/[0.06] p-3.5">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-yellow-300 text-[#15110a]"><Icon name="bus" size={20} /></span>
            <div>
              <p className="text-sm font-bold text-white">Coaster EE-12</p>
              <p className="text-[11px] text-zinc-400">AC · 26 seats</p>
            </div>
          </div>
          <dl className="mt-3 grid grid-cols-2 gap-2 text-[11px]">
            <div className="rounded-lg bg-black/25 p-2"><dt className="text-zinc-400">Driver</dt><dd className="mt-0.5 font-semibold text-white">Asif Mehmood</dd></div>
            <div className="rounded-lg bg-black/25 p-2"><dt className="text-zinc-400">Contact</dt><dd className="mt-0.5 flex items-center gap-1 font-semibold text-emerald-300"><Icon name="phone" size={11} /> Call</dd></div>
          </dl>
        </div>
        <span className="mt-3 flex min-h-10 items-center justify-center gap-1.5 rounded-xl bg-emerald-400/90 text-xs font-bold text-[#04170d]"><Icon name="check" size={14} /> Confirm my seat</span>
      </>
    ),
  },
  {
    time: 'Any time',
    title: 'WhatsApp keeps you posted',
    body: 'Your vehicle for the day, holidays, fee reminders and approvals arrive on WhatsApp, so you’re never guessing.',
    icon: 'chat',
    screen: (
      <>
        <ScreenTitle eyebrow="WhatsApp" title="Eagle Elites" />
        <div className="mt-3 space-y-2">
          <Bubble>Your ride for Monday is set: Coaster EE-12. Driver and contact are in your dashboard.</Bubble>
          <Bubble>Holiday notice: no service on 25 December (Quaid-e-Azam Day).</Bubble>
          <Bubble>Reminder: your December fee is due by the 10th.</Bubble>
        </div>
      </>
    ),
  },
];

function ScreenTitle({ eyebrow, title }: { eyebrow: string; title: string }) {
  return (
    <div>
      <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-yellow-200/80">{eyebrow}</p>
      <p className="mt-0.5 text-sm font-bold text-white">{title}</p>
    </div>
  );
}

function Bubble({ children }: { children: ReactNode }) {
  return <p className="max-w-[92%] rounded-2xl rounded-tl-md bg-[#1f2c33] px-3 py-2 text-[11px] leading-4 text-zinc-100">{children}</p>;
}

function Phone({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <div className={`relative mx-auto w-full max-w-[15.5rem] rounded-[2.2rem] border border-white/12 bg-[#05070a] p-2.5 shadow-[0_40px_90px_rgba(0,0,0,0.55)] ${className}`}>
      <div className="relative overflow-hidden rounded-[1.9rem] bg-[#0b1018] px-4 pb-5 pt-9">
        <span aria-hidden="true" className="absolute left-1/2 top-2.5 h-5 w-20 -translate-x-1/2 rounded-full bg-black" />
        {children}
      </div>
    </div>
  );
}

/**
 * "A day with Eagle Elites": three moments with the matching dashboard screen.
 * Swipes sideways on phones, with dots that show where you are.
 */
export default function DayStory() {
  const listRef = useRef<HTMLOListElement>(null);
  const [active, setActive] = useState(0);

  const onScroll = () => {
    const list = listRef.current;
    const first = list?.firstElementChild as HTMLElement | null;
    if (!list || !first) return;
    const step = first.offsetWidth + 16; // card width + gap-4
    setActive(Math.min(STEPS.length - 1, Math.round(list.scrollLeft / step)));
  };
  const goTo = (index: number) => {
    const card = listRef.current?.children[index] as HTMLElement | undefined;
    card?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'start' });
  };

  return (
    <>
      <ol
        ref={listRef}
        onScroll={onScroll}
        aria-label="A day with Eagle Elites"
        // Scrolls sideways on phones, so keyboard users need to be able to reach it.
        tabIndex={0}
        className="-mx-5 mt-10 flex snap-x snap-mandatory gap-4 overflow-x-auto px-5 pb-4 [scrollbar-width:none] sm:-mx-8 sm:px-8 lg:mx-0 lg:grid lg:grid-cols-3 lg:gap-6 lg:overflow-visible lg:px-0 lg:pb-0"
      >
        {STEPS.map((step) => (
          <li key={step.title} className="w-[80%] shrink-0 snap-start rounded-[1.75rem] border border-white/[0.08] bg-white/[0.02] p-5 sm:w-[58%] sm:p-6 lg:w-auto">
            <p className="flex items-center gap-2 text-[13px] font-semibold text-yellow-200">
              <Icon name={step.icon} size={16} />
              <span className="ee-mono">{step.time}</span>
            </p>
            <h3 className="mt-3 text-xl font-bold tracking-tight text-white">{step.title}</h3>
            <p className="mt-2 text-[15px] leading-6 text-zinc-300">{step.body}</p>
            <div className="mt-6">
              <Phone>{step.screen}</Phone>
            </div>
          </li>
        ))}
      </ol>
      <div className="mt-3 flex justify-center gap-1 lg:hidden">
        {STEPS.map((step, i) => (
          <button
            key={step.title}
            type="button"
            onClick={() => goTo(i)}
            aria-label={`Show “${step.title}”`}
            aria-current={i === active ? 'step' : undefined}
            className="grid h-7 w-7 place-items-center"
          >
            <span className={`block h-2 rounded-full transition-all duration-300 ${i === active ? 'w-6 bg-yellow-300' : 'w-2 bg-white/25'}`} />
          </button>
        ))}
      </div>
    </>
  );
}
