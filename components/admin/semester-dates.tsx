'use client';

import { useEffect, useState, type ReactNode } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { useToaster } from '@/components/ui/toast';
import { Empty, missingTable, NeedsUpdate, Panel } from '@/components/admin/kit';
import { ghostBtn, input, label, primaryBtn } from '@/components/admin/ui';
import { getPakistanDate } from '@/lib/date/pakistan';
import { failText } from '@/lib/offline';
import { semesterFor, type Term, type TermBreak } from '@/lib/student/bookings';

type Table = 'semesters' | 'term_breaks';
type Draft = { id: string | null; university: string; starts_on: string; ends_on: string; reason: string };
const BLANK: Draft = { id: null, university: '', starts_on: '', ends_on: '', reason: '' };
const longDate = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

/** Setup › Holidays & semesters: when each university's semester runs, and its breaks. */
export default function SemesterDates({ supabase, universities, riding }: { supabase: SupabaseClient; universities: string[]; /** Universities with active riders now. */ riding: string[] }) {
  const say = useToaster();
  const today = getPakistanDate();
  const [terms, setTerms] = useState<Term[] | null>(null);
  const [breaks, setBreaks] = useState<TermBreak[]>([]);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    void Promise.all([supabase.from('semesters').select('*').gte('ends_on', getPakistanDate()).order('starts_on'), supabase.from('term_breaks').select('*').gte('ends_on', getPakistanDate()).order('starts_on')]).then(([semesters, termBreaks]) => {
      setTerms((semesters.data ?? []) as Term[]);
      setBreaks((termBreaks.data ?? []) as TermBreak[]);
      setProblem(semesters.error?.message ?? termBreaks.error?.message ?? null);
    });
  }, [supabase]);

  const save = async (table: Table, draft: Draft) => {
    const row = { university: draft.university, starts_on: draft.starts_on, ends_on: draft.ends_on, ...(table === 'term_breaks' ? { reason: draft.reason.trim() || 'University break' } : {}) };
    const { data, error } = draft.id ? await supabase.from(table).update(row).eq('id', draft.id).select().single() : await supabase.from(table).insert(row).select().single();
    if (error || !data) {
      say('error', error?.code === '23514' && /overlap/.test(error.message) ? error.message : failText('Couldn’t save the dates', error?.message));
      return false;
    }
    const put = <T extends Term>(list: T[]) => [...list.filter((item) => item.id !== data.id), data as T].sort((a, b) => a.starts_on.localeCompare(b.starts_on));
    if (table === 'semesters') setTerms((list) => put(list ?? []));
    else setBreaks((list) => put(list));
    say('ok', `${draft.university} saved.`);
    return true;
  };
  const remove = async (table: Table, id: string) => {
    const { error } = await supabase.from(table).delete().eq('id', id);
    if (error) return say('error', failText('Couldn’t remove the dates', error.message));
    if (table === 'semesters') setTerms((list) => (list ?? []).filter((item) => item.id !== id));
    else setBreaks((list) => list.filter((item) => item.id !== id));
  };

  if (problem) return missingTable(problem) ? <NeedsUpdate what="Semester and break dates" /> : <p role="alert" className="text-sm text-red-200">Couldn’t load the semester dates. Please reload the page.</p>;
  if (!terms) return <span role="status" aria-label="Loading" className="block h-40 animate-pulse rounded-2xl bg-zinc-800/60" />;
  const missing = riding.filter((university) => !semesterFor(terms, university, today));
  return (
    <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
      <Dates
        table="semesters"
        title="Semester dates"
        hint="Students can then book until the last day. Moving the last day also moves the bookings that run until it."
        add="Add semester"
        empty="No semester dates yet."
        rows={terms}
        universities={universities}
        onSave={save}
        onRemove={remove}
        note={
          missing.length > 0 && (
            <p className="mb-4 rounded-xl border border-amber-400/20 bg-amber-400/[0.05] px-4 py-3 text-sm text-amber-100">
              Semester booking is off until you add dates for: {missing.join(', ')}.
            </p>
          )
        }
      />
      <Dates
        table="term_breaks"
        title="University breaks"
        hint="No rides for that university’s students on these days. Faculty and staff keep theirs."
        add="Add break"
        empty="No breaks coming up."
        rows={breaks}
        universities={universities}
        onSave={save}
        onRemove={remove}
      />
    </div>
  );
}

