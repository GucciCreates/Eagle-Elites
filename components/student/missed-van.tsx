'use client';

import { useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import Icon from '@/components/ui/icons';
import { GhostButton, Notice, PrimaryButton, Sheet } from '@/components/student/ui';
import { CONTACTS } from '@/lib/brand';
import { formatTime12 } from '@/lib/time-options';

type Answer = { moved: true; time: string; van: string | null; driver: string | null; contact: string | null } | { moved: false; why: 'again' | 'last' | 'full'; time?: string };

const WHY = {
  full: (time?: string) => `The next van${time ? ` at ${formatTime12(time)}` : ''} is full.`,
  last: () => 'There is no later van on your route today.',
  again: () => 'You already moved to a later van once today.',
} as const;

/** The van home left without them: a free seat on their own route's next departure, or the office's number. */
export default function MissedVanSheet({ supabase, vehicle, onMoved, onClose }: { supabase: SupabaseClient; vehicle: string | null; onMoved: () => void; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [error, setError] = useState('');

  const ask = async () => {
    setBusy(true);
    setError('');
    const { data, error: failed } = await supabase.rpc('missed_my_van');
    setBusy(false);
    if (failed) {
      // The database's own words are for the student ("Your van has not left yet…"); anything technical is not.
      setError(failed.code === '23514' ? failed.message : 'That did not work. Please call the office.');
      return;
    }
    const result = data as Answer;
    setAnswer(result);
    if (result.moved) onMoved();
  };

  const call = (
    <a href={`tel:+${CONTACTS[0].e164}`} className="st-press flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[var(--st-gold)] px-5 text-[15px] font-bold text-[#06080c]">
      <Icon name="phone" size={18} /> Call the office
    </a>
  );

  if (answer?.moved) {
    return (
      <Sheet title="You have a seat" onClose={onClose}>
        <div className="rounded-2xl border border-yellow-300/40 bg-[var(--st-gold-soft)] p-5 text-center">
          <p className="text-[13px] font-semibold uppercase tracking-[0.06em] text-[var(--st-gold-text)]">Your van</p>
          <p className="ee-mono mt-1 text-[38px] font-bold leading-none text-white">{answer.van ?? 'Ask the office'}</p>
          <p className="mt-3 text-[16px] text-zinc-200">Leaves at {formatTime12(answer.time)}{answer.driver ? ` · ${answer.driver}` : ''}</p>
        </div>
        <PrimaryButton onClick={onClose} className="mt-5">Done</PrimaryButton>
      </Sheet>
    );
  }
  if (answer) {
    return (
      <Sheet title="No seat on a later van" onClose={onClose}>
        <p className="mb-5 text-[15.5px] leading-7 text-zinc-300">{WHY[answer.why](answer.time)} Call the office and they will help you get home.</p>
        {call}
      </Sheet>
    );
  }
  return (
    <Sheet title="Missed your van?" onClose={onClose}>
      <p className="mb-5 text-[15.5px] leading-7 text-zinc-300">
        If {vehicle ?? 'your van'} left without you, we’ll look for a free seat on the next van on your route. If it hasn’t left yet, go to it now: you would give up your seat.
      </p>
      {error && <div className="mb-4 grid gap-3"><Notice tone="error">{error}</Notice>{call}</div>}
      <div className="grid gap-2.5">
        <PrimaryButton busy={busy} disabled={busy} onClick={() => void ask()}>It left, find me a seat</PrimaryButton>
        <GhostButton onClick={onClose}>Go back</GhostButton>
      </div>
    </Sheet>
  );
}
