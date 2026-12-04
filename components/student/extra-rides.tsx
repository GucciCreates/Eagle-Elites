'use client';

import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { CardHead, GhostButton, inputClass, PrimaryButton, Sheet } from '@/components/student/ui';
import { addDays, weekdayOf } from '@/lib/date/pakistan';
import { studentFeeNote } from '@/lib/extra-day-fee';
import { LoadError, LoadingRows } from './ui';
import { useRetry } from '@/lib/use-retry';

const missingTable = (message?: string) => /does not exist|schema cache|could not find/i.test(message ?? '');

type Say = (tone: 'ok' | 'warn' | 'error', text: string) => void;
type Request = {
  id: string;
  ride_date: string;
  note: string | null;
  status: 'waiting' | 'given' | 'declined' | 'cancelled';
  fee?: number | string | null;
  fee_paid_at?: string | null;
};

const COLUMNS = 'id, ride_date, note, status, fee, fee_paid_at';
// Before the fee columns exist (database not updated yet).
const BASIC_COLUMNS = 'id, ride_date, note, status';

const PILL = {
  good: 'bg-[var(--st-good-soft)] text-[var(--st-good-text)]',
  bad: 'bg-[var(--st-bad-soft)] text-[var(--st-bad-text)]',
  gold: 'bg-[var(--st-gold-soft)] text-[var(--st-gold-text)]',
  muted: 'bg-[var(--st-raised)] text-[var(--st-muted)]',
} as const;

const dayLabel = (iso: string) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

/** What a request's status means to the student, given today's date. */
export function requestStatus(request: Pick<Request, 'ride_date' | 'status'>, today: string) {
  if (request.status === 'given') return { tone: 'good' as const, text: 'Seat given. See Home that day.' };
  if (request.status === 'declined') return { tone: 'bad' as const, text: 'The office couldn’t fit you in' };
  if (request.status === 'cancelled') return { tone: 'muted' as const, text: 'Withdrawn' };
  if (request.ride_date <= today) return { tone: 'muted' as const, text: 'No seat came free' };
  return { tone: 'gold' as const, text: 'Waiting for a free seat' };
}

/**
 * My week › "Need an extra day?": ask for a seat on a day you don't usually
 * ride. You get one if a seat on your route is free (someone skips, or the
 * van has room), first asked, first served.
 */
