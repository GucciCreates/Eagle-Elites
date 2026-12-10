'use client';

import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import Icon from '@/components/ui/icons';
import { CardHead, GhostButton, inputClass, Notice, PrimaryButton, Sheet } from '@/components/student/ui';
import { addDays, getPakistanDate, getPakistanTime } from '@/lib/date/pakistan';
import {
  canAppeal,
  countedPoints,
  formatPoints,
  ladderStep,
  STRIKE_LABELS,
  STRIKE_STATUS_LABELS,
  strikeOutlook,
  strikeReason,
  type Strike,
} from '@/lib/punctuality';
import { formatClock } from '@/lib/settings/operations';

type Say = (tone: 'ok' | 'warn' | 'error', text: string) => void;

const missing = (message?: string) => /does not exist|schema cache|could not find/i.test(message ?? '');
/** Rule messages from the database are written for students. */
const friendly = (message: string, fallback: string) =>
  /reason|cutoff|today or tomorrow|no ride|already|reached you|appealed|say what/i.test(message) ? message : fallback;

const TONE = {
  good: 'border-emerald-300/20 bg-[var(--st-good-soft)] text-[var(--st-good-text)]',
  info: 'border-sky-300/20 bg-[var(--st-info-soft)] text-[var(--st-info-text)]',
  warn: 'border-yellow-300/25 bg-[var(--st-gold-soft)] text-[var(--st-gold-text)]',
  bad: 'border-red-300/25 bg-[var(--st-bad-soft)] text-[var(--st-bad-text)]',
} as const;

const shortDate = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString('en-PK', { weekday: 'short', day: 'numeric', month: 'short' });

