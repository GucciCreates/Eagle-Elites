'use client';

import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import Icon from '@/components/ui/icons';
import { GhostButton, inputClass, Notice, PrimaryButton, Sheet } from '@/components/student/ui';
import { addDays, getPakistanDate, getPakistanTime } from '@/lib/date/pakistan';
import { STRIKE_LABELS, type Strike } from '@/lib/punctuality';
import { formatClock } from '@/lib/settings/operations';

const missing = (message?: string) => /does not exist|schema cache|could not find/i.test(message ?? '');
/** Rule messages from the database are written for students. */
export const friendly = (message: string, fallback: string) =>
  /reason|cutoff|today or tomorrow|no ride|already|reached you|appealed|say what/i.test(message) ? message : fallback;

export const shortDate = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString('en-PK', { weekday: 'short', day: 'numeric', month: 'short' });

export function AppealSheet({ strike, onClose, onSend }: { strike: Strike; onClose: () => void; onSend: (reason: string) => Promise<string | null> }) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <Sheet title="Appeal this" subtitle={`${STRIKE_LABELS[strike.kind]} · ${shortDate(strike.strike_date)}`} onClose={onClose}>
      <label className="block text-sm font-semibold text-zinc-300">
        What happened?
        <textarea value={reason} maxLength={300} rows={3} onChange={(event) => setReason(event.target.value)} placeholder="e.g. I was at the stop, the van went past" className={`${inputClass} mt-2 py-3`} />
      </label>
      <p className="mt-2 text-xs text-[var(--st-muted)]">You can appeal each one once. The points stay off until the office decides.</p>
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

export function RulesSheet({ waitMinutes, onClose }: { waitMinutes: number; onClose: () => void }) {
  const rules: [string, string][] = [
    ['Be at your stop 5 minutes early', `The van waits ${waitMinutes} minutes after it arrives, then leaves.`],
    ['Your score', 'Everyone starts each month at 100. Only you and the office see it.'],
    ['Not at the stop', '10 points off.'],
    ['Van kept waiting', `Picked up more than ${waitMinutes} minutes after the van arrived: 5 points off. If it comes early, the wait starts at your stop’s time.`],
    ['Cancel after the 9 PM cutoff', 'Two free emergency cancels a month, then 5 points off each.'],
    ['Van late?', 'If the van is more than 5 minutes late, you lose nothing.'],
    ['Think it’s wrong?', 'You can appeal once each time you lose points.'],
    ['Under 70', 'A warning. Under 50, the office calls you.'],
    ['Clean month', 'A score of 70 or more and the fee paid on time.'],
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
 * arrives. Tells the student the cost first (free emergency or 5 points).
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
          Before {formatClock(cutoff)} switch off tomorrow on Home instead. It&apos;s free.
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
              ? 'After the cutoff: two free emergency cancels a month, then 5 points off each.'
              : freeLeft > 0
                ? `This one is free (${freeLeft} of 2 free left this month).`
                : 'You have used both free cancels this month. This one takes 5 points off your score.'}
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