function Dates({ table, title, hint, add, empty, rows, universities, note, onSave, onRemove }: { table: Table; title: string; hint: string; add: string; empty: string; rows: (Term & { reason?: string })[]; universities: string[]; note?: ReactNode; onSave: (table: Table, draft: Draft) => Promise<boolean>; onRemove: (table: Table, id: string) => Promise<void> }) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<Draft>) => setDraft((current) => (current ? { ...current, ...patch } : current));
  const ready = draft && draft.university && draft.starts_on && draft.ends_on && draft.ends_on >= draft.starts_on;
  return (
    <Panel
      id={`${table}-title`}
      title={title}
      hint={hint}
      action={
        !draft && (
          <button type="button" onClick={() => setDraft(BLANK)} className={`${ghostBtn} min-h-11 px-4`}>
            {add}
          </button>
        )
      }
    >
      {note}
      {draft && (
        <form
          className="mb-4 grid grid-cols-2 gap-3 rounded-xl border border-zinc-800 bg-zinc-950/60 p-4"
          onSubmit={(event) => {
            event.preventDefault();
            setBusy(true);
            void onSave(table, draft).then((saved) => {
              setBusy(false);
              if (saved) setDraft(null);
            });
          }}
        >
          <label className={`${label} col-span-2 !mb-0`}>
            University
            <select value={draft.university} onChange={(event) => set({ university: event.target.value })} className={`${input} mt-1.5`}>
              <option value="">Choose a university</option>
              {[...new Set([...universities, draft.university].filter(Boolean))].map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <label className={`${label} !mb-0`}>
            First day
            <input type="date" value={draft.starts_on} onChange={(event) => set({ starts_on: event.target.value })} className={`${input} mt-1.5`} />
          </label>
          <label className={`${label} !mb-0`}>
            Last day
            <input type="date" min={draft.starts_on || undefined} value={draft.ends_on} onChange={(event) => set({ ends_on: event.target.value })} className={`${input} mt-1.5`} />
          </label>
          {table === 'term_breaks' && (
            <label className={`${label} col-span-2 !mb-0`}>
              Name
              <input value={draft.reason} maxLength={80} onChange={(event) => set({ reason: event.target.value })} placeholder="e.g. Winter break" className={`${input} mt-1.5`} />
            </label>
          )}
          <div className="col-span-2 flex gap-2">
            <button type="submit" disabled={!ready || busy} className={`${primaryBtn} min-h-11 px-5 text-sm disabled:opacity-50`}>
              {busy ? 'Saving…' : 'Save dates'}
            </button>
            <button type="button" onClick={() => setDraft(null)} className={`${ghostBtn} min-h-11 px-4`}>
              Cancel
            </button>
          </div>
        </form>
      )}
      {rows.length === 0 ? (
        <Empty>{empty}</Empty>
      ) : (
        <ul className="space-y-2">
          {rows.map((row) => (
            <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-950/60 px-4 py-3">
              <div className="min-w-0">
                <p className="font-medium text-white">{row.university}</p>
                <p className="text-xs text-zinc-400">
                  {row.reason ? `${row.reason} · ` : ''}
                  {row.starts_on === row.ends_on ? longDate(row.starts_on) : `${longDate(row.starts_on)} to ${longDate(row.ends_on)}`}
                </p>
              </div>
              <div className="flex gap-2">
                <button type="button" aria-label={`Change ${row.university} dates`} onClick={() => setDraft({ ...BLANK, ...row, reason: row.reason ?? '' })} className={`${ghostBtn} min-h-11 px-4`}>
                  Change
                </button>
                <button type="button" aria-label={`Remove ${row.university} dates`} onClick={() => void onRemove(table, row.id)} className={`${ghostBtn} min-h-11 px-4`}>
                  Remove
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
