'use client';

import { useState, type FormEvent } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import Box from '@/components/office/box';
import { Empty } from '@/components/office/trips-page';
import { useToaster } from '@/components/ui/toast';
import type { Sector } from '@/lib/office/trips';
import type { Board, BoardTools } from '@/lib/office/use-board';

export type University = { name: string; /** Off the sign-up form. */ off: boolean };

/** The universities students can choose, and sectors: named groups of them, a shortcut students never see. */
export default function UniversitiesTab({ tools, supabase, universities, onUniversities }: { tools: BoardTools; supabase: SupabaseClient; universities: University[]; onUniversities: () => Promise<void> }) {
  const say = useToaster();
  const [editing, setEditing] = useState<Sector | 'new' | null>(null);
  /** 'new', or the one being taken off. */
  const [university, setUniversity] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { board, change } = tools as BoardTools & { board: Board };
  const own = editing === 'new' ? null : editing;
  const names = [...new Set([...universities.filter((item) => !item.off).map((item) => item.name), ...(own?.universities ?? [])])].sort();

  const close = () => {
    setEditing(null);
    setUniversity(null);
    setProblem(null);
  };
  const run = async (what: Parameters<typeof change>[0], text: string, list = false) => {
    setBusy(true);
    const { problem: failed } = await change(what);
    setBusy(false);
    if (failed) return setProblem(failed);
    if (list) await onUniversities();
    close();
    say('ok', text);
  };
  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const row = { name: String(form.get('name') ?? '').trim(), universities: form.getAll('university').map(String) };
    if (!row.name) return setProblem('Give the sector a name.');
    if (!row.universities.length) return setProblem('Tick its universities.');
    if (board.sectors.some((item) => item.id !== own?.id && item.name.toLowerCase() === row.name.toLowerCase())) return setProblem(`${row.name} is already on the list.`);
    void run(() => (own ? supabase.from('uni_sectors').update(row).eq('id', own.id) : supabase.from('uni_sectors').insert(row)), `${row.name} is saved`);
  };

  const addUniversity = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const name = String(form.get('name') ?? '').trim();
    void run(() => supabase.rpc('add_university', { p_name: name, p_fee: Math.round(Number(form.get('fee'))) || null }), `${name} is added. Students can choose it when they sign up.`, true);
  };

  return (
    <>
      <h2>Universities</h2>
      <p className="of-mute">Students choose from this list when they sign up.</p>
      {universities.length > 0 && (
        <ul className="of-card of-list" aria-label="Universities">
          {universities.map((item) => (
            <li key={item.name} className="of-top">
              <span>{item.name}{item.off && <small className="of-mute"> (off the sign-up form)</small>}</span>
              {item.off
                ? <button type="button" className="ee-btn ee-btn-ghost of-link" aria-label={`Put ${item.name} back`} disabled={busy} onClick={() => void run(() => supabase.rpc('show_university', { p_name: item.name, p_on: true }), `${item.name} is back on the sign-up form`, true)}>Put back</button>
                : <button type="button" className="ee-btn ee-btn-ghost of-link" aria-label={`Take ${item.name} off`} onClick={() => setUniversity(item.name)}>Take off</button>}
            </li>
          ))}
        </ul>
      )}
      <button type="button" className="ee-btn ee-btn-secondary" onClick={() => setUniversity('new')}>Add a university</button>
      {problem && !editing && !university && <p role="alert" className="of-note" data-tone="bad">{problem}</p>}

      <h2>Sectors</h2>
      <p className="of-mute">A sector is a group of universities. Pick one when you add a departure, and its universities are filled in. Pick two to combine them.</p>
      {board.sectors.length ? (
        <div className="of-grid">
          {board.sectors.map((item) => (
            <article key={item.id} className="of-card" aria-label={`Sector ${item.name}`}>
              <h3>{item.name}</h3>
              <p>{item.universities.join(', ')}</p>
              <button type="button" className="ee-btn ee-btn-secondary" onClick={() => setEditing(item)}>Change</button>
            </article>
          ))}
        </div>
      ) : <Empty title="No sectors yet">For example E9 or H11, each with its universities.</Empty>}
      <button type="button" className="ee-btn ee-btn-secondary" onClick={() => setEditing('new')}>Add a sector</button>
      {university === 'new' && (
        <Box title="Add a university" onClose={close}>
          <form onSubmit={addUniversity} noValidate>
            <label>Name, as students know it<input name="name" className="ee-input" maxLength={80} /></label>
            <label>Monthly fee, in rupees<input name="fee" type="number" inputMode="numeric" min={1} className="ee-input" /></label>
            <p className="of-mute">The website shows both.</p>
            {problem && <p role="alert" className="of-note" data-tone="bad">{problem}</p>}
            <button className="ee-btn ee-btn-sun" disabled={busy}>{busy ? 'Saving…' : 'Add it'}</button>
            <button type="button" className="ee-btn ee-btn-secondary" onClick={close}>Close</button>
          </form>
        </Box>
      )}
      {university && university !== 'new' && (
        <Box title={`Take off ${university}?`} onClose={close}>
          <p>New students can’t choose it any more. Nothing changes for the students you already have there, and you can put it back.</p>
          <p className="of-mute">If it was added by mistake and nobody used it, it is removed completely.</p>
          {problem && <p role="alert" className="of-note" data-tone="bad">{problem}</p>}
          <button type="button" className="ee-btn ee-btn-sun" disabled={busy} onClick={() => void run(() => supabase.rpc('show_university', { p_name: university, p_on: false }), `${university} is off the sign-up form`, true)}>{busy ? 'Saving…' : 'Take it off'}</button>
          <button type="button" className="ee-btn ee-btn-secondary" onClick={close}>Close</button>
        </Box>
      )}
      {editing && (
        <Box title={own ? `Sector ${own.name}` : 'Add a sector'} onClose={close}>
          <form onSubmit={save} noValidate>
            <label>Name<input name="name" className="ee-input" maxLength={40} placeholder="E9" defaultValue={own?.name ?? ''} /></label>
            <fieldset>
              <legend><b>Its universities</b></legend>
              {names.map((name) => <label key={name} className="of-check"><input type="checkbox" name="university" value={name} defaultChecked={own?.universities.includes(name)} />{name}</label>)}
            </fieldset>
            {own && <p className="of-mute">Departures you already made stay as they are.</p>}
            {problem && <p role="alert" className="of-note" data-tone="bad">{problem}</p>}
            <button className="ee-btn ee-btn-sun" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
            {own && <button type="button" className="ee-btn ee-btn-secondary" disabled={busy} onClick={() => void run(() => supabase.from('uni_sectors').delete().eq('id', own.id), `${own.name} is removed`)}>Remove this sector</button>}
            <button type="button" className="ee-btn ee-btn-secondary" onClick={close}>Close</button>
          </form>
        </Box>
      )}
    </>
  );
}
