'use client';

import { useState, type FormEvent, type ReactNode } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import Box from '@/components/office/box';
import { Pill } from '@/components/office/trips-page';
import Icon, { type IconName } from '@/components/ui/icons';
import { useToaster } from '@/components/ui/toast';
import { addDays } from '@/lib/date/pakistan';
import { count, type Plan, type Sector } from '@/lib/office/trips';
import type { Board, BoardTools } from '@/lib/office/use-board';
import { ordinal } from '@/lib/office/van-setup';
import type { RideTime } from '@/lib/rides';

/** A panel with its title bar, refined with Eagles Elite brand styling. */
export function Panel({ icon, title, children, main = false }: { icon: IconName; title: string; children: ReactNode; /** The page's own title. */ main?: boolean }) {
  const Title = main ? 'h1' : 'h2';
  return (
    <section className="of-panel" aria-label={title}>
      <header>
        <span className="of-panel-ico" aria-hidden="true"><Icon name={icon} size={18} /></span>
        <Title>{title}</Title>
      </header>
      <div>{children}</div>
    </section>
  );
}

/** "30/12" */
const short = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;
const REGULAR = 'Regular Session';

/** Create a task, its departure timings, and the list of tasks. */
export default function Tasks({ tools, supabase, universities, sector, onSector, go }: { tools: BoardTools; supabase: SupabaseClient; universities: string[]; sector: string; onSector: (sector: string) => void; go: (page: string) => void }) {
  const say = useToaster();
  /** The task whose times are open; null is Regular. */
  const [openId, setOpenId] = useState<string | null>(null);
  const [asking, setAsking] = useState<{ what: 'publish' | 'revoke'; plan: Plan } | { what: 'copy'; plan: Plan | null } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [formProblem, setFormProblem] = useState<string | null>(null);
  const [sectors, setSectors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const { board, now, change } = tools as BoardTools & { board: Board };
  const open = board.plans.find((plan) => plan.id === openId) ?? null;
  const tomorrow = addDays(now.date, 1);

  const save = async (run: Parameters<typeof change>[0], text: string | ((data: unknown) => string), show: (text: string | null) => void = setProblem) => {
    setBusy(true);
    show(null);
    const { problem: failed, data } = await change(run);
    setBusy(false);
    if (failed) {
      show(failed);
      return null;
    }
    setAsking(null);
    say('ok', typeof text === 'string' ? text : text(data));
    return { data };
  };
  const make = async (event: FormEvent<HTMLFormElement>, plan: Plan | null, from: Plan | null, show: (text: string | null) => void) => {
    event.preventDefault();
    const element = event.currentTarget;
    const form = new FormData(element);
    const name = String(form.get('name') ?? '').trim();
    const done = await save(() => supabase.rpc('save_task', { p_id: plan?.id ?? null, p_name: name, p_day: String(form.get('day') ?? '') || null, p_from: from?.id ?? null }), plan ? 'Saved' : `${name} is created. Check its times, then publish it.`, show);
    if (!done) return;
    if (!plan) element.reset();
    setOpenId(String(done.data));
  };
  /** Answers with the days it still has: only today, when that can't change any more. */
  const revoke = async (id: string) => {
    const { error } = await supabase.rpc('revoke_task', { p_id: id });
    return error ? { data: null, error } : supabase.from('plan_days').select('ride_date').eq('plan_id', id).gte('ride_date', now.date);
  };
  const ask = (next: typeof asking) => {
    setProblem(null);
    setAsking(next);
  };
  /** The day of a task that the dispatcher view can show: it opens the day before. */
  const dayOf = (plan: Plan | null) => [now.date, tomorrow].find((day) => (plan ? plan.days.includes(day) : !board.plans.some((other) => other.days.includes(day))));

  const task = (plan: Plan | null, i: number) => {
    const name = plan?.name ?? REGULAR;
    const day = dayOf(plan);
    const live = !plan || plan.days.length > 0;
    return (
      <tr key={plan?.id ?? 'regular'} data-open={(plan?.id ?? null) === (open?.id ?? null) || undefined}>
        <td className="of-task"><b>{i + 1}.</b> {name}</td>
        <td data-label="Date">{plan ? (plan.days.length ? plan.days.map(short).join(', ') : plan.nextDay ? short(plan.nextDay) : 'No date') : 'Every day'}</td>
        <td data-label="Status">
          <Pill tone={live ? 'good' : 'none'}>{live ? 'Published' : 'Not published'}</Pill>
          {plan && <button type="button" className="of-btn" aria-label={`${live ? 'Revoke' : 'Publish'} ${name}`} onClick={() => ask({ what: live ? 'revoke' : 'publish', plan })}>{live ? 'Revoke' : 'Publish'}</button>}
        </td>
        <td data-label="Actions">
          <button type="button" className="of-btn" aria-label={`Edit ${name}`} onClick={() => { setFormProblem(null); setOpenId(plan?.id ?? null); document.getElementById('departure-timings')?.scrollIntoView({ block: 'center' }); }}>Edit</button>
          <button type="button" className="of-btn" aria-label={`Duplicate ${name}`} onClick={() => ask({ what: 'copy', plan })}><Icon name="copy" size={15} /> Duplicate</button>
        </td>
        <td data-label="Assign Vehicles">
          <button type="button" className="of-btn" disabled={!day} aria-label={`Dispatcher View of ${name}`} onClick={() => { onSector(sectors[plan?.id ?? ''] ?? sector); go(`departures/${day}`); }}>Dispatcher View</button>
          {!day && live && <small>Opens the day before</small>}
        </td>
        <td data-label="Select Sectors">
          <SectorPick sectors={board.sectors} value={sectors[plan?.id ?? ''] ?? sector} label={`Sectors of ${name}`} onPick={(value) => setSectors({ ...sectors, [plan?.id ?? '']: value })} />
        </td>
      </tr>
    );
  };

  return (
    <>
      <Panel icon="settings" title="Admin Settings">
        <div className="of-admin">
          <form key={open ? `${open.id}${open.name}${open.nextDay}${open.days[0]}` : 'new'} className="of-sub" aria-label={open ? 'Edit Task' : 'Create a Task'} noValidate onSubmit={(event) => void make(event, open, null, setFormProblem)}>
            <h3>{open ? 'Edit Task' : 'Create a Task'}</h3>
            <label>Task Name<input name="name" className="ee-input" maxLength={40} defaultValue={open?.name ?? ''} /></label>
            <label>Date<input name="day" type="date" className="ee-input" min={now.date} readOnly={Boolean(open?.days.length)} defaultValue={open?.days[0] ?? open?.nextDay ?? ''} /></label>
            <small>{open?.days.length ? 'Revoke it first to change the date.' : 'For example: Exam Session, 31/12/2026'}</small>
            {formProblem && <p role="alert" className="of-note" data-tone="bad">{formProblem}</p>}
            <button className="ee-btn ee-btn-sun" disabled={busy}>{busy ? 'Saving…' : open ? 'Save Task' : 'Create Task'}</button>
            {open && <button type="button" className="ee-btn ee-btn-secondary" onClick={() => { setFormProblem(null); setOpenId(null); }}>Create a new one</button>}
          </form>
          <Timings key={open?.id ?? 'regular'} plan={open} board={board} universities={universities} change={change} supabase={supabase} />
        </div>
      </Panel>

      <Panel icon="clipboard" title="Published Task (Departure Template)">
        <table className="of-table of-tasks">
          <thead><tr><th>Name</th><th>Date</th><th>Status</th><th>Actions</th><th>Assign Vehicles</th><th>Select Sectors</th></tr></thead>
          <tbody>{[null, ...board.plans].map(task)}</tbody>
        </table>
      </Panel>

      {asking?.what === 'copy' && (
        <Box title={`Duplicate ${asking.plan?.name ?? REGULAR}`} onClose={() => setAsking(null)}>
          <form noValidate onSubmit={(event) => void make(event, null, asking.plan, setProblem)}>
            <p className="of-mute">The copy starts with the same times. Changing it doesn’t change {asking.plan?.name ?? REGULAR}.</p>
            <label>Task Name<input name="name" className="ee-input" maxLength={40} /></label>
            <label>Date<input name="day" type="date" className="ee-input" min={now.date} /></label>
            {problem && <p role="alert" className="of-note" data-tone="bad">{problem}</p>}
            <button className="ee-btn ee-btn-sun" disabled={busy}>{busy ? 'Saving…' : 'Make the copy'}</button>
            <button type="button" className="ee-btn ee-btn-secondary" onClick={() => setAsking(null)}>Close</button>
          </form>
        </Box>
      )}
      {asking?.what === 'publish' && (
        <Box title={`Publish ${asking.plan.name}?`} onClose={() => setAsking(null)}>
          <form noValidate onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            const from = String(form.get('from') ?? '');
            if (!from) return setProblem('Choose the first day.');
            void save(() => supabase.rpc('set_plan_days', { p_from: from, p_to: String(form.get('to') ?? '') || from, p_plan: asking.plan.id }), (told) => (Number(told) ? `Published. ${count(Number(told), 'student')} got an alert to pick a time.` : 'Published'));
          }}>
            <label>First day<input name="from" type="date" className="ee-input" min={now.date} defaultValue={asking.plan.nextDay && asking.plan.nextDay >= now.date ? asking.plan.nextDay : ''} /></label>
            <label>Last day, if more than one<input name="to" type="date" className="ee-input" min={now.date} /></label>
            <p className="of-mute">Students going home on these days get one alert to pick a time again. Vans already chosen for those departures are taken off.</p>
            {problem && <p role="alert" className="of-note" data-tone="bad">{problem}</p>}
            <button className="ee-btn ee-btn-sun" disabled={busy}>{busy ? 'Publishing…' : 'Publish and tell students'}</button>
            <button type="button" className="ee-btn ee-btn-secondary" onClick={() => setAsking(null)}>Close</button>
          </form>
        </Box>
      )}
      {asking?.what === 'revoke' && (
        <Box title={`Revoke ${asking.plan.name}?`} onClose={() => setAsking(null)}>
          <p>{asking.plan.days.map(short).join(', ')} {asking.plan.days.length === 1 ? 'goes' : 'go'} back to the {REGULAR} times. Students whose time changes get one alert. Vans already chosen for those departures are taken off.{asking.plan.days[0] === now.date && asking.plan.days.length > 1 ? ' If a departure has already left today, today stays as it is.' : ''}</p>
          {problem && <p role="alert" className="of-note" data-tone="bad">{problem}</p>}
          <button type="button" className="ee-btn ee-btn-sun" disabled={busy} onClick={() => void save(() => revoke(asking.plan.id), (left) => ((left as unknown[] | null)?.length ? `${asking.plan.name} is revoked from tomorrow. Today can’t change any more.` : `${asking.plan.name} is revoked`))}>{busy ? 'Saving…' : 'Revoke it'}</button>
          <button type="button" className="ee-btn ee-btn-secondary" onClick={() => setAsking(null)}>Keep it</button>
        </Box>
      )}
    </>
  );
}

