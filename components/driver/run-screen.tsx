'use client';

import { useEffect, useState } from 'react';
import Icon from '@/components/ui/icons';
import type { TripLeg } from '@/lib/ops/trip-messages';
import { buzz } from '@/lib/driver/daylight';

/** Above this many students the progress is one bar instead of a segment each. */
const MAX_SEGMENTS = 24;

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
  hereStatus: string | null;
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
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="flex items-baseline gap-2">
            <span className="ee-mono text-[30px] font-semibold leading-none">
              {handled}/{total}
            </span>
            <span className="text-base text-[var(--d-muted)]">{morning ? 'done' : 'dropped off'}</span>
          </p>
          <div
            role="progressbar"
            aria-label="Trip progress"
            aria-valuemin={0}
            aria-valuemax={total}
            aria-valuenow={handled}
            className={total <= MAX_SEGMENTS ? 'mt-2 flex gap-1' : 'mt-2 h-2.5 overflow-hidden rounded-full bg-[var(--d-line)]'}
          >
            {total <= MAX_SEGMENTS ? (
              Array.from({ length: total }, (_, index) => (
                <span
                  key={index}
                  className={`h-2.5 flex-1 rounded-full transition-colors duration-500 ${
                    index < handled ? 'bg-[var(--d-good)]' : index === handled ? 'd-blink bg-[var(--d-gold)]' : 'bg-[var(--d-line)]'
                  }`}
                />
              ))
            ) : (
              <div className="d-bar h-full rounded-full bg-[var(--d-good)]" style={{ width: `${(handled / Math.max(total, 1)) * 100}%` }} />
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={onProblem}
          className="d-press flex min-h-[52px] items-center gap-1.5 rounded-2xl border-2 border-[var(--d-bad-line)] px-4 text-base font-bold text-[var(--d-bad-text)]"
        >
          <Icon name="alert" size={20} /> Problem
        </button>
      </div>

      <section key={current.id} aria-label="Current student" className="d-rise flex flex-col gap-4 rounded-[28px] border-2 border-[var(--d-gold)] bg-[var(--d-card)] p-5">
        <div className="flex items-center gap-4">
          <span className="ee-mono d-pulse grid h-14 w-14 shrink-0 place-items-center rounded-full bg-[var(--d-gold)] text-2xl font-semibold text-[#06080c]">
            {position}
          </span>
          <div className="min-w-0">
            <p className="text-sm font-bold uppercase tracking-[0.08em] text-[var(--d-gold-text)]">
              Now{current.time ? ` · ${current.time}` : ''}
            </p>
            <h1 className="text-[30px] font-extrabold leading-tight tracking-tight [overflow-wrap:anywhere]">{current.name}</h1>
          </div>
        </div>
        {current.place && (
          <p className="flex items-start gap-2 text-[19px] font-semibold">
            <Icon name="pin" size={24} className="mt-0.5 shrink-0 text-[var(--d-gold)]" />
            {current.place}
          </p>
        )}
        <div className={`grid gap-2.5 ${morning ? 'grid-cols-2' : 'grid-cols-1'}`}>
          {morning &&
            (left === null ? (
              <button
                type="button"
                onClick={() => {
                  buzz();
                  onHere();
                }}
                className="d-press flex min-h-[60px] items-center justify-center gap-2 rounded-2xl border-2 border-[var(--d-wa-line)] bg-[var(--d-good-soft)] px-2 text-lg font-bold text-[var(--d-wa-text)]"
              >
                <Icon name={canMessage ? 'whatsapp' : 'pin'} size={24} />
                I&apos;m here
              </button>
            ) : (
              <div
                role="timer"
                aria-live="off"
                aria-label={waited ? `Waited ${waitMinutes} minutes` : `Waiting, ${clock(left)} left`}
                className={`flex min-h-[60px] flex-col items-center justify-center rounded-2xl border-2 px-2 text-center ${waited ? 'border-[var(--d-bad-line)] text-[var(--d-bad-text)]' : 'border-[var(--d-wa-line)] text-[var(--d-wa-text)]'}`}
              >
                <span className="ee-mono text-[22px] font-semibold leading-none">{waited ? `${waitMinutes}:00` : clock(left)}</span>
                <span className="mt-1 text-xs font-bold">{waited ? 'Waited · you can go' : hereStatus && hereStatus !== 'Waiting' ? hereStatus : 'Waiting'}</span>
              </div>
            ))}
          {current.tel ? (
            <a
              href={current.tel}
              className="d-press flex min-h-[60px] items-center justify-center gap-2 rounded-2xl border-2 border-[var(--d-call-line)] bg-[rgba(96,165,250,0.1)] text-lg font-bold text-[var(--d-call-text)]"
            >
              <Icon name="phone" size={24} /> Call
            </a>
          ) : (
            <span className="flex min-h-[60px] items-center justify-center rounded-2xl border-2 border-dashed border-[var(--d-line)] px-2 text-center text-base text-[var(--d-muted)]">
              No number
            </span>
          )}
        </div>
      </section>

      <button
        type="button"
        onClick={() => {
          buzz([40, 60, 40]);
          onDone();
        }}
        disabled={busy}
        className="d-press flex min-h-[104px] items-center justify-center gap-3 rounded-[26px] bg-[var(--d-good)] text-[26px] font-extrabold text-[var(--d-good-ink)] shadow-[0_12px_30px_rgba(74,222,128,0.25)] disabled:opacity-60"
      >
        <Icon name="check" size={34} strokeWidth={3} />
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
          className={`d-press min-h-[64px] rounded-[20px] border-2 text-[19px] font-bold disabled:opacity-60 ${waited ? 'border-[var(--d-bad-line)] text-[var(--d-bad-text)]' : 'border-[var(--d-line)]'}`}
        >
          {waited ? 'Not here · leave now' : 'Not coming today'}
        </button>
      )}

      {upcoming.length > 0 && (
        <section aria-labelledby="next-title" className="mt-auto pt-2">
          <h2 id="next-title" className="mb-1 text-sm font-bold uppercase tracking-[0.08em] text-[var(--d-muted)]">
            Next · tap to go there first
          </h2>
          <ul>
            {upcoming.map((stop) => (
              <li key={stop.id} className="border-t border-[var(--d-line)]">
                <button type="button" onClick={() => onChoose(stop.id)} className="d-press flex min-h-14 w-full items-center gap-3 text-left">
                  <span className="ee-mono grid h-9 w-9 shrink-0 place-items-center rounded-full border-2 border-[var(--d-line)] text-base">{stop.n}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-lg font-semibold">{stop.name}</span>
                    {stop.place && <span className="block truncate text-sm text-[var(--d-muted)]">{stop.place}</span>}
                  </span>
                  {stop.time && <span className="ee-mono shrink-0 text-base text-[var(--d-muted)]">{stop.time}</span>}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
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
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
