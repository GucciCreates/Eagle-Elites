'use client';

import { useState, type FormEvent } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import Box from '@/components/office/box';
import { Empty, gateLine } from '@/components/office/trips-page';
import { useToaster } from '@/components/ui/toast';
import { count, type Sector } from '@/lib/office/trips';
import type { Board, BoardTools } from '@/lib/office/use-board';
import { shortDate, weekdayName, type RideTime } from '@/lib/rides';
import { formatClock } from '@/lib/settings/operations';

type Asking = { what: 'copy' | 'rename' | 'days' } | { what: 'time'; time: RideTime | null } | null;

/** The departure times, plan by plan. Regular runs by itself; another plan only on the days it is given. */
export default function DeparturesTab({ tools, supabase, universities }: { tools: BoardTools; supabase: SupabaseClient; universities: string[] }) {
  const say = useToaster();
  const [planId, setPlanId] = useState<string | null>(null);
  const [asking, setAsking] = useState<Asking>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { board, now, change } = tools as BoardTools & { board: Board };
  const plan = board.plans.find((item) => item.id === planId) ?? null;
  const departures = board.times.filter((item) => item.kind === 'departure' && item.active && (item.plan ?? null) === (plan?.id ?? null));
  const usual = board.settings.departure_cutoff;
  /** Universities nobody can leave from. */
  const without = departures.length && departures.every((item) => item.gates?.length) ? universities.filter((name) => !departures.some((item) => item.gates!.some((gate) => gate.university === name))) : [];

  const close = () => {
    setAsking(null);
    setProblem(null);
  };
  const save = async (run: Parameters<typeof change>[0], text: string | ((data: unknown) => string)) => {
    setBusy(true);
    const { problem: failed, data } = await change(run);
    setBusy(false);
    if (failed) return setProblem(failed);
    close();
    say('ok', typeof text === 'string' ? text : text(data));
  };
  const field = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    return (name: string) => String(form.get(name) ?? '').trim();
  };

  const savePlan = (event: FormEvent<HTMLFormElement>) => {
    const name = field(event)('name');
    const renaming = asking?.what === 'rename';
    void save(() => supabase.rpc('save_plan', { p_id: renaming ? plan!.id : null, p_name: name, p_from: renaming ? null : (plan?.id ?? null) }), (id) => {
      setPlanId(String(id));
      return renaming ? 'Name saved' : `${name} is ready. Change its times, then choose its days.`;
    });
  };
  const saveDays = (from: string, to: string, id: string | null) =>
    save(() => supabase.rpc('set_plan_days', { p_from: from, p_to: to || from, p_plan: id }), (told) => (Number(told) ? `Saved. ${count(Number(told), 'student')} got an alert to pick a time.` : 'Saved'));

  return (
    <>
      <div className="of-chips" role="group" aria-label="Plan">
        {[null, ...board.plans].map((item) => <button key={item?.id ?? 'regular'} type="button" aria-pressed={item?.id === plan?.id} onClick={() => setPlanId(item?.id ?? null)}>{item?.name ?? 'Regular'}</button>)}
      </div>
      <div className="of-card">
        {plan ? (
          <>
            <p><b>{plan.name}</b> runs only on the days you choose.</p>
            {plan.days.length > 0 && (
              <ul className="of-list" aria-label={`Days of ${plan.name}`}>
                {plan.days.map((day) => (
                  <li key={day} className="of-top"><span>{weekdayName(day)} {shortDate(day)}</span><button type="button" className="ee-btn ee-btn-ghost of-link" disabled={busy} onClick={() => void save(() => supabase.rpc('set_plan_days', { p_from: day, p_to: day, p_plan: null }), `${shortDate(day)} is Regular again`)}>Back to Regular</button></li>
                ))}
              </ul>
            )}
            <button type="button" className="ee-btn ee-btn-sun" onClick={() => setAsking({ what: 'days' })}>{plan.days.length ? 'Add days' : 'Choose its days'}</button>
          </>
        ) : <p><b>Regular</b> runs every day by itself. For exams or another special day, duplicate it and change the copy.</p>}
        <div className="of-two">
          <button type="button" className="ee-btn ee-btn-secondary" onClick={() => setAsking({ what: 'copy' })}>Duplicate</button>
          {plan && <button type="button" className="ee-btn ee-btn-secondary" onClick={() => setAsking({ what: 'rename' })}>Name or remove</button>}
        </div>
        {problem && !asking && <p role="alert" className="of-note" data-tone="bad">{problem}</p>}
      </div>

      {departures.length ? (
        <ul className="of-card of-list">
          {departures.map((item) => (
            <li key={item.id}>
              <button type="button" className="of-row of-time" onClick={() => setAsking({ what: 'time', time: item })}>
                <time>{formatClock(item.time)}</time><span><b>{gateLine(item) || 'Every university'}</b><small>Students can change until {formatClock(item.closes ?? usual)}</small></span><b className="of-link">Change</b>
              </button>
            </li>
          ))}
        </ul>
      ) : <Empty title="No departures yet">Students can’t choose a time home until you add one.</Empty>}
      {without.length > 0 && <p className="of-note" data-tone="do">No departure yet for {without.join(', ')}. Their students can’t choose a time home.</p>}
      <button type="button" className="ee-btn ee-btn-secondary" onClick={() => setAsking({ what: 'time', time: null })}>Add a departure</button>

      {asking?.what === 'time' && (
        <DepartureBox
          time={asking.time}
          usual={usual}
          sectors={board.sectors}
          universities={universities}
          problem={problem}
          busy={busy}
          onClose={close}
          onSave={(leaves, closes, gates) => void save(() => supabase.rpc('save_departure', { p_id: asking.time?.id ?? null, p_plan: plan?.id ?? null, p_leaves: leaves || null, p_closes: closes || null, p_universities: gates.map((gate) => ({ name: gate.university, at: gate.time || null })) }), 'Saved. Students see it in the app.')}
          onRemove={() => void save(() => supabase.from('ride_times').update({ active: false }).eq('id', asking.time!.id), `${formatClock(asking.time!.time)} is removed`)}
        />
      )}
      {(asking?.what === 'copy' || asking?.what === 'rename') && (
        <Box title={asking.what === 'copy' ? `Duplicate ${plan?.name ?? 'Regular'}` : plan!.name} onClose={close}>
          <form onSubmit={savePlan} noValidate>
            {asking.what === 'copy' && <p className="of-mute">The copy starts with the same {count(departures.length, 'departure')}. Changing it doesn’t change {plan?.name ?? 'Regular'}.</p>}
            <label>Name<input name="name" className="ee-input" maxLength={40} placeholder="Exam" defaultValue={asking.what === 'copy' ? '' : plan!.name} /></label>
            {problem && <p role="alert" className="of-note" data-tone="bad">{problem}</p>}
            <button className="ee-btn ee-btn-sun" disabled={busy}>{busy ? 'Saving…' : asking.what === 'copy' ? 'Make the copy' : 'Save'}</button>
            {asking.what === 'rename' && <button type="button" className="ee-btn ee-btn-secondary" disabled={busy} onClick={() => void save(() => supabase.rpc('remove_plan', { p_id: plan!.id }), `${plan!.name} is removed`)}>Remove this plan</button>}
            <button type="button" className="ee-btn ee-btn-secondary" onClick={close}>Close</button>
          </form>
        </Box>
      )}
      {asking?.what === 'days' && plan && (
        <Box title={`When does ${plan.name} run?`} onClose={close}>
          <form noValidate onSubmit={(event) => {
            const value = field(event);
            void saveDays(value('from'), value('to'), plan.id);
          }}>
            <label>First day<input name="from" type="date" className="ee-input" min={now.date} /></label>
            <label>Last day, if more than one<input name="to" type="date" className="ee-input" min={now.date} /></label>
            <p className="of-mute">Students going home on these days get one alert to pick a time again. Vans already chosen for those departures are taken off.</p>
            {problem && <p role="alert" className="of-note" data-tone="bad">{problem}</p>}
            <button className="ee-btn ee-btn-sun" disabled={busy}>{busy ? 'Saving…' : 'Save and tell students'}</button>
            <button type="button" className="ee-btn ee-btn-secondary" onClick={close}>Close</button>
          </form>
        </Box>
      )}
    </>
  );
}

