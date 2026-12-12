'use client';

import { useEffect, useRef, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import Icon from '@/components/ui/icons';
import { CardHead } from '@/components/student/ui';
import { AppealSheet, friendly, RulesSheet, shortDate } from '@/components/student/punctuality';
import { addDays, getPakistanDate } from '@/lib/date/pakistan';
import { reportCard, type ReportCard } from '@/lib/insights';
import {
  canAppeal,
  CLEAN_MONTH_MAX_STRIKES,
  countedPoints,
  formatPoints,
  ladderStep,
  STRIKE_LABELS,
  STRIKE_STATUS_LABELS,
  strikeOutlook,
  strikeReason,
  type Strike,
} from '@/lib/punctuality';
import { monthProgress, rideStreak, type RideDay } from '@/lib/student/streak';
import { monthLabel } from '@/lib/student/trip-live';

type Say = (tone: 'ok' | 'warn' | 'error', text: string) => void;

/** Rides are missing (null) when they could not be read; strikes too, when the office has no strikes table yet. */
type Rides = { streak: number; thisMonth: ReportCard; lastMonth: ReportCard };
type Data = { rides: Rides | null; monthPoints: number; strikes: Strike[] | null; points: number };

const DEMO: Data = {
  rides: {
    streak: 18,
    thisMonth: { rides: 3, missed: 0, skipped: 1, strikes: 0, lateStrikes: 0, underLimit: true },
    lastMonth: { rides: 38, missed: 1, skipped: 2, strikes: 1, lateStrikes: 1, underLimit: true },
  },
  monthPoints: 0,
  strikes: [],
  points: 0,
};

const TONE = {
  good: 'border-emerald-300/20 bg-[var(--st-good-soft)] text-[var(--st-good-text)]',
  info: 'border-sky-300/20 bg-[var(--st-info-soft)] text-[var(--st-info-text)]',
  warn: 'border-yellow-300/25 bg-[var(--st-gold-soft)] text-[var(--st-gold-text)]',
  bad: 'border-red-300/25 bg-[var(--st-bad-soft)] text-[var(--st-bad-text)]',
} as const;

/** "3 rides · 0 missed · 1 skipped" */
const summary = (card: ReportCard) => `${card.rides} ${card.rides === 1 ? 'ride' : 'rides'} · ${card.missed} missed · ${card.skipped} skipped`;

const R = 34;
const C = 2 * Math.PI * R;

/**
 * Home › "My record": clean rides in a row, this month at a glance and any
 * strikes that still count. The strike list, appeals and last month open
 * under "Details", so the whole record lives in one card.
 */
export default function RecordCard({
  supabase,
  demo,
  studentId,
  waitMinutes,
  focus,
  onFocused,
  say,
  className = '',
}: {
  supabase: SupabaseClient;
  demo: boolean;
  studentId: string;
  waitMinutes: number;
  /** The top bar's strikes button: bring this card into view. */
  focus: boolean;
  onFocused: () => void;
  say: Say;
  className?: string;
}) {
  const [today] = useState(() => getPakistanDate());
  const [data, setData] = useState<Data | null>(demo ? DEMO : null);
  const [open, setOpen] = useState(false);
  const [appealing, setAppealing] = useState<Strike | null>(null);
  const [rulesOpen, setRulesOpen] = useState(false);
  const section = useRef<HTMLElement>(null);

  useEffect(() => {
    if (demo) return;
    const since = addDays(today, -120);
    const lastMonth = `${addDays(`${today.slice(0, 7)}-01`, -1).slice(0, 7)}-01`;
    void Promise.all([
      supabase.from('daily_assignments').select('assignment_date, attendance_status').eq('student_id', studentId).gte('assignment_date', since).lte('assignment_date', today).limit(400),
      supabase.from('ride_skips').select('skip_date').eq('student_id', studentId).gte('skip_date', lastMonth),
      supabase
        .from('student_strikes')
        .select('id, student_id, strike_date, kind, points, note, status, appeal_reason, decision_note')
        .eq('student_id', studentId)
        .gte('strike_date', since)
        .order('strike_date', { ascending: false }),
      supabase.rpc('student_strike_points', { p_student: studentId }),
    ]).then(([trips, skips, strikeRes, total]) => {
      const strikes = strikeRes.error ? null : ((strikeRes.data ?? []) as Strike[]).map((row) => ({ ...row, points: Number(row.points) }));
      const all = strikes ?? [];
      const recent = strikes?.filter((row) => row.strike_date > addDays(today, -30)) ?? null;
      const rows = (trips.data ?? []) as { assignment_date: string; attendance_status: RideDay['status'] }[];
      const input = { trips: rows, skips: skips.error ? [] : (skips.data ?? []).map((row) => row.skip_date as string), strikes: all, limit: CLEAN_MONTH_MAX_STRIKES };
      const thisMonth = reportCard({ ...input, month: today });
      setData({
        rides: trips.error
          ? null
          : {
              streak: rideStreak(rows.map((row) => ({ date: row.assignment_date, status: row.attendance_status ?? null })), all, today),
              thisMonth,
              lastMonth: reportCard({ ...input, month: lastMonth }),
            },
        monthPoints: thisMonth.strikes,
        strikes: recent,
        points: total.error ? (recent ?? []).reduce((sum, row) => sum + countedPoints(row), 0) : Number(total.data ?? 0),
      });
    });
  }, [demo, studentId, supabase, today]);

  // Waits for the numbers: the card grows when they arrive, which would cut the scroll short.
  const ready = data !== null;
  useEffect(() => {
    if (!focus || !ready) return;
    section.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    section.current?.focus({ preventScroll: true });
    onFocused();
  }, [focus, onFocused, ready]);

  // Nothing could be read: no card rather than an empty one.
  if (data && !data.rides && !data.strikes) return null;

  const rides = data?.rides ?? null;
  const strikes = data?.strikes ?? [];
  const points = data?.points ?? 0;
  const step = ladderStep(points);
  const outlook = strikeOutlook(strikes, today);
  const counts = (strike: Strike) => countedPoints(strike) > 0 && (outlook.clearsOn.get(strike.id) ?? '') > today;
  const month = monthProgress(today);
  const name = monthLabel(today).split(' ')[0];
  const lost = (data?.monthPoints ?? 0) >= CLEAN_MONTH_MAX_STRIKES;

  return (
    <section ref={section} tabIndex={-1} aria-labelledby="record-title" aria-busy={!data} className={`st-card st-rise-4 scroll-mt-24 p-5 outline-none sm:p-6 ${className}`}>
      <CardHead
        id="record-title"
        title="My record"
        hint="Only you and the office see this"
        action={
          <button type="button" onClick={() => setRulesOpen(true)} className="st-press min-h-10 rounded-full border border-[var(--st-line-strong)] px-3 text-sm font-semibold">
            Rules
          </button>
        }
      />
      {!data ? (
        <p className="min-h-[84px] text-sm text-[var(--st-muted)]">Loading…</p>
      ) : (
        <>
          {rides && (
            <div className="flex items-center gap-5">
              <div className="relative h-[84px] w-[84px] shrink-0">
                <svg viewBox="0 0 84 84" className="h-full w-full -rotate-90" role="img" aria-label={`${name}: day ${month.day} of ${month.days}, ${lost ? 'not clean' : 'clean so far'}`}>
                  <circle cx="42" cy="42" r={R} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="8" />
                  <circle
                    cx="42"
                    cy="42"
                    r={R}
                    fill="none"
                    stroke={lost ? '#fca5a5' : 'var(--st-gold)'}
                    strokeWidth="8"
                    strokeLinecap="round"
                    strokeDasharray={C}
                    strokeDashoffset={C * (1 - month.fraction)}
                    className="st-ring"
                  />
                </svg>
                <div aria-hidden="true" className="absolute inset-0 grid place-content-center text-center leading-none">
                  <span className="text-xl font-extrabold tabular-nums">{month.left}</span>
                  <span className="mt-1 text-[10px] font-semibold text-[var(--st-muted)]">{month.left === 1 ? 'day left' : 'days left'}</span>
                </div>
              </div>
              <div className="min-w-0">
                <p className="flex flex-wrap items-baseline gap-x-2">
                  <span className="text-[40px] font-extrabold leading-none tracking-[-0.03em] text-[var(--st-gold-text)]">{rides.streak}</span>
                  <span className="text-[15px] font-semibold text-zinc-200">{rides.streak === 1 ? 'clean ride' : 'clean rides'} in a row</span>
                </p>
                <p className="mt-2 text-sm text-zinc-300">{lost ? `${name} isn't clean this time. A fresh start on the 1st.` : `${name} is clean so far.`}</p>
                <p className="mt-0.5 text-sm text-[var(--st-muted)]">{summary(rides.thisMonth)}</p>
              </div>
            </div>
          )}
          {rides?.streak === 0 && !lost && <p className="mt-3 text-sm text-zinc-300">Be at your stop on time and your streak starts with the next ride.</p>}

          {/* Strikes take space only once there are some. */}
          {data.strikes && points > 0 && (
            <div className={`mt-4 rounded-2xl border p-4 ${TONE[step.tone]}`}>
              <p className="text-[15px] font-bold">
                {formatPoints(points)} strike{points === 1 ? '' : 's'} in the last 30 days
              </p>
              <p className="mt-0.5 text-sm opacity-90">
                {step.title}. {step.text}
              </p>
            </div>
          )}

          {open && (
            <div id="record-details" className="mt-4 border-t border-[var(--st-line)] pt-4">
              {rides && (
                <p className="text-sm text-[var(--st-muted)]">
                  <span className="font-semibold text-zinc-200">Last month:</span> {summary(rides.lastMonth)}
                  {data.strikes && ` · ${formatPoints(rides.lastMonth.strikes)} ${rides.lastMonth.strikes === 1 ? 'strike' : 'strikes'}`}
                </p>
              )}
              {outlook.nextClear && (
                <div className="mt-3 rounded-2xl border border-[var(--st-line)] p-4">
                  <p className="text-[15px] font-semibold">How to clear them</p>
                  <ul className="mt-2 grid gap-2 text-sm">
                    {outlook.earlyOn ? (
                      <li className="flex gap-2">
                        <Icon name="check" size={16} className="mt-0.5 shrink-0 text-[var(--st-gold)]" />
                        <span>
                          No new strikes until <strong className="font-semibold">{shortDate(outlook.earlyOn)}</strong> and one comes off early.
                        </span>
                      </li>
                    ) : (
                      outlook.earlyDone && (
                        <li className="flex gap-2">
                          <Icon name="check" size={16} className="mt-0.5 shrink-0 text-[var(--st-good-text)]" />
                          <span>Two clean weeks already took one strike off.</span>
                        </li>
                      )
                    )}
                    <li className="flex gap-2">
                      <Icon name="clock" size={16} className="mt-0.5 shrink-0 text-[var(--st-gold)]" />
                      <span>
                        Your oldest strike stops counting on <strong className="font-semibold">{shortDate(outlook.nextClear)}</strong>.
                      </span>
                    </li>
                    {strikes.some(canAppeal) && (
                      <li className="flex gap-2">
                        <Icon name="flag" size={16} className="mt-0.5 shrink-0 text-[var(--st-gold)]" />
                        <span>Think one is wrong? Tap Appeal next to it.</span>
                      </li>
                    )}
                  </ul>
                </div>
              )}
              {data.strikes &&
                (strikes.length === 0 ? (
                  <p className="mt-3 text-sm text-[var(--st-muted)]">No strikes in the last 30 days. You&apos;ve been on time.</p>
                ) : (
                  <ul className="mt-4 divide-y divide-[var(--st-line)]">
                    {strikes.map((strike) => (
                      <li key={strike.id} className="flex items-start gap-3 py-3">
                        <span className="ee-mono mt-0.5 w-8 shrink-0 text-center text-sm font-semibold text-[var(--st-gold-text)]">
                          {strike.points > 0 ? `+${formatPoints(strike.points)}` : 'Free'}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-[15px] font-semibold">{STRIKE_LABELS[strike.kind]}</p>
                          <p className="text-xs text-[var(--st-muted)]">{shortDate(strike.strike_date)}</p>
                          <p className="mt-1 text-sm">
                            {strikeReason(strike.kind, waitMinutes)}
                            {strike.note ? <span className="text-[var(--st-muted)]"> Note: {strike.note}</span> : null}
                          </p>
                          {counts(strike) && (
                            <p className="mt-1 text-xs text-[var(--st-muted)]">Stops counting on {shortDate(outlook.clearsOn.get(strike.id)!)}</p>
                          )}
                          {strike.status !== 'active' && (
                            <p className={`mt-1 text-xs font-bold ${strike.status === 'forgiven' ? 'text-[var(--st-good-text)]' : strike.status === 'kept' ? 'text-[var(--st-bad-text)]' : 'text-[var(--st-info-text)]'}`}>
                              {STRIKE_STATUS_LABELS[strike.status]}
                              {strike.decision_note ? ` · ${strike.decision_note}` : ''}
                            </p>
                          )}
                        </div>
                        {canAppeal(strike) && (
                          <button type="button" onClick={() => setAppealing(strike)} className="st-press min-h-10 shrink-0 rounded-full border border-[var(--st-line-strong)] px-3 text-sm font-semibold">
                            Appeal
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                ))}
            </div>
          )}
          <button
            type="button"
            aria-expanded={open}
            aria-controls={open ? 'record-details' : undefined}
            onClick={() => setOpen((value) => !value)}
            className="st-press mt-4 flex min-h-11 w-full items-center justify-center rounded-2xl border border-[var(--st-line-strong)] text-sm font-semibold"
          >
            {open ? 'Hide details' : strikes.some(canAppeal) ? 'See strikes and appeal' : 'See details'}
          </button>
        </>
      )}

      {appealing && (
        <AppealSheet
          strike={appealing}
          onClose={() => setAppealing(null)}
          onSend={async (reason) => {
            const { data: reply, error } = demo ? { data: null, error: null } : await supabase.rpc('appeal_strike', { p_strike: appealing.id, p_reason: reason });
            if (error) return friendly(error.message, 'Could not send. Try again.');
            // The database settles clear cases itself (no-service day, paused
            // seat, marked not riding, late van) and says why.
            const result = (reply ?? null) as { status?: string; note?: string } | null;
            const forgiven = result?.status === 'forgiven';
            const { data: total, error: totalError } = forgiven ? await supabase.rpc('student_strike_points', { p_student: studentId }) : { data: null, error: null };
            setData(
              (now) =>
                now && {
                  ...now,
                  // A forgiven strike this month can bring the clean month back.
                  monthPoints: forgiven && appealing.strike_date.startsWith(today.slice(0, 7)) ? Math.max(0, now.monthPoints - countedPoints(appealing)) : now.monthPoints,
                  points: forgiven && !totalError ? Number(total ?? 0) : now.points,
                  strikes: (now.strikes ?? []).map((row) =>
                    row.id === appealing.id
                      ? { ...row, status: forgiven ? 'forgiven' : 'appealed', appeal_reason: reason, decision_note: forgiven ? (result?.note ?? null) : row.decision_note }
                      : row,
                  ),
                },
            );
            setAppealing(null);
            say('ok', forgiven ? `Strike removed: ${(result?.note ?? '').replace(/^Checked automatically: /, '')}` : 'Appeal sent. The office will decide soon.');
            return null;
          }}
        />
      )}
      {rulesOpen && <RulesSheet waitMinutes={waitMinutes} onClose={() => setRulesOpen(false)} />}
    </section>
  );
}
