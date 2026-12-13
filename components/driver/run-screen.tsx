'use client';

import { useEffect, useState } from 'react';
import Icon from '@/components/ui/icons';
import type { TripLeg } from '@/lib/ops/trip-messages';
import { buzz } from '@/lib/driver/daylight';

/** Above this many students the progress is one bar instead of a segment each. */
const MAX_SEGMENTS = 24;

/** Whether the rider was told "your van is here", and how. */
export type HereStatus = 'sending' | 'whatsapp' | 'push' | 'none';
const HERE_TEXT: Partial<Record<HereStatus, string>> = {
  sending: 'Telling the student…',
  whatsapp: 'Student notified on WhatsApp',
  push: 'Student notified by phone alert',
};

export type RunStop = { id: string; name: string; place: string | null; time: string | null; tel: string | null };

/** The trip itself: one student at a time, big buttons, the next few below. */
export default function RunScreen({
  leg,
  total,
  handled,
  current,
  upcoming,
  onChoose,
  onDone,
  onAbsent,
  onHere,
  hereStatus,
  arrivedAt,
  waitMinutes,
  canMessage,
  busy,
  onProblem,
}: {
  leg: TripLeg;
  total: number;
  handled: number;
  current: RunStop;
  upcoming: (RunStop & { n: number })[];
  onChoose: (id: string) => void;
  onDone: () => void;
  onAbsent: () => void;
  onHere: () => void;
  hereStatus: HereStatus | null;
  /** When the driver tapped "I'm here" at this stop (starts the wait timer). */
  arrivedAt: string | null;
  waitMinutes: number;
  /** False until trip WhatsApps are available. */
  canMessage: boolean;
  busy: boolean;
  onProblem: () => void;
}) {
  const morning = leg === 'morning';
  const position = handled + 1;
  const left = useWaitLeft(morning ? arrivedAt : null, waitMinutes);
  const waited = left === 0;

  return (
    <div className="flex flex-1 flex-col gap-4">
      <div>
        <div className="flex items-center justify-between gap-3">
          <p>
            <span className="ee-mono text-[38px] font-semibold leading-none tracking-tight">
              {two(handled)} / {two(total)}
            </span>
            <span className="sr-only"> {morning ? 'done' : 'dropped off'}</span>
          </p>
          <button
            type="button"
            onClick={onProblem}
            className="d-press flex min-h-[52px] items-center gap-2 rounded-2xl border-2 border-[var(--d-bad-line)]/70 bg-[rgba(248,113,113,0.12)] px-4 text-[17px] font-bold text-[var(--d-bad-text)]"
          >
            <Icon name="alert" size={21} /> Problem
          </button>
        </div>
        <div
          role="progressbar"
          aria-label="Trip progress"
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={handled}
          className={total <= MAX_SEGMENTS ? `mt-3.5 flex ${total > 14 ? 'gap-1' : 'gap-1.5'}` : 'mt-3.5 h-4 overflow-hidden rounded-full bg-[var(--d-line)]'}
        >
          {total <= MAX_SEGMENTS ? (
            Array.from({ length: total }, (_, index) => (
              <span key={index} className="relative flex-1 pb-3">
                <span
                  className={`block h-9 rounded-full transition-colors duration-500 ${
                    index < handled ? 'bg-[var(--d-good)]' : index === handled ? 'bg-[var(--d-gold)] shadow-[0_0_16px_rgba(232,187,64,0.55)]' : 'bg-[var(--d-raised)]'
                  }`}
                />
                {index === handled && <span aria-hidden="true" className="absolute bottom-0 left-1/2 h-0 w-0 -translate-x-1/2 border-x-[7px] border-b-[7px] border-x-transparent border-b-[var(--d-gold)]" />}
              </span>
            ))
          ) : (
            <div className="d-bar h-full rounded-full bg-[var(--d-good)]" style={{ width: `${(handled / Math.max(total, 1)) * 100}%` }} />
          )}
        </div>
      </div>

      <section key={current.id} aria-label="Current student" className="d-rise flex flex-col gap-4 rounded-[20px] border-2 border-[var(--d-gold)] bg-[var(--d-card)] p-4">
        <div className="flex items-center gap-3">
          <span className="ee-mono d-pulse grid h-[52px] w-[52px] shrink-0 place-items-center rounded-full bg-[var(--d-gold)] text-xl font-semibold text-[#06080c]">#{position}</span>
          <p className="ee-mono min-w-0 flex-1 text-[17px] font-semibold uppercase leading-tight text-[var(--d-gold-text)]">
            Now{current.time ? ` · ${current.time}` : ''}
          </p>
          {current.tel ? (
            <a
              href={current.tel}
              aria-label={`Call ${current.name}`}
              className="d-press flex min-h-[52px] shrink-0 items-center gap-2 rounded-full border-2 border-[var(--d-call-line)]/70 bg-[rgba(96,165,250,0.12)] px-4 text-[16px] font-bold text-[var(--d-call-text)]"
            >
              <Icon name="phone" size={20} /> Call
              <span className="max-[419px]:hidden">rider</span>
            </a>
          ) : (
            <span className="shrink-0 rounded-full border-2 border-dashed border-[var(--d-line)] px-3.5 py-2.5 text-sm text-[var(--d-muted)]">No number</span>
          )}
        </div>
        <div>
          <h1 className="text-[32px] font-extrabold leading-[1.1] tracking-tight [overflow-wrap:anywhere]">{current.name}</h1>
          {current.place && (
            <p className="mt-2 flex items-start gap-2 text-[19px] font-semibold text-[var(--d-gold-text)]">
              <Icon name="pin" size={23} className="mt-0.5 shrink-0" />
              {current.place}
            </p>
          )}
        </div>

        {morning &&
          (left === null ? (
            <button
              type="button"
              onClick={() => {
                buzz();
                onHere();
              }}
              className="d-press flex min-h-[72px] items-center justify-center gap-3 rounded-2xl border-2 border-[var(--d-gold)] bg-[rgba(232,187,64,0.12)] px-3 text-[21px] font-bold text-[var(--d-gold-text)]"
            >
              <Icon name={canMessage ? 'whatsapp' : 'pin'} size={27} />
              I&apos;m here
            </button>
          ) : (
            <div className="flex flex-col items-center gap-3">
              <WaitRing left={left} minutes={waitMinutes} />
              {hereStatus && HERE_TEXT[hereStatus] && (
                <p role="status" className={`inline-flex min-h-9 items-center gap-2 rounded-full border px-4 text-[15px] font-semibold ${hereStatus === 'sending' ? 'border-[var(--d-line)] text-[var(--d-muted)]' : 'border-[var(--d-good)]/45 bg-[var(--d-good-soft)] text-[var(--d-good-text)]'}`}>
                  {HERE_TEXT[hereStatus]}
                  {hereStatus !== 'sending' && <Icon name="check" size={17} strokeWidth={2.6} />}
                </p>
              )}
            </div>
          ))}

        <div className={`grid gap-3 ${morning ? 'grid-cols-2' : ''}`}>
          <button
            type="button"
            onClick={() => {
              buzz([40, 60, 40]);
              onDone();
            }}
            disabled={busy}
            className={`d-press d-big-good flex min-h-[88px] items-center justify-center gap-2 rounded-2xl bg-[var(--d-good)] px-1 font-extrabold text-[var(--d-good-ink)] disabled:opacity-60 ${morning ? 'whitespace-nowrap text-[18px] min-[420px]:text-[21px]' : 'text-[24px]'}`}
          >
            <Icon name="check" size={26} strokeWidth={3} />
            {morning ? 'PICKED UP' : 'DROPPED OFF'}
          </button>
          {morning && (
            <button
              type="button"
              onClick={() => {
                buzz();
                onAbsent();
              }}
              disabled={busy}
              className={`d-press flex min-h-[88px] items-center justify-center gap-1 whitespace-nowrap rounded-2xl border-[3px] border-[var(--d-bad-line)] px-0.5 text-[16px] font-extrabold text-[var(--d-bad-text)] disabled:opacity-60 min-[420px]:text-[20px] ${waited ? 'bg-[rgba(248,113,113,0.2)]' : ''}`}
            >
              <Icon name="close" size={21} strokeWidth={2.8} className="shrink-0" />
              NOT COMING
            </button>
          )}
        </div>
      </section>

      {upcoming.length > 0 && (
        <section aria-labelledby="next-title" className="pt-1">
          <h2 id="next-title" className="mb-2.5 flex items-center gap-2.5 text-[15px] font-semibold uppercase tracking-[0.04em] text-[var(--d-muted)]">
            <Icon name="swap" size={19} /> Up next queue
            <span className="sr-only">: tap a student to go there first</span>
          </h2>
          <ul className="grid gap-2.5">
            {upcoming.map((stop) => (
              <li key={stop.id}>
                <button type="button" onClick={() => onChoose(stop.id)} className="d-press flex min-h-[62px] w-full items-center gap-3 rounded-2xl border-2 border-[var(--d-line)] bg-[var(--d-card)] px-4 py-2 text-left">
                  <span className="ee-mono shrink-0 text-[17px] font-semibold text-[var(--d-muted)]">#{stop.n}</span>
                  <span className="min-w-0 flex-1 text-[17px] font-semibold leading-snug">
                    {stop.name}
                    {stop.place && ` · ${stop.place}`}
                    {stop.time && <span className="whitespace-nowrap font-medium text-[var(--d-muted)]"> ({stop.time.replace(/\s?[AP]M$/i, '')})</span>}
                  </span>
                  <Icon name="arrow-right" size={21} className="shrink-0 text-[var(--d-muted)]" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

const two = (value: number) => String(value).padStart(2, '0');
const RING = 2 * Math.PI * 74;

/** The wait at this stop, running down: gold while it lasts, red once it's over. */
function WaitRing({ left, minutes }: { left: number; minutes: number }) {
  const waited = left === 0;
  const total = Math.max(1, minutes * 60);
  const tone = waited ? 'var(--d-bad-line)' : 'var(--d-gold)';
  return (
    <div role="timer" aria-live="off" aria-label={waited ? `Waited ${minutes} minutes` : `Waiting, ${clock(left)} left`} className="relative grid h-[172px] w-[172px] place-items-center">
      <svg viewBox="0 0 172 172" width={172} height={172} aria-hidden="true" className="absolute inset-0 overflow-visible">
        <circle cx="86" cy="86" r="74" fill="none" stroke={tone} strokeOpacity="0.22" strokeWidth="11" />
        <circle
          cx="86"
          cy="86"
          r="74"
          fill="none"
          stroke={tone}
          strokeWidth="11"
          strokeLinecap="round"
          strokeDasharray={RING}
          strokeDashoffset={waited ? 0 : RING * (1 - left / total)}
          transform="rotate(-90 86 86)"
          className="d-ring"
        />
      </svg>
      <div className="px-5 text-center">
        <p className={`ee-mono text-[33px] font-semibold leading-none ${waited ? 'text-[var(--d-bad-text)]' : 'text-[var(--d-gold-text)]'}`}>{waited ? '00:00' : clock(left)}</p>
        <p className="mt-2 text-[13.5px] leading-tight text-[var(--d-muted)]">
          {waited ? (
            <>
              Waited {minutes}:00
              <br />
              <span className="font-bold text-[var(--d-bad-text)]">You can go</span>
            </>
          ) : (
            <>
              Waiting
              <br />
              of {minutes}:00 min
            </>
          )}
        </p>
      </div>
    </div>
  );
}

/** Seconds left of the wait at this stop: null before "I'm here", 0 once over. */
function useWaitLeft(arrivedAt: string | null, minutes: number) {
  const [now, setNow] = useState(() => Date.now());
  const end = arrivedAt ? Date.parse(arrivedAt) + minutes * 60_000 : null;
  useEffect(() => {
    if (end === null) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [end]);
  if (end === null || Number.isNaN(end)) return null;
  return Math.max(0, Math.ceil((end - now) / 1000));
}

function clock(seconds: number) {
  return `${two(Math.floor(seconds / 60))}:${two(seconds % 60)}`;
}
