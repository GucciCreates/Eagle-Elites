import type { ReactNode } from 'react';
import Icon from '@/components/ui/icons';

const DAYS = [
  ['Mon', '7:10', '4:30'],
  ['Tue', '8:40', '2:15'],
  ['Wed', '7:10', '4:30'],
] as const;

/** The top of a small phone, running off the bottom of its card. */
function MiniPhone({ children, pad = true }: { children: ReactNode; pad?: boolean }) {
  return (
    <div className="h-full rounded-t-[1.6rem] border border-b-0 border-white/20 bg-[#05070a] px-1.5 pt-1.5 shadow-[0_-6px_40px_rgba(0,0,0,0.4)]">
      <div className={`relative h-full overflow-hidden rounded-t-[1.25rem] bg-[#0d1219] ${pad ? 'px-2.5 pt-8' : ''}`}>
        <span className="absolute left-1/2 top-2 z-10 h-3.5 w-12 -translate-x-1/2 rounded-full bg-black" />
        {children}
      </div>
    </div>
  );
}

const STEPS: { when: string; title: string; body: string; screen: ReactNode }[] = [
  {
    when: 'Evening before',
    title: 'Pick your times',
    body: 'Set pickup and return for each day. Classes moved? Change it that evening.',
    screen: (
      <MiniPhone>
        <p className="text-[12px] font-bold text-white">Book a ride</p>
        <ul className="mt-2 space-y-1.5">
          {DAYS.map(([day, pickup, back], i) => (
            <li key={day} className={`rounded-lg border px-2 py-1.5 ${i === 0 ? 'border-yellow-400/60 bg-yellow-300/[0.08]' : 'border-white/10 bg-white/[0.03]'}`}>
              <span className="block text-[11px] font-semibold text-white">{day}</span>
              <span className="ee-mono block text-[11px] text-zinc-300">{pickup} → {back}</span>
            </li>
          ))}
        </ul>
      </MiniPhone>
    ),
  },
  {
    when: 'Morning pickup',
    title: 'Track the van, swipe to confirm',
    body: 'See your van and driver before you leave home, and tell the driver you’re coming.',
    screen: (
      <MiniPhone pad={false}>
        <svg viewBox="0 0 140 130" className="block w-full" preserveAspectRatio="xMidYMid slice">
          <rect width="140" height="130" fill="#161e2a" />
          <g stroke="#2a3649" fill="none">
            <path d="M-5 60 145 10M-5 110 145 60M30 0 70 130M85 0 125 130" strokeWidth="5" />
            <path d="M-5 85 145 35M0 0 40 130M58 0 98 130" strokeWidth="1.5" />
          </g>
          <path d="M34 112 58 76 48 46 104 32" fill="none" stroke="#f1cf6c" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="104" cy="32" r="5" fill="#f1cf6c" stroke="#0b1018" strokeWidth="2" />
          <circle cx="56" cy="70" r="20" fill="#e8bb40" opacity="0.22" />
          <circle cx="56" cy="70" r="9.5" fill="#e8bb40" stroke="#0b1018" strokeWidth="1.5" />
        </svg>
        <div className="px-2.5 pt-2">
          <p className="text-[11px] font-semibold text-white"><span className="ee-mono">EE-12</span> · 4 mins</p>
          <span className="mt-1.5 flex items-center gap-1.5 rounded-full bg-yellow-400 p-1 text-[10.5px] font-bold text-[#15110a]">
            <span className="grid h-5 w-5 place-items-center rounded-full bg-[#fff3cf]"><Icon name="arrow-right" size={11} strokeWidth={2.4} /></span>
            Confirm seat
          </span>
        </div>
      </MiniPhone>
    ),
  },
  {
    when: 'Any time',
    title: 'WhatsApp alerts',
    body: 'Your van for the day, holidays and fee reminders arrive as messages.',
    screen: (
      <MiniPhone>
        <p className="flex items-center gap-1.5 text-[12px] font-bold text-white"><Icon name="whatsapp" size={14} className="text-[#25d366]" /> Eagles Elite</p>
        <div className="mt-2 space-y-1.5 text-[11px] leading-[1.35] text-zinc-100">
          <p className="rounded-lg rounded-tl-sm bg-[#1f2c33] px-2 py-1.5">Monday is set: Coaster EE-12.</p>
          <p className="rounded-lg rounded-tl-sm bg-[#1f2c33] px-2 py-1.5">No service on 25 December.</p>
          <p className="rounded-lg rounded-tl-sm bg-[#1f2c33] px-2 py-1.5">Your December fee is due.</p>
        </div>
      </MiniPhone>
    ),
  },
];

/** "A day with Eagles Elite": three moments, each with a small look at its screen. */
export default function DayStory() {
  return (
    <ol className="mt-5 grid gap-3 sm:gap-4 lg:grid-cols-3">
      {STEPS.map((step, i) => (
        <li key={step.title} className="flex min-h-[13.5rem] gap-4 overflow-hidden rounded-2xl border border-white/10 bg-[#121821] pl-5 pr-4 pt-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]">
          <div className="min-w-0 flex-1 pb-5">
            <p className="text-[14px] text-yellow-200"><span className="ee-mono">{i + 1}.</span> {step.when}</p>
            <h3 className="mt-1.5 text-[18px] font-semibold leading-6 text-white">{step.title}</h3>
            <p className="mt-2 text-[14.5px] leading-6 text-zinc-300">{step.body}</p>
          </div>
          {/* Sample screens: the words beside them say the same thing. */}
          <div aria-hidden="true" className="w-[8.6rem] shrink-0">{step.screen}</div>
        </li>
      ))}
    </ol>
  );
}
