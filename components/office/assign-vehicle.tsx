'use client';

import { useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import Box from '@/components/office/box';
import { useToaster } from '@/components/ui/toast';
import { areasIn, busyWith, count, gatesOf, hasLeft, onRoad, tripOf, type OfficeDay } from '@/lib/office/trips';
import type { Board, BoardTools } from '@/lib/office/use-board';
import { columnsOf, emptyColumn, seatStudents, unique, type VanColumn, type VanSetup } from '@/lib/office/van-setup';
import type { RideTime } from '@/lib/rides';
import { formatClock } from '@/lib/settings/operations';

/** The vans of one departure side by side: where each picks up, where it drops off, and a comment. */
export default function AssignVehicle({ day, time, tools, supabase }: { day: OfficeDay; time: RideTime; tools: BoardTools; supabase: SupabaseClient }) {
  const say = useToaster();
  const { board, now, change } = tools as BoardTools & { board: Board };
  const { vans, setups } = board;
  const trip = tripOf(day, time, vans);
  /** null: nothing changed here, so it follows the vans as they are. */
  const [draft, setDraft] = useState<VanColumn[] | null>(null);
  const [name, setName] = useState('');
  const [used, setUsed] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const gone = hasLeft(day, time, now);

  const columns = draft ?? columnsOf(trip, (van) => onRoad(day, time.id, van)?.note ?? null);
  const seats = seatStudents(trip.riders, columns, vans);
  const inside = (van: string) => trip.riders.filter((rider) => seats.get(rider.id) === van);
  const left = trip.riders.filter((rider) => !seats.get(rider.id));
  const universities = gatesOf(time, trip.riders);
  const stops = unique([...(time.gates ?? []).map((gate) => gate.university), ...universities.map((gate) => gate.name)]).map((item) => ({ name: item, time: time.gates?.find((gate) => gate.university === item)?.time ?? time.time })).sort((a, b) => a.time.localeCompare(b.time));
  const areas = areasIn(trip.riders).map(([area]) => area);

  const edit = (i: number, more: Partial<VanColumn>) => {
    setProblem(null);
    setDraft(columns.map((column, at) => (at === i ? { ...column, ...more } : column)));
  };
  const resize = (n: number) => {
    if (n >= 1 && n <= 20) setDraft(Array.from({ length: n }, (_, i) => columns[i] ?? emptyColumn()));
  };
  const blank = () => {
    setProblem(null);
    setUsed(null);
    setName('');
    setDraft([emptyColumn()]);
  };
  const load = (setup: VanSetup) => {
    setProblem(null);
    setUsed(setup.id);
    setName(setup.name);
    setDraft(setup.vans.map((column) => ({ ...emptyColumn(), ...column })));
  };
  /** What stops this table from being used, in the office's words. */
  const wrong = () => {
    for (const [i, column] of columns.entries()) {
      const van = vans.find((item) => item.id === column.van);
      if (!van) return `Choose a vehicle for van ${i + 1}.`;
      if (!van.running) return `${van.number} is not running. Choose another one.`;
      const out = busyWith(day, van.id, time);
      if (out) return `${van.number} is out at ${formatClock(out.time)}. Choose another one.`;
      if (columns.some((other, at) => at < i && other.van === column.van)) return `${van.number} is there twice.`;
    }
    return null;
  };
  const check = () => {
    const text = wrong();
    setProblem(text);
    if (!text) setAsking(true);
  };
  const apply = async (send: boolean) => {
    setBusy(true);
    const list = [...columns.map((column) => ({ van: column.van as string | null, note: column.note.trim() || null, students: inside(column.van).map((rider) => rider.id) })), ...(left.length ? [{ van: null, note: null, students: left.map((rider) => rider.id) }] : [])];
    const { problem: failed, data } = await change(() => supabase.rpc('set_vans', { p_date: day.date, p_time: time.id, p_vans: list, p_send: send }));
    setBusy(false);
    setAsking(false);
    if (failed) return setProblem(failed);
    setDraft(null);
    say('ok', send ? `Set for departure. ${count(Number(data) || 0, 'student')} got an alert with their van.` : 'Saved. Students don’t see it yet.');
  };
  const keep = async () => {
    const text = name.trim();
    if (!text) return setProblem('Give it a task name first.');
    const old = setups.find((item) => item.name.trim().toLowerCase() === text.toLowerCase());
    setBusy(true);
    const { problem: failed } = await change(() => (old ? supabase.from('van_setups').update({ name: text, vans: columns }).eq('id', old.id) : supabase.from('van_setups').insert({ name: text, vans: columns })));
    setBusy(false);
    setProblem(failed);
    if (!failed) say('ok', `${text} is under Existing Settings`);
  };
  const remove = async (setup: VanSetup) => {
    const { problem: failed } = await change(() => supabase.from('van_setups').delete().eq('id', setup.id));
    setProblem(failed);
    if (!failed) say('ok', `${setup.name} is removed`);
  };
  const tick = (list: string[], item: string) => (list.includes(item) ? list.filter((other) => other !== item) : [...list, item]);

  if (gone || day.cancelled.has(time.id) || !trip.riders.length) return <p className="of-mute">{gone ? 'This departure has left.' : day.cancelled.has(time.id) ? 'This departure is cancelled.' : 'Nobody has picked this time yet, so there is nobody to put in a van.'}</p>;
  return (
    <div className="of-assign">
      <div className="of-assign-top">
        <div className="of-fields">
          <button type="button" className="of-btn" onClick={blank}>Create New</button>
          <label>Task Name<input className="ee-input" maxLength={40} placeholder="2 vans" value={name} onChange={(event) => setName(event.target.value)} /></label>
          <label>No of Vans<input className="ee-input" type="number" inputMode="numeric" min={1} max={20} value={columns.length} onChange={(event) => resize(Number(event.target.value))} /></label>
        </div>
        <fieldset className="of-sub">
          <legend>Existing Settings</legend>
          {setups.length ? setups.map((setup) => (
            <div key={setup.id} className="of-setup">
              <label><input type="radio" name="setup" checked={used === setup.id} onChange={() => load(setup)} />{setup.name}</label>
              <button type="button" className="of-link" aria-label={`Remove ${setup.name}`} onClick={() => void remove(setup)}>Remove</button>
            </div>
          )) : <small>Save a setup to use it again.</small>}
          <button type="button" className="of-btn" disabled={busy} onClick={() => void keep()}>Save this setup</button>
        </fieldset>
      </div>
      <div className="of-scroll" tabIndex={0} role="region" aria-label="Vans side by side">
        <table className="of-table of-vans">
          <thead><tr><th>Name / Type</th>{columns.map((_, i) => <th key={i}>Van {i + 1}</th>)}</tr></thead>
          <tbody>
            <tr><th>Vehicle</th>{columns.map((column, i) => (
              <td key={i}>
                <select aria-label={`Vehicle of van ${i + 1}`} value={column.van} onChange={(event) => edit(i, { van: event.target.value })}>
                  <option value="">Choose</option>
                  {vans.map((van) => {
                    const out = busyWith(day, van.id, time);
                    const taken = columns.some((other, at) => at !== i && other.van === van.id);
                    return <option key={van.id} value={van.id} disabled={van.id !== column.van && (!van.running || Boolean(out) || taken)}>{van.type} {van.number}{!van.running ? ', not running' : out ? `, out at ${formatClock(out.time)}` : ''}</option>;
                  })}
                </select>
              </td>
            ))}</tr>
            <tr><th>Seating Capacity</th>{columns.map((column, i) => {
              const van = vans.find((item) => item.id === column.van);
              const n = van ? inside(van.id).length : 0;
              return <td key={i}>{van ? <><b>{van.seats}</b> <Pilled over={n > van.seats}>{count(n, 'student')}</Pilled></> : ''}</td>;
            })}</tr>
            <tr><th>Pickup Sequence</th>{columns.map((column, i) => (
              <td key={i}><Ticks label={`Pickup of van ${i + 1}`} all="Every university" items={stops.map((stop) => [stop.name, `${formatClock(stop.time)} ${stop.name}`])} chosen={column.universities} onTick={(item) => edit(i, { universities: tick(column.universities, item) })} /></td>
            ))}</tr>
            <tr><th>Drop-off Stations / Route</th>{columns.map((column, i) => (
              <td key={i}><Ticks label={`Drop-off of van ${i + 1}`} all="Every area" items={areas.map((area) => [area, area])} chosen={column.areas} onTick={(item) => edit(i, { areas: tick(column.areas, item) })} /></td>
            ))}</tr>
            <tr><th>Additional Comment</th>{columns.map((column, i) => (
              <td key={i}><input className="ee-input" aria-label={`Comment for van ${i + 1}`} maxLength={200} placeholder="Students in it see this" value={column.note} onChange={(event) => edit(i, { note: event.target.value })} /></td>
            ))}</tr>
          </tbody>
        </table>
      </div>
      {left.length > 0 && columns.some((column) => column.van) && <p className="of-note" data-tone="do">No van yet for {left.map((rider) => rider.name).join(', ')}.</p>}
      {problem && <p role="alert" className="of-note" data-tone="bad">{problem}</p>}
      <div className="of-end">
        {draft && <button type="button" className="ee-btn ee-btn-secondary" onClick={() => { setDraft(null); setUsed(null); setProblem(null); }}>Undo changes</button>}
        <button type="button" className="ee-btn ee-btn-sun" disabled={busy} onClick={check}>Set for Departure</button>
      </div>
      {asking && (
        <Box title={`Set the ${formatClock(time.time)} departure?`} onClose={() => setAsking(false)}>
          <ul className="of-stops">
            {columns.map((column) => {
              const van = vans.find((item) => item.id === column.van)!;
              const n = inside(van.id).length;
              return <li key={column.van}><span>{van.type} {van.number}</span><b>{n > van.seats ? `${n} students, only ${van.seats} seats` : `${n} of ${van.seats} seats`}</b></li>;
            })}
          </ul>
          {left.length > 0 ? <p className="of-note" data-tone="bad">{left.length === 1 ? 'This student has' : `These ${left.length} students have`} no van: {left.map((rider) => rider.name).join(', ')}. Give everyone a van before you send.</p> : <p className="of-mute">Each student gets an alert and sees only their own van.</p>}
          {!left.length && <button type="button" className="ee-btn ee-btn-sun" disabled={busy} onClick={() => void apply(true)}>{busy ? 'Sending…' : 'Set it and tell students'}</button>}
          <button type="button" className="ee-btn ee-btn-secondary" disabled={busy} onClick={() => void apply(false)}>Save, don’t tell students yet</button>
          <button type="button" className="ee-btn ee-btn-secondary" onClick={() => setAsking(false)}>Back</button>
        </Box>
      )}
    </div>
  );
}

const Pilled = ({ over, children }: { over: boolean; children: React.ReactNode }) => <span className="of-pill" data-tone={over ? 'bad' : 'wait'}>{children}</span>;

/** Tick some, or none for all of them. */
function Ticks({ label, all, items, chosen, onTick }: { label: string; all: string; items: [string, string][]; chosen: string[]; onTick: (item: string) => void }) {
  return (
    <fieldset aria-label={label} className="of-ticks">
      {!items.some(([item]) => chosen.includes(item)) && <small>{chosen.length ? 'Nobody today' : all}</small>}
      {items.map(([item, text]) => <label key={item}><input type="checkbox" checked={chosen.includes(item)} onChange={() => onTick(item)} />{text}</label>)}
    </fieldset>
  );
}
