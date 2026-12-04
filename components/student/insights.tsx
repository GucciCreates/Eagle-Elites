'use client';

import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import Icon from '@/components/ui/icons';
import { CardHead, GhostButton, inputClass, PrimaryButton, Sheet } from '@/components/student/ui';
import { getPakistanDate } from '@/lib/date/pakistan';
import { EXIT_REASONS, exitMessage, reportCard, type ExitReason, type ReportCard } from '@/lib/insights';
import { CLEAN_MONTH_MAX_STRIKES, formatPoints, type Strike } from '@/lib/punctuality';
import { monthLabel } from '@/lib/student/trip-live';
import { LoadError, LoadingRows } from './ui';
import { useRetry } from '@/lib/use-retry';

const missingTable = (message?: string) => /does not exist|schema cache|could not find/i.test(message ?? '');

type Say = (tone: 'ok' | 'warn' | 'error', text: string) => void;

const firstOf = (iso: string) => `${iso.slice(0, 7)}-01`;
const previousMonth = (iso: string) => {
  const date = new Date(`${firstOf(iso)}T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() - 1);
  return date.toISOString().slice(0, 10);
};

const DEMO: Record<'this' | 'last', ReportCard> = {
  this: { rides: 3, missed: 0, skipped: 1, strikes: 0, lateStrikes: 0, underLimit: true },
  last: { rides: 38, missed: 1, skipped: 2, strikes: 1, lateStrikes: 1, underLimit: true },
};

/** Me › "My month": rides, skips and strikes for this or last month. */
export function ReportCardCard({ supabase, demo, studentId }: { supabase: SupabaseClient; demo: boolean; studentId: string }) {
  const [today] = useState(() => getPakistanDate());
  const [which, setWhich] = useState<'this' | 'last'>('this');
  const [cards, setCards] = useState<Record<'this' | 'last', ReportCard> | null>(demo ? DEMO : null);
  const [hidden, setHidden] = useState(false);
  const { attempt, failed, fail, retry } = useRetry();

  useEffect(() => {
    if (demo) return;
    const from = previousMonth(today);
    void Promise.all([
      supabase.from('daily_assignments').select('assignment_date, attendance_status').eq('student_id', studentId).gte('assignment_date', from).lte('assignment_date', today),
      supabase.from('ride_skips').select('skip_date').eq('student_id', studentId).gte('skip_date', from),
      supabase.from('student_strikes').select('strike_date, points, status, kind').eq('student_id', studentId).gte('strike_date', from),
    ]).then(([trips, skips, strikes]) => {
      if (trips.error) {
        if (missingTable(trips.error.message)) setHidden(true);
        else fail();
        return;
      }
      const input = {
        trips: (trips.data ?? []) as { assignment_date: string; attendance_status: 'present' | 'absent' | null }[],
        skips: skips.error ? [] : (skips.data ?? []).map((row) => row.skip_date as string),
        strikes: strikes.error ? [] : ((strikes.data ?? []) as Strike[]).map((row) => ({ ...row, points: Number(row.points) })),
        limit: CLEAN_MONTH_MAX_STRIKES,
      };
      setCards({ this: reportCard({ ...input, month: firstOf(today) }), last: reportCard({ ...input, month: from }) });
    });
  }, [demo, studentId, supabase, today, attempt, fail]);

  if (hidden) return null;
  const card = cards?.[which];
  const month = which === 'this' ? firstOf(today) : previousMonth(today);
  const items = card
    ? [
        { label: 'Rides', value: String(card.rides), tone: 'text-white' },
        { label: 'Missed', value: String(card.missed), tone: card.missed ? 'text-[var(--st-bad-text)]' : 'text-white' },
        { label: 'Skipped', value: String(card.skipped), tone: 'text-white' },
        { label: 'Strikes', value: formatPoints(card.strikes), tone: card.underLimit ? (card.strikes ? 'text-[var(--st-gold-text)]' : 'text-[var(--st-good-text)]') : 'text-[var(--st-bad-text)]' },
      ]
    : [];

  return (
    <section aria-labelledby="month-title" className="st-card st-rise-2 p-5 sm:p-6">
      <CardHead
        id="month-title"
        title="My month"
        hint={monthLabel(month)}
        action={
          <div role="group" aria-label="Which month" className="grid grid-cols-2 gap-1 rounded-full bg-[var(--st-raised)] p-1">
            {(['this', 'last'] as const).map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={which === value}
                onClick={() => setWhich(value)}
                className={`st-press min-h-9 rounded-full px-3 text-sm font-semibold ${which === value ? 'bg-[var(--st-gold)] text-[#06080c]' : 'text-[var(--st-muted)]'}`}
              >
                {value === 'this' ? 'This' : 'Last'}
              </button>
            ))}
          </div>
        }
      />
      {failed ? (
        <LoadError what="your month" onRetry={retry} />
      ) : !card ? (
        <LoadingRows />
      ) : (
        <>
          <dl className="grid grid-cols-4 gap-2">
            {items.map((item) => (
              <div key={item.label} className="rounded-2xl bg-[var(--st-raised)] px-2 py-3 text-center">
                <dd className={`ee-mono text-2xl font-semibold ${item.tone}`}>{item.value}</dd>
                <dt className="mt-0.5 text-xs text-[var(--st-muted)]">{item.label}</dt>
              </div>
            ))}
          </dl>
          <p className="mt-3 text-sm leading-6 text-[var(--st-muted)]">
            {card.rides === 0 && card.missed === 0
              ? 'No rides yet this month.'
              : !card.underLimit
                ? `${CLEAN_MONTH_MAX_STRIKES} strikes or more this month. Next month is a fresh start.`
                : card.strikes === 0
                  ? 'No strikes. Thank you for being on time!'
                  : `Under ${CLEAN_MONTH_MAX_STRIKES} strikes. Keep it up.`}
          </p>
        </>
      )}
    </section>
  );
}

/** Me › "Leaving us?": asks why, and tells the office. It doesn't cancel anything by itself. */
export function LeavingCard({ supabase, demo, studentId, say }: { supabase: SupabaseClient; demo: boolean; studentId: string; say: Say }) {
  const [open, setOpen] = useState(false);
  const [sent, setSent] = useState(false);

  if (sent) {
    return (
      <section aria-label="Leaving us" className="st-card st-rise flex items-center gap-3 p-5">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[var(--st-good-soft)] text-[var(--st-good-text)]">
          <Icon name="check" size={20} />
        </span>
        <p className="text-[15px] font-semibold">Thanks for telling us. The office will be in touch about your last day and fees.</p>
      </section>
    );
  }

  return (
    <>
      <GhostButton onClick={() => setOpen(true)} className="st-rise-4 w-full">
        Leaving Eagle Elites?
      </GhostButton>
      {open && (
        <LeavingSheet
          onClose={() => setOpen(false)}
          onSend={async (reason, note, lastDay) => {
            const { error } = demo ? { error: null } : await supabase.from('help_messages').insert({ student_id: studentId, message: exitMessage(reason, note, lastDay) });
            if (error) return 'Could not send. Please message the office on WhatsApp.';
            setOpen(false);
            setSent(true);
            say('ok', 'Sent to the office');
            return null;
          }}
        />
      )}
    </>
  );
}

function LeavingSheet({ onClose, onSend }: { onClose: () => void; onSend: (reason: ExitReason, note: string, lastDay: string | null) => Promise<string | null> }) {
  const [reason, setReason] = useState<ExitReason | null>(null);
  const [note, setNote] = useState('');
  const [lastDay, setLastDay] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  return (
    <Sheet title="Leaving Eagle Elites?" subtitle="Tell us why. It helps us get better. Your seat stays until the office confirms your last day." onClose={onClose}>
      <p className="mb-2 text-sm font-semibold text-zinc-300">Main reason</p>
      <div role="radiogroup" aria-label="Main reason" className="flex flex-wrap gap-2">
        {EXIT_REASONS.map((item) => (
          <button
            key={item.key}
            type="button"
            role="radio"
            aria-checked={reason === item.key}
            onClick={() => setReason(item.key)}
            className={`st-press min-h-10 rounded-full border px-3.5 text-sm font-semibold ${reason === item.key ? 'border-[var(--st-gold)] bg-[var(--st-gold-soft)] text-[var(--st-gold-text)]' : 'border-[var(--st-line-strong)] text-zinc-300'}`}
          >
            {item.label}
          </button>
        ))}
      </div>
      <label className="mt-4 block text-sm font-semibold text-zinc-300">
        Last day you need the van <span className="font-normal text-[var(--st-muted)]">(optional)</span>
        <input type="date" value={lastDay} onChange={(event) => setLastDay(event.target.value)} className={`${inputClass} mt-2`} />
      </label>
      <label className="mt-4 block text-sm font-semibold text-zinc-300">
        Anything else? <span className="font-normal text-[var(--st-muted)]">(optional)</span>
        <textarea value={note} maxLength={500} rows={2} onChange={(event) => setNote(event.target.value)} className={`${inputClass} mt-2 py-3`} />
      </label>
      {error && <p className="mt-3 text-sm font-semibold text-[var(--st-bad-text)]">{error}</p>}
      <PrimaryButton
        className="mt-4"
        disabled={!reason || busy}
        busy={busy}
        onClick={async () => {
          if (!reason) return;
          setBusy(true);
          setError('');
          const problem = await onSend(reason, note, lastDay || null);
          setBusy(false);
          if (problem) setError(problem);
        }}
      >
        {busy ? 'Sending…' : 'Tell the office'}
      </PrimaryButton>
    </Sheet>
  );
}