export function ExtraRidesCard({
  supabase,
  demo,
  studentId,
  today,
  holidays,
  say,
}: {
  supabase: SupabaseClient;
  demo: boolean;
  studentId: string;
  today: string;
  holidays: { date: string }[];
  say: Say;
}) {
  const [requests, setRequests] = useState<Request[] | null>(demo ? [] : null);
  const [hidden, setHidden] = useState(false);
  const [open, setOpen] = useState(false);

  const [columns, setColumns] = useState(COLUMNS);
  const { attempt, failed, fail, retry } = useRetry();

  useEffect(() => {
    if (demo) return;
    const load = (select: string) =>
      supabase.from('extra_ride_requests').select(select).eq('student_id', studentId).gte('ride_date', addDays(today, -14)).order('ride_date');
    void (async () => {
      let result = await load(COLUMNS);
      if (result.error) {
        result = await load(BASIC_COLUMNS);
        if (!result.error) setColumns(BASIC_COLUMNS);
      }
      if (result.error) {
        if (missingTable(result.error.message)) setHidden(true);
        else fail();
      } else setRequests((result.data ?? []) as unknown as Request[]);
    })();
  }, [demo, studentId, supabase, today, attempt, fail]);

  if (hidden) return null;

  const withdraw = async (request: Request) => {
    const { error } = demo ? { error: null } : await supabase.from('extra_ride_requests').update({ status: 'cancelled' }).eq('id', request.id);
    if (error) {
      say('error', 'Could not withdraw. Please try again.');
      return;
    }
    setRequests((list) => (list ?? []).map((item) => (item.id === request.id ? { ...item, status: 'cancelled' } : item)));
    say('ok', 'Request withdrawn');
  };

  const shown = (requests ?? []).filter((request) => request.status !== 'cancelled' || request.ride_date > today);

  return (
    <section aria-labelledby="extra-title" className="st-card st-rise-3 p-5 sm:p-6">
      <CardHead
        id="extra-title"
        title="Need an extra day?"
        hint="Ask for a seat on a day you don’t usually ride. If someone on your route skips, the seat is yours."
        action={
          <GhostButton onClick={() => setOpen(true)} className="!min-h-10 !px-4 text-sm">
            Ask
          </GhostButton>
        }
      />
      {failed ? (
        <LoadError what="your requests" onRetry={retry} />
      ) : requests === null ? (
        <LoadingRows />
      ) : shown.length === 0 ? (
        <p className="text-sm text-[var(--st-muted)]">No requests. Seats are given first come, first served.</p>
      ) : (
        <ul className="divide-y divide-[var(--st-line)]">
          {shown.map((request) => {
            const status = requestStatus(request, today);
            const fee = studentFeeNote(request);
            return (
              <li key={request.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 py-3">
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-semibold">{dayLabel(request.ride_date)}</span>
                  {request.note && <span className="block truncate text-xs text-[var(--st-muted)]">{request.note}</span>}
                  {fee && <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${PILL[fee.tone]}`}>{fee.text}</span>}
                </span>
                <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${PILL[status.tone]}`}>{status.text}</span>
                {request.status === 'waiting' && request.ride_date > today && (
                  <button type="button" onClick={() => void withdraw(request)} className="st-press min-h-9 rounded-full px-2 text-sm font-semibold text-[var(--st-muted)] underline underline-offset-4">
                    Withdraw
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {open && (
        <AskSheet
          today={today}
          holidays={holidays}
          taken={new Set((requests ?? []).filter((item) => item.status !== 'cancelled').map((item) => item.ride_date))}
          onClose={() => setOpen(false)}
          onSend={async (date, note) => {
            const existing = (requests ?? []).find((item) => item.ride_date === date);
            const result = demo
              ? { data: { id: `demo-${date}`, ride_date: date, note, status: 'waiting' as const }, error: null }
              : existing
                ? await supabase.from('extra_ride_requests').update({ status: 'waiting' }).eq('id', existing.id).select(columns).single()
                : await supabase.from('extra_ride_requests').insert({ student_id: studentId, ride_date: date, note: note || null }).select(columns).single();
            if (result.error || !result.data) return 'Could not send. Please try again.';
            const saved = result.data as unknown as Request;
            setRequests((list) => [...(list ?? []).filter((item) => item.id !== saved.id), saved].sort((a, b) => a.ride_date.localeCompare(b.ride_date)));
            setOpen(false);
            say('ok', `Asked for ${dayLabel(date)}. We’ll put you in if a seat is free.`);
            return null;
          }}
        />
      )}
    </section>
  );
}

function AskSheet({
  today,
  holidays,
  taken,
  onClose,
  onSend,
}: {
  today: string;
  holidays: { date: string }[];
  taken: Set<string>;
  onClose: () => void;
  onSend: (date: string, note: string) => Promise<string | null>;
}) {
  const days = Array.from({ length: 14 }, (_, index) => addDays(today, index + 1)).filter(
    (date) => weekdayOf(date) !== 'Sunday' && !holidays.some((holiday) => holiday.date === date) && !taken.has(date),
  );
  const [date, setDate] = useState(days[0] ?? '');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  return (
    <Sheet title="Ask for an extra day" subtitle="Your usual stop and van. Some extra days have a fee. If yours does, you’ll see it here." onClose={onClose}>
      <label className="block text-sm font-semibold text-zinc-300">
        Day
        <select value={date} onChange={(event) => setDate(event.target.value)} className={`${inputClass} mt-2`}>
          {days.map((day) => (
            <option key={day} value={day}>
              {dayLabel(day)}
            </option>
          ))}
        </select>
      </label>
      <label className="mt-4 block text-sm font-semibold text-zinc-300">
        Note for the office <span className="font-normal text-[var(--st-muted)]">(optional)</span>
        <input value={note} maxLength={200} placeholder="e.g. Morning only, exam at 9" onChange={(event) => setNote(event.target.value)} className={`${inputClass} mt-2`} />
      </label>
      {error && <p className="mt-3 text-sm font-semibold text-[var(--st-bad-text)]">{error}</p>}
      <PrimaryButton
        className="mt-4"
        disabled={!date || busy}
        busy={busy}
        onClick={async () => {
          setBusy(true);
          setError('');
          const problem = await onSend(date, note.trim());
          setBusy(false);
          if (problem) setError(problem);
        }}
      >
        {busy ? 'Sending…' : 'Ask for this day'}
      </PrimaryButton>
    </Sheet>
  );
}
