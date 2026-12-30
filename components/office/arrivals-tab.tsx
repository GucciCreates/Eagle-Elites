'use client';

import { useState, type FormEvent } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import Box from '@/components/office/box';
import { Empty } from '@/components/office/trips-page';
import { useToaster } from '@/components/ui/toast';
import { areasFrom, minutesBetween, newKey, putIn, readList, type EditArea, type EditStop } from '@/lib/office/stop-list';
import { count } from '@/lib/office/trips';
import type { Board, BoardTools } from '@/lib/office/use-board';
import type { RideTime } from '@/lib/rides';
import { formatClock } from '@/lib/settings/operations';

/** The arrivals, each with every stop and the time the van is there. */
export default function ArrivalsTab({ tools, supabase, open, go }: { tools: BoardTools; supabase: SupabaseClient; /** 'new', or the arrival being changed. */ open: string | undefined; go: (page: string) => void }) {
  const say = useToaster();
  const [moving, setMoving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { board, change } = tools as BoardTools & { board: Board };
  const arrivals = board.times.filter((item) => item.kind === 'arrival' && item.active);
  const cutoff = board.settings.arrival_cutoff;
  const own = arrivals.find((item) => item.id === open);
  if (open === 'new' || own) return <ArrivalEditor key={open} arrival={own} arrivals={arrivals} tools={tools} supabase={supabase} onClose={() => go('settings/arrivals')} />;

  const saveCutoff = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const time = String(new FormData(event.currentTarget).get('time') ?? '');
    setBusy(true);
    const { problem: failed } = await change(() => supabase.rpc('set_arrival_cutoff', { p_time: time || null }));
    setBusy(false);
    setProblem(failed);
    if (failed) return;
    setMoving(false);
    say('ok', `Saved. Students can change until ${formatClock(time)} the day before.`);
  };

  return (
    <>
      <p className="of-mute">Students choose from the stops on these arrivals, also when they sign up.</p>
      {arrivals.length ? (
        <ul className="of-card of-list">
          {arrivals.map((item) => (
            <li key={item.id}>
              <button type="button" className="of-row of-time" onClick={() => go(`settings/arrivals/${item.id}`)}>
                <time>{formatClock(item.time)}</time><span><b>{count(item.stops.length, 'stop')}</b>{item.stops[0] && <small>First: {item.stops[0].name}, {formatClock(item.stops[0].time)}</small>}</span><b className="of-link">Change</b>
              </button>
            </li>
          ))}
        </ul>
      ) : <Empty title="No arrivals yet">Add when a van reaches the universities, and its stops on the way.</Empty>}
      <button type="button" className="ee-btn ee-btn-secondary" onClick={() => go('settings/arrivals/new')}>Add an arrival</button>
      <div className="of-card of-top">
        <span>Students can change until <b>{formatClock(cutoff)}</b> the day before.</span>
        <button type="button" className="ee-btn ee-btn-ghost of-link" onClick={() => setMoving(true)}>Change</button>
      </div>
      {moving && (
        <Box title="Until when can students change?" onClose={() => setMoving(false)}>
          <form onSubmit={saveCutoff} noValidate>
            <label>The day before, until<input name="time" type="time" className="ee-input" defaultValue={cutoff} /></label>
            {problem && <p role="alert" className="of-note" data-tone="bad">{problem}</p>}
            <button className="ee-btn ee-btn-sun" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
            <button type="button" className="ee-btn ee-btn-secondary" onClick={() => setMoving(false)}>Close</button>
          </form>
        </Box>
      )}
    </>
  );
}