/** "My record": strikes in the last 30 days, what they mean, and appeals. */
export function RecordCard({ supabase, demo, studentId, waitMinutes, say }: { supabase: SupabaseClient; demo: boolean; studentId: string; waitMinutes: number; say: Say }) {
  const [strikes, setStrikes] = useState<Strike[]>([]);
  const [points, setPoints] = useState(0);
  const [ready, setReady] = useState<boolean | null>(demo ? true : null);
  const [appealing, setAppealing] = useState<Strike | null>(null);
  const [rulesOpen, setRulesOpen] = useState(false);

  useEffect(() => {
    if (demo) return;
    const since = addDays(getPakistanDate(), -30);
    void Promise.all([
      supabase
        .from('student_strikes')
        .select('id, student_id, strike_date, kind, points, note, status, appeal_reason, decision_note')
        .eq('student_id', studentId)
        .gt('strike_date', since)
        .order('strike_date', { ascending: false }),
      supabase.rpc('student_strike_points', { p_student: studentId }),
    ]).then(([list, total]) => {
      if (list.error) {
        if (missing(list.error.message)) setReady(false);
        return;
      }
      const rows = ((list.data ?? []) as Strike[]).map((row) => ({ ...row, points: Number(row.points) }));
      setStrikes(rows);
      setPoints(total.error ? rows.reduce((sum, row) => sum + countedPoints(row), 0) : Number(total.data ?? 0));
      setReady(true);
    });
  }, [demo, studentId, supabase]);

  if (ready === false) return null;
  const step = ladderStep(points);
  const outlook = strikeOutlook(strikes, getPakistanDate());
  const counts = (strike: Strike) => countedPoints(strike) > 0 && (outlook.clearsOn.get(strike.id) ?? '') > getPakistanDate();

  return (
    <section aria-labelledby="record-title" className="st-card st-rise-2 p-5 sm:p-6">
      <CardHead
        id="record-title"
        title="My record"
        hint="Last 30 days · only you and the office see this"
        action={
          <button type="button" onClick={() => setRulesOpen(true)} className="st-press min-h-10 rounded-full border border-[var(--st-line-strong)] px-3 text-sm font-semibold">
            Rules
          </button>
        }
      />
      <div className={`flex items-center gap-4 rounded-2xl border p-4 ${TONE[step.tone]}`}>
        <span className="ee-mono grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-black/20 text-2xl font-semibold" aria-hidden="true">
          {formatPoints(points)}
        </span>
        <div className="min-w-0">
          <p className="text-[15px] font-bold">
            {step.title} · {formatPoints(points)} strike{points === 1 ? '' : 's'}
          </p>
          <p className="mt-0.5 text-sm opacity-90">{step.text}</p>
        </div>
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

      {ready === null ? (
        <p className="mt-4 text-sm text-[var(--st-muted)]">Loading…</p>
      ) : strikes.length === 0 ? (
        <p className="mt-4 text-sm text-[var(--st-muted)]">Nothing here. You&apos;ve been on time.</p>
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
      )}

      {appealing && (
        <AppealSheet
          strike={appealing}
          onClose={() => setAppealing(null)}
          onSend={async (reason) => {
            const { data, error } = demo ? { data: null, error: null } : await supabase.rpc('appeal_strike', { p_strike: appealing.id, p_reason: reason });
            if (error) return friendly(error.message, 'Could not send. Try again.');
            // The database settles clear cases itself (no-service day, paused
            // seat, marked not riding, late van) and says why.
            const result = (data ?? null) as { status?: string; note?: string } | null;
            const forgiven = result?.status === 'forgiven';
            setStrikes((list) =>
              list.map((row) =>
                row.id === appealing.id
                  ? { ...row, status: forgiven ? 'forgiven' : 'appealed', appeal_reason: reason, decision_note: forgiven ? (result?.note ?? null) : row.decision_note }
                  : row,
              ),
            );
            if (forgiven) {
              const { data: total, error: totalError } = await supabase.rpc('student_strike_points', { p_student: studentId });
              if (!totalError) setPoints(Number(total ?? 0));
            }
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

function AppealSheet({ strike, onClose, onSend }: { strike: Strike; onClose: () => void; onSend: (reason: string) => Promise<string | null> }) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <Sheet title="Appeal this strike" subtitle={`${STRIKE_LABELS[strike.kind]} · ${shortDate(strike.strike_date)}`} onClose={onClose}>
      <label className="block text-sm font-semibold text-zinc-300">
        What happened?
        <textarea value={reason} maxLength={300} rows={3} onChange={(event) => setReason(event.target.value)} placeholder="e.g. I was at the stop, the van went past" className={`${inputClass} mt-2 py-3`} />
      </label>
      <p className="mt-2 text-xs text-[var(--st-muted)]">You can appeal each strike once. It still counts until the office decides.</p>
      {error && (
        <div className="mt-3">
          <Notice tone="error">{error}</Notice>
        </div>
      )}
      <PrimaryButton
        className="mt-4"
        disabled={reason.trim().length < 3 || busy}
        busy={busy}
        onClick={async () => {
          setBusy(true);
          setError('');
          const problem = await onSend(reason.trim());
          setBusy(false);
          if (problem) setError(problem);
        }}
      >
        {busy ? 'Sending…' : 'Send appeal'}
      </PrimaryButton>
    </Sheet>
  );
}

function RulesSheet({ waitMinutes, onClose }: { waitMinutes: number; onClose: () => void }) {
  const rules: [string, string][] = [
    ['Be at your stop 5 minutes early', `The van waits ${waitMinutes} minutes after it arrives, then leaves.`],
    ['Not at the stop', '1 strike.'],
    ['Van kept waiting', `Picked up more than ${waitMinutes} minutes after the van arrived: ½ strike.`],
    ['Cancel after the 9 PM cutoff', 'Two free emergency cancels a month, then ½ strike each.'],
    ['Van late?', 'If the van is more than 5 minutes late, you get no strike.'],
    ['Strikes fade', 'Each one counts for 30 days. Two clean weeks remove one early. You can appeal any strike once.'],
    ['At 5 strikes', 'Your seat is paused for a week and the office calls you. Three no-shows in a row also pause it.'],
    ['Clean month', 'Under 3 strikes in the month and the fee paid on time.'],
  ];
  return (
    <Sheet title="Ride rules" subtitle="Fair for everyone on the van" onClose={onClose}>
      <ul className="grid gap-3">
        {rules.map(([title, text]) => (
          <li key={title} className="flex gap-3">
            <Icon name="check" size={18} className="mt-0.5 shrink-0 text-[var(--st-gold)]" />
            <span>
              <span className="block text-[15px] font-semibold">{title}</span>
              <span className="block text-sm text-[var(--st-muted)]">{text}</span>
            </span>
          </li>
        ))}
      </ul>
      <GhostButton onClick={onClose} className="mt-5 w-full">
        Got it
      </GhostButton>
    </Sheet>
  );
}

/**
 * "Can't make it?": after the cutoff for tomorrow, or today before the van
 * arrives. Tells the student the cost first (free emergency or ½ strike).
 */
export function CantMakeItSheet({
  supabase,
  demo,
  cutoff,
  hasRideToday,
  onClose,
  onDone,
}: {
  supabase: SupabaseClient;
  demo: boolean;
  cutoff: string;
  hasRideToday: boolean;
  onClose: () => void;
  onDone: (date: string, free: boolean) => void;
}) {
  const [today] = useState(() => getPakistanDate());
  const tomorrow = addDays(today, 1);
  const afterCutoff = getPakistanTime() >= cutoff;
  const days = [
    ...(hasRideToday ? [{ date: today, label: 'Today' }] : []),
    ...(afterCutoff ? [{ date: tomorrow, label: 'Tomorrow' }] : []),
  ];
  const [date, setDate] = useState(days[0]?.date ?? '');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [freeLeft, setFreeLeft] = useState<number | null>(demo ? 2 : null);

  useEffect(() => {
    if (demo) return;
    const month = `${today.slice(0, 7)}-01`;
    void supabase
      .from('student_strikes')
      .select('id', { count: 'exact', head: true })
      .eq('kind', 'late_cancel')
      .eq('points', 0)
      .gte('strike_date', month)
      .then(({ count, error: countError }) => setFreeLeft(countError ? null : Math.max(0, 2 - (count ?? 0))));
  }, [demo, supabase, today]);

  return (
    <Sheet title="Can't make it?" subtitle="Tell the van so nobody waits for you" onClose={onClose}>
      {days.length === 0 ? (
        <Notice tone="info">
          Before {formatClock(cutoff)} use Skip a ride › Tomorrow instead. It&apos;s free.
        </Notice>
      ) : (
        <>
          {days.length > 1 && (
            <div role="radiogroup" aria-label="Which day" className="mb-4 grid grid-cols-2 gap-2">
              {days.map((day) => (
                <button
                  key={day.date}
                  type="button"
                  role="radio"
                  aria-checked={date === day.date}
                  onClick={() => setDate(day.date)}
                  className={`st-press min-h-12 rounded-2xl border text-[15px] font-semibold ${date === day.date ? 'border-[var(--st-gold)] bg-[var(--st-gold-soft)]' : 'border-[var(--st-line-strong)]'}`}
                >
                  {day.label}
                </button>
              ))}
            </div>
          )}
          <Notice tone={freeLeft === 0 ? 'error' : 'info'}>
            {freeLeft === null
              ? 'After the cutoff: two free emergency cancels a month, then ½ strike each.'
              : freeLeft > 0
                ? `This one is free (${freeLeft} of 2 free left this month).`
                : 'You have used both free cancels this month. This one is ½ strike.'}
          </Notice>
          <label className="mt-4 block text-sm font-semibold text-zinc-300">
            Reason
            <input value={reason} maxLength={300} onChange={(event) => setReason(event.target.value)} placeholder="e.g. Fever, family emergency" className={`${inputClass} mt-2`} />
          </label>
          {error && (
            <div className="mt-3">
              <Notice tone="error">{error}</Notice>
            </div>
          )}
          <PrimaryButton
            className="mt-4"
            disabled={!date || reason.trim().length < 3 || busy}
            busy={busy}
            onClick={async () => {
              setBusy(true);
              setError('');
              const { error: rpcError } = demo ? { error: null } : await supabase.rpc('late_cancel_ride', { p_date: date, p_reason: reason.trim() });
              setBusy(false);
              if (rpcError) {
                setError(missing(rpcError.message) ? 'This needs a quick update on our side. Please call the driver.' : friendly(rpcError.message, 'Could not send. Please call the driver.'));
                return;
              }
              onDone(date, (freeLeft ?? 0) > 0);
            }}
          >
            {busy ? 'Sending…' : 'I won’t be riding'}
          </PrimaryButton>
        </>
      )}
    </Sheet>
  );
}
