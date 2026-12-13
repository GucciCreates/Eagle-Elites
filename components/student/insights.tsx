'use client';

import { useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import Icon from '@/components/ui/icons';
import { GhostButton, inputClass, PrimaryButton, Sheet } from '@/components/student/ui';
import { EXIT_REASONS, exitMessage, type ExitReason } from '@/lib/insights';

type Say = (tone: 'ok' | 'warn' | 'error', text: string) => void;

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
        Leaving Eagles Elite?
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
    <Sheet title="Leaving Eagles Elite?" subtitle="Tell us why. It helps us get better. Your seat stays until the office confirms your last day." onClose={onClose}>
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