/** A page of its own: it can hold sixty stops, and a tap beside a box would lose them. */
function ArrivalEditor({ arrival, arrivals, tools, supabase, onClose }: { arrival: RideTime | undefined; arrivals: RideTime[]; tools: BoardTools; supabase: SupabaseClient; onClose: () => void }) {
  const say = useToaster();
  const [time, setTime] = useState(arrival?.time ?? '');
  const [areas, setAreas] = useState<EditArea[]>(() => areasFrom(arrival));
  const [asking, setAsking] = useState<'paste' | 'remove' | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const total = areas.reduce((sum, area) => sum + area.stops.length, 0);
  const known = arrivals.flatMap((item) => item.stops.map((stop) => ({ name: stop.plain ?? stop.name, area: stop.area })));
  const names = [...new Set(known.flatMap((stop) => stop.area ?? []))].sort();

  const setArea = (key: string, next: Partial<EditArea>) => setAreas(areas.map((area) => (area.key === key ? { ...area, ...next } : area)));
  const setStop = (area: EditArea, key: string, next: Partial<EditStop>) => setArea(area.key, { stops: area.stops.map((stop) => (stop.key === key ? { ...stop, ...next } : stop)) });
  const blank = (): EditStop => ({ key: newKey(), id: null, name: '', time: '' });
  const dropStop = (area: EditArea, key: string) => {
    const stops = area.stops.filter((stop) => stop.key !== key);
    if (stops.length) setArea(area.key, { stops });
    else setAreas(areas.filter((item) => item.key !== area.key));
  };

  const run = async (what: Parameters<typeof tools.change>[0], text: string) => {
    setBusy(true);
    setProblem(null);
    const { problem: failed } = await tools.change(what);
    setBusy(false);
    if (failed) return setProblem(failed);
    say('ok', text);
    onClose();
  };
  const save = (event: FormEvent) => {
    event.preventDefault();
    // A row left completely empty is not a mistake.
    const stops = areas.flatMap((area) => area.stops.filter((stop) => stop.name.trim() || stop.time).map((stop) => ({ id: stop.id, name: stop.name, area: area.area, at: stop.time || null })));
    void run(() => supabase.rpc('save_arrival', { p_id: arrival?.id ?? null, p_time: time || null, p_stops: stops }), `Saved with ${count(stops.length, 'stop')}. Students see it in the app.`);
  };
  const paste = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const list = readList(String(new FormData(event.currentTarget).get('list') ?? ''), time);
    if (!list.length) return setProblem('No stops with a time found. Put one stop on each line, with its time.');
    setAreas(putIn(areas, list, known));
    setAsking(null);
    setProblem(null);
    say('ok', `${count(list.length, 'stop')} read. Check them, then save.`);
  };

  return (
    <>
      <h2>{arrival ? `${formatClock(arrival.time)} arrival` : 'Add an arrival'}</h2>
      <form className="of-arrival" onSubmit={save} noValidate>
        <div className="of-card">
          <label>Reaches the universities at<input type="time" className="ee-input" value={time} onChange={(event) => setTime(event.target.value)} /></label>
          {!arrival && total === 0 && arrivals.some((item) => item.stops.length > 0) && (
            <label>Start with the stops of
              <select value="" onChange={(event) => {
                const from = arrivals.find((item) => item.id === event.target.value);
                if (from) setAreas(areasFrom(from, time ? minutesBetween(from.time, time) : 0));
              }}>
                <option value="">None, start empty</option>
                {arrivals.filter((item) => item.stops.length > 0).map((item) => <option key={item.id} value={item.id}>{formatClock(item.time)} arrival, {count(item.stops.length, 'stop')}</option>)}
              </select>
              <small className="of-mute">Set the time above first: the stops then move by the same minutes. Check each one.</small>
            </label>
          )}
          <button type="button" className="ee-btn ee-btn-secondary" onClick={() => { setProblem(null); setAsking('paste'); }}>Paste a list of stops</button>
        </div>

        <datalist id="of-areas">{names.map((name) => <option key={name} value={name} />)}</datalist>
        {areas.map((area) => (
          <fieldset key={area.key} className="of-card" aria-label={`Stops in ${area.area || 'an area without a name'}`}>
            <label>Area where students live<input className="ee-input" list="of-areas" maxLength={40} placeholder="Wah Cantt" value={area.area} onChange={(event) => setArea(area.key, { area: event.target.value })} /></label>
            <ul className="of-list">
              {area.stops.map((stop) => (
                <li key={stop.key} className="of-stop">
                  <input className="ee-input" aria-label="Stop" maxLength={80} placeholder="Name of the stop" value={stop.name} onChange={(event) => setStop(area, stop.key, { name: event.target.value })} />
                  <input type="time" className="ee-input" aria-label={`Time at ${stop.name || 'this stop'}`} value={stop.time} onChange={(event) => setStop(area, stop.key, { time: event.target.value })} />
                  <button type="button" className="ee-btn ee-btn-ghost of-link" aria-label={`Remove ${stop.name || 'this stop'}`} onClick={() => dropStop(area, stop.key)}>Remove</button>
                </li>
              ))}
            </ul>
            <button type="button" className="ee-btn ee-btn-secondary" onClick={() => setArea(area.key, { stops: [...area.stops, blank()] })}>Add a stop</button>
          </fieldset>
        ))}
        <button type="button" className="ee-btn ee-btn-secondary" onClick={() => setAreas([...areas, { key: newKey(), area: '', stops: [blank()] }])}>Add an area</button>

        {arrival && <p className="of-mute">Students whose own stop or time changes get an alert. A new name for a stop shows on every arrival.</p>}
        {problem && !asking && <p role="alert" className="of-note" data-tone="bad">{problem}</p>}
        <button className="ee-btn ee-btn-sun" disabled={busy}>{busy ? 'Saving…' : total ? `Save ${count(total, 'stop')}` : 'Save'}</button>
        <div className={arrival && "of-two"}>
          <button type="button" className="ee-btn ee-btn-secondary w-full" onClick={onClose}>Close without saving</button>
          {arrival && <button type="button" className="ee-btn ee-btn-secondary" disabled={busy} onClick={() => { setProblem(null); setAsking('remove'); }}>Remove this arrival</button>}
        </div>
      </form>

      {asking === 'paste' && (
        <Box title="Paste a list of stops" onClose={() => setAsking(null)}>
          <form onSubmit={paste} noValidate>
            <label>One stop on each line, with its time<textarea name="list" className="ee-input" rows={9} placeholder={'Hassan Abdal\nFirst stop 8:15 AM\nSecond stop 8:19 AM'} /></label>
            <p className="of-mute">A line without a time is the area of the stops below it. A stop that is already here gets the new time.</p>
            {problem && <p role="alert" className="of-note" data-tone="bad">{problem}</p>}
            <button className="ee-btn ee-btn-sun">Read the list</button>
            <button type="button" className="ee-btn ee-btn-secondary" onClick={() => setAsking(null)}>Close</button>
          </form>
        </Box>
      )}
      {asking === 'remove' && arrival && (
        <Box title={`Remove the ${formatClock(arrival.time)} arrival?`} onClose={() => setAsking(null)}>
          <p>Students who use it get an alert and choose another one.</p>
          {problem && <p role="alert" className="of-note" data-tone="bad">{problem}</p>}
          <button type="button" className="ee-btn ee-btn-sun" disabled={busy} onClick={() => void run(() => supabase.rpc('remove_arrival', { p_id: arrival.id }), `${formatClock(arrival.time)} is removed`)}>{busy ? 'Saving…' : 'Remove it'}</button>
          <button type="button" className="ee-btn ee-btn-secondary" onClick={() => setAsking(null)}>Keep it</button>
        </Box>
      )}
    </>
  );
}
