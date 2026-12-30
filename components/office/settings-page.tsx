'use client';

import { useState, type FormEvent } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import ArrivalsTab from '@/components/office/arrivals-tab';
import Box from '@/components/office/box';
import DeparturesTab from '@/components/office/departures-tab';
import { Empty, Pill } from '@/components/office/trips-page';
import UniversitiesTab, { type University } from '@/components/office/universities-tab';
import { useToaster } from '@/components/ui/toast';
import { count, type Van } from '@/lib/office/trips';
import type { Board, BoardTools } from '@/lib/office/use-board';

const TABS = { departures: 'Departures', arrivals: 'Arrivals', vans: 'Vans', universities: 'Universities' };

/** Departure and arrival times, vans with their drivers, and universities with their sectors. */
export default function SettingsPage({ tools, supabase, universities, onUniversities, open, item, go }: { tools: BoardTools; supabase: SupabaseClient; /** As students choose them when they sign up. */ universities: University[]; onUniversities: () => Promise<void>; /** The tab in the address. */ open: string | undefined; /** What is open in that tab. */ item: string | undefined; go: (page: string) => void }) {
  const say = useToaster();
  const tab = open && open in TABS ? open : 'departures';
  /** 'new', or the one being changed. */
  const [van, setVan] = useState<Van | 'new' | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { board, change } = tools as BoardTools & { board: Board };

  const close = () => {
    setVan(null);
    setProblem(null);
  };
  const save = async (run: Parameters<typeof change>[0], text: string) => {
    setBusy(true);
    const { problem: failed } = await change(run);
    setBusy(false);
    if (failed) return setProblem(failed);
    close();
    say('ok', text);
  };
  const field = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    return (name: string) => String(form.get(name) ?? '').trim();
  };

  const saveVan = (event: FormEvent<HTMLFormElement>) => {
    const value = field(event);
    const own = van === 'new' ? null : van;
    void save(
      () => supabase.rpc('save_van', { p_id: own?.id ?? null, p_number: value('number'), p_type: value('type'), p_seats: Number(value('seats')) || 0, p_driver: value('driver'), p_phone: value('phone'), p_running: own ? value('running') === 'on' : true }),
      `Van ${value('number')} is saved`,
    );
  };

  return (
    <>
      <div className="of-seg of-tabs" role="group" aria-label="What to change">
        {Object.entries(TABS).map(([name, title]) => <button key={name} type="button" aria-pressed={tab === name} onClick={() => go(`settings/${name}`)}>{title}</button>)}
      </div>
      {tab === 'departures' ? (
        <DeparturesTab tools={tools} supabase={supabase} universities={universities.filter((item) => !item.off).map((item) => item.name)} />
      ) : tab === 'arrivals' ? (
        <ArrivalsTab tools={tools} supabase={supabase} open={item} go={go} />
      ) : tab === 'universities' ? (
        <UniversitiesTab tools={tools} supabase={supabase} universities={universities} onUniversities={onUniversities} />
      ) : (
        <>
          {board.vans.length ? (
            <div className="of-grid">
              {board.vans.map((item) => (
                <article key={item.id} className="of-card" aria-label={`Van ${item.number}`}>
                  <div className="of-top"><span className="of-plate">{item.number}</span>{item.running ? <b>{count(item.seats, 'seat')}</b> : <Pill tone="bad">Not running</Pill>}</div>
                  <p>{item.type}, {item.driver ?? 'no driver yet'}{item.phone && <>, <a href={`tel:${item.phone}`}>{item.phone}</a></>}</p>
                  <button type="button" className="ee-btn ee-btn-secondary" onClick={() => setVan(item)}>Change</button>
                </article>
              ))}
            </div>
          ) : <Empty title="No vans yet">Add your vans, then choose them for each departure.</Empty>}
          <button type="button" className="ee-btn ee-btn-secondary" onClick={() => setVan('new')}>Add a van</button>
        </>
      )}

      {van && (
        <Box title={van === 'new' ? 'Add a van' : `Van ${van.number}`} onClose={close}>
          <form onSubmit={saveVan} noValidate>
            <label>Number<input name="number" className="ee-input" maxLength={20} defaultValue={van === 'new' ? '' : van.number} /></label>
            <label>Type<input name="type" className="ee-input" maxLength={30} placeholder="Hiace" defaultValue={van === 'new' ? '' : van.type} /></label>
            <label>Seats for students<input name="seats" type="number" inputMode="numeric" min={1} max={80} className="ee-input" defaultValue={van === 'new' ? '' : van.seats} /></label>
            <label>Driver<input name="driver" className="ee-input" maxLength={80} defaultValue={van === 'new' ? '' : (van.driver ?? '')} /></label>
            <label>Driver’s phone<input name="phone" type="tel" className="ee-input" maxLength={20} defaultValue={van === 'new' ? '' : (van.phone ?? '')} /></label>
            {van !== 'new' && <label className="of-check"><input name="running" type="checkbox" defaultChecked={van.running} />This van is running</label>}
            <p className="of-mute">Students see the driver’s name and phone once you send them this van.</p>
            {problem && <p role="alert" className="of-note" data-tone="bad">{problem}</p>}
            <button className="ee-btn ee-btn-sun" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
            <button type="button" className="ee-btn ee-btn-secondary" onClick={close}>Close</button>
          </form>
        </Box>
      )}
    </>
  );
}