/** One sector, two together ("E9 + H11"), or all. The value is their ids with a + between. */
export function SectorPick({ sectors, value, label, onPick }: { sectors: Sector[]; value: string; label: string; onPick: (value: string) => void }) {
  const pairs = sectors.flatMap((one, i) => sectors.slice(i + 1).map((two) => ({ id: `${one.id}+${two.id}`, name: `${one.name} + ${two.name}` })));
  return (
    <select aria-label={label} value={value} onChange={(event) => onPick(event.target.value)}>
      <option value="">All sectors</option>
      {[...sectors, ...pairs].map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
    </select>
  );
}
/** The universities of a choice above; null for all. */
export const universitiesOf = (sectors: Sector[], value: string) => (value ? sectors.filter((item) => value.split('+').includes(item.id)).flatMap((item) => item.universities) : null);

type Pair = { university: string; time: string };
type Draft = { pairs: Pair[]; closes: string };
const draftOf = (time: RideTime | null, usual: string): Draft => ({
  pairs: time?.gates?.length ? time.gates.map((gate) => ({ ...gate })) : [{ university: '', time: time?.time ?? '' }],
  closes: time ? (time.closes ?? usual) : '',
});

/** Every departure on one line: each university with its own time. */
function Timings({ plan, board, universities, change, supabase }: { plan: Plan | null; board: Board; universities: string[]; change: BoardTools['change']; supabase: SupabaseClient }) {
  const times = board.times.filter((time) => time.kind === 'departure' && time.active && (time.plan ?? null) === (plan?.id ?? null));
  const [adding, setAdding] = useState(false);
  const row = (time: RideTime | null, i: number) => (
    <TimingRow key={time ? `${time.id}${JSON.stringify(draftOf(time, ''))}` : 'new'} n={i + 1} time={time} plan={plan} board={board} universities={universities} change={change} supabase={supabase} onDone={() => setAdding(false)} />
  );
  return (
    <div className="of-timings" id="departure-timings">
      <h3>Departure Timings{plan ? `: ${plan.name}` : ''}</h3>
      <div className="of-lines-head" aria-hidden="true"><span>Departure</span><span>University</span><span>Time</span><span>University</span><span>Time</span></div>
      <ol>{times.map(row)}{adding && row(null, times.length)}</ol>
      {!times.length && !adding && <p className="of-mute">Students can’t choose a time home until you add a departure.</p>}
      <button type="button" className="of-add" disabled={adding} onClick={() => setAdding(true)}><Icon name="plus" size={18} /> Add Departure</button>
    </div>
  );
}

function TimingRow({ n, time, plan, board, universities, change, supabase, onDone }: { n: number; time: RideTime | null; plan: Plan | null; board: Board; universities: string[]; change: BoardTools['change']; supabase: SupabaseClient; onDone: () => void }) {
  const say = useToaster();
  const saved = draftOf(time, board.settings.departure_cutoff);
  const [draft, setDraft] = useState<Draft>(saved);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { pairs, closes } = draft;
  const changed = JSON.stringify(draft) !== JSON.stringify(saved);
  const names = [...new Set([...universities, ...pairs.map((pair) => pair.university)])].filter(Boolean).sort();
  const label = ordinal(n);
  const set = (list: Pair[]) => setDraft({ ...draft, pairs: list });

  const pick = (i: number, value: string) => {
    const rest = pairs.filter((_, at) => at !== i);
    if (value === 'off') return set(rest);
    const sector = board.sectors.find((item) => `sector:${item.id}` === value);
    // A sector puts all its universities in, at this time.
    const chosen = sector ? sector.universities.filter((name) => !rest.some((pair) => pair.university === name)) : [value];
    set(pairs.flatMap((pair, at) => (at === i ? chosen.map((university) => ({ university, time: pair.time })) : [pair])));
  };
  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (pairs.length > 1 && pairs.some((pair) => !pair.university)) return setProblem('Choose a university for each time.');
    const gates = pairs.filter((pair) => pair.university);
    setBusy(true);
    setProblem(null);
    const { problem: failed } = await change(() => supabase.rpc('save_departure', {
      p_id: time?.id ?? null, p_plan: plan?.id ?? null, p_leaves: pairs.map((pair) => pair.time).sort()[0] || null, p_closes: closes || null, p_universities: gates.map((gate) => ({ name: gate.university, at: gate.time || null })),
    }));
    setBusy(false);
    if (failed) return setProblem(failed);
    say('ok', 'Saved. Students see it in the app.');
    if (!time) onDone();
  };

  return (
    <li>
      <form aria-label={`${label} departure`} noValidate onSubmit={(event) => void save(event)}>
        <b>{label}</b>
        <div className="of-pairs">
          {pairs.map((pair, i) => (
            <div key={i}>
              <select aria-label={`${label} departure, university ${i + 1}`} value={pair.university} onChange={(event) => pick(i, event.target.value)}>
                {pairs.length > 1 ? <option value="" disabled>Choose</option> : <option value="">Every university</option>}
                {names.map((name) => <option key={name} value={name} disabled={name !== pair.university && pairs.some((other) => other.university === name)}>{name}</option>)}
                {board.sectors.length > 0 && <optgroup label="A whole sector">{board.sectors.map((sector) => <option key={sector.id} value={`sector:${sector.id}`}>{sector.name}</option>)}</optgroup>}
                {pairs.length > 1 && <option value="off">Take it off</option>}
              </select>
              <input type="time" className="ee-input" aria-label={`${label} departure, time ${i + 1}`} value={pair.time} onChange={(event) => set(pairs.map((other, at) => (at === i ? { ...other, time: event.target.value } : other)))} />
            </div>
          ))}
        </div>
        <div className="of-row-end">
          <button type="button" className="of-btn" disabled={pairs.length >= names.length} onClick={() => set([...pairs, { university: '', time: pairs.at(-1)!.time }])}><Icon name="plus" size={15} /> Create More</button>
          <label>Students can change until<input type="time" className="ee-input" value={closes} onChange={(event) => setDraft({ ...draft, closes: event.target.value })} /></label>
          {(changed || !time) && <button className="of-btn of-blue" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>}
          {(changed || !time) && <button type="button" className="of-btn" onClick={() => { setProblem(null); setDraft(saved); if (!time) onDone(); }}>Cancel</button>}
        </div>
        {problem && <p role="alert" className="of-note" data-tone="bad">{problem}</p>}
      </form>
    </li>
  );
}