type Gate = { university: string; time: string };

/** One departure: a time for everyone, or for the universities that are ticked, each with its own. */
function DepartureBox({ time, usual, sectors, universities, problem, busy, onClose, onSave, onRemove }: {
  time: RideTime | null;
  usual: string;
  sectors: Sector[];
  universities: string[];
  problem: string | null;
  busy: boolean;
  onClose: () => void;
  onSave: (leaves: string, closes: string, gates: Gate[]) => void;
  onRemove: () => void;
}) {
  const [leaves, setLeaves] = useState(time?.time ?? '');
  const [closes, setCloses] = useState(time?.closes ?? (time ? usual : ''));
  const [gates, setGates] = useState<Gate[]>(time?.gates ?? []);
  // One that is no longer on the sign-up list can still be taken off here.
  const names = [...new Set([...universities, ...gates.map((gate) => gate.university)])].sort();
  const has = (name: string) => gates.some((gate) => gate.university === name);
  const add = (list: string[]) => setGates([...gates, ...list.filter((name) => !has(name)).map((university) => ({ university, time: leaves }))]);
  const drop = (list: string[]) => setGates(gates.filter((gate) => !list.includes(gate.university)));
  return (
    <Box title={time ? 'Change this departure' : 'Add a departure'} onClose={onClose}>
      <form noValidate onSubmit={(event) => {
        event.preventDefault();
        onSave(leaves, closes, gates);
      }}>
        <label>{gates.length ? 'Usual time' : 'Leaves at'}<input type="time" className="ee-input" value={leaves} onChange={(event) => {
          // Universities that still had the old time follow.
          setGates(gates.map((gate) => (gate.time === leaves ? { ...gate, time: event.target.value } : gate)));
          setLeaves(event.target.value);
        }} /></label>
        <label>Students can change until, that day<input type="time" className="ee-input" value={closes} onChange={(event) => setCloses(event.target.value)} /></label>
        <fieldset className="of-gates">
          <legend><b>Which universities?</b></legend>
          <p className="of-mute">{gates.length ? 'Only the ticked ones. Give each its own time.' : 'Every university, at the same time. Tick some to give each its own time.'}</p>
          {sectors.length > 0 && (
            <div className="of-chips" role="group" aria-label="Sectors">
              {sectors.map((sector) => {
                const all = sector.universities.length > 0 && sector.universities.every(has);
                return <button key={sector.id} type="button" aria-pressed={all} onClick={() => (all ? drop(sector.universities) : add(sector.universities))}>{sector.name}</button>;
              })}
            </div>
          )}
          {names.map((name) => {
            const gate = gates.find((item) => item.university === name);
            return (
              <div key={name} className="of-gate">
                <label className="of-check"><input type="checkbox" checked={Boolean(gate)} onChange={() => (gate ? drop([name]) : add([name]))} />{name}</label>
                {gate && <input type="time" aria-label={`${name} leaves at`} className="ee-input" value={gate.time} onChange={(event) => setGates(gates.map((item) => (item === gate ? { ...gate, time: event.target.value } : item)))} />}
              </div>
            );
          })}
        </fieldset>
        {time && <p className="of-mute">Students whose own time changes get an alert.</p>}
        {problem && <p role="alert" className="of-note" data-tone="bad">{problem}</p>}
        <button className="ee-btn ee-btn-sun" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
        {time && <button type="button" className="ee-btn ee-btn-secondary" disabled={busy} onClick={onRemove}>Remove, students choose again</button>}
        <button type="button" className="ee-btn ee-btn-secondary" onClick={onClose}>Close</button>
      </form>
    </Box>
  );
}

