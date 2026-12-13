'use client';

import { useEffect, useRef, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import Icon from '@/components/ui/icons';
import { Glyph } from '@/components/student/ui';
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

/** The card itself: emerald while things are clean, warmer as strikes add up. */
const SURFACE = {
  good: 'border-emerald-400/25 [background:linear-gradient(90deg,rgba(74,222,128,0.14),rgba(74,222,128,0.07)),var(--st-card)]',
  info: 'border-sky-300/25 [background:linear-gradient(90deg,rgba(56,189,248,0.12),rgba(56,189,248,0.05)),var(--st-card)]',
  warn: 'border-yellow-300/30 [background:linear-gradient(90deg,rgba(232,187,64,0.13),rgba(232,187,64,0.05)),var(--st-card)]',
  bad: 'border-red-300/30 [background:linear-gradient(90deg,rgba(248,113,113,0.14),rgba(248,113,113,0.06)),var(--st-card)]',
} as const;

/**
 * Home › "My record": a slim badge with clean rides in a row and this month,
 * plus any strikes that still count. The strike list, appeals and last month
 * open under "Details", so the whole record lives in one card.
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

  // Share of this month's rides the rider actually took (days skipped in time don't count).
  const turns = rides ? rides.thisMonth.rides + rides.thisMonth.missed : 0;
  const caught = turns ? Math.round((rides!.thisMonth.rides / turns) * 100) : null;
  const tone = points > 0 ? step.tone : lost ? 'warn' : 'good';

  return (
    <section ref={section} tabIndex={-1} aria-labelledby="record-title" aria-busy={!data} className={`st-rise-3 scroll-mt-24 rounded-[18px] border px-4 py-4 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] outline-none ${SURFACE[tone]} ${className}`}>
      <h2 id="record-title" className="sr-only">My record</h2>
      {!data ? (
        <p className="min-h-[46px] text-sm text-[var(--st-muted)]">Loading your record…</p>
      ) : (
        <>
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              {rides ? (
                <p className="text-[16px] font-semibold leading-snug">
                  <span className="ee-mono">{rides.streak}</span> {rides.streak === 1 ? 'clean ride' : 'clean rides'} in a row
                </p>
              ) : (
                <p className="text-[16px] font-semibold">Your record</p>
              )}
              {rides && <p className="mt-0.5 text-[13.5px] text-zinc-300">{rides.streak === 0 && !lost ? 'Be at your stop on time to start a streak.' : `${lost ? `${name} not clean` : 'Clean month'} · ${rides.thisMonth.rides} ${rides.thisMonth.rides === 1 ? 'ride' : 'rides'} so far`}</p>}
            </div>
            {caught !== null && (
              <span className={`inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-full border border-current/35 px-3 text-[14px] font-semibold ${TONE[tone].split(' ').pop()}`} title="This month's rides you took">
                <Icon name="check" size={14} strokeWidth={2.6} />
                <span className="ee-mono">{caught}%</span>
                <span className="sr-only">of this month&apos;s rides taken</span>
              </span>
            )}
          </div>

          {/* Strikes take space only once there are some. */}
          {data.strikes && points > 0 && (
            <div className={`mt-3 rounded-xl border p-3.5 ${TONE[step.tone]}`}>
              <p className="text-[15px] font-bold">
                {formatPoints(points)} strike{points <= 1 ? '' : 's'} in the last 30 days
              </p>
              <p className="mt-0.5 text-sm opacity-90">
                {step.title}. {step.text}
              </p>
            </div>
          )}

          {open && (
            <div id="record-details" className="mt-4 border-t border-white/10 pt-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 text-sm text-zinc-300">
                  <p>{lost ? `${name} isn't clean this time. A fresh start on the 1st.` : `${name} is clean so far. ${month.left} ${month.left === 1 ? 'day' : 'days'} left.`}</p>
                  {rides && (
                    <p className="mt-1">
                      <span className="font-semibold text-zinc-100">This month:</span> {summary(rides.thisMonth)}
                    </p>
                  )}
                  {rides && (
                    <p className="mt-1">
                      <span className="font-semibold text-zinc-100">Last month:</span> {summary(rides.lastMonth)}
                      {data.strikes && ` · ${formatPoints(rides.lastMonth.strikes)} ${rides.lastMonth.strikes === 1 ? 'strike' : 'strikes'}`}
                    </p>
                  )}
                  <p className="mt-1 text-xs text-[var(--st-muted)]">Only you and the office see this.</p>
                </div>
                <button type="button" onClick={() => setRulesOpen(true)} className="st-press min-h-10 shrink-0 rounded-full border border-white/20 px-3 text-sm font-semibold">
                  Rules
                </button>
              </div>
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
            className="st-press mt-2 -mb-2 flex min-h-11 items-center gap-1.5 text-sm font-semibold text-zinc-200"
          >
            {open ? 'Hide details' : strikes.some(canAppeal) ? 'See strikes and appeal' : 'See details'}
            <Glyph name="chevron" size={15} className={`transition-transform ${open ? '-rotate-90' : 'rotate-90'}`} />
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
