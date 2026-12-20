'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import Icon from '@/components/ui/icons';
import { useToaster } from '@/components/ui/toast';
import { getPakistanWeekStart } from '@/lib/date/pakistan';
import { asRun, copyDraft, draftOf, missingPoints, newName, placesOf, spaceOut, type Campus, type Point, type RunDraft } from '@/lib/runs/draft';
import { runProblems, samePlace, type Run } from '@/lib/runs/plan';
import { fetchRuns, weekdaysLabel } from '@/lib/runs/timetable';
import type { TripLeg } from '@/lib/ops/trip-messages';
import { formatTime12 } from '@/lib/time-options';
import { Empty, missingTable, NeedsUpdate, Panel, Pill, Switch } from './kit';
import { ghostBtn, input, label, panel } from './ui';
import { shownStop } from '@/lib/stops';

const LEGS: { key: TripLeg; title: string; empty: string }[] = [
  { key: 'morning', title: 'Morning runs', empty: 'No morning runs yet.' },
  { key: 'evening', title: 'Return runs', empty: 'No return runs yet.' },
];
const DAYS = [[1, 'Mon'], [2, 'Tue'], [3, 'Wed'], [4, 'Thu'], [5, 'Fri'], [6, 'Sat'], [7, 'Sun']] as const;

/** Setup › Runs: the timetable. Each run has its own stops, times, campuses and days. */
export default function RunsTab({ canEdit }: { canEdit: boolean }) {
  const [supabase] = useState(() => createClient());
  const say = useToaster();
  const [runs, setRuns] = useState<Run[] | null>(null);
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState('');
  const [points, setPoints] = useState<Point[]>([]);
  const [campuses, setCampuses] = useState<Campus[]>([]);
  /** Days booked on each run from this week on. */
  const [picked, setPicked] = useState<Map<string, number>>(new Map());
  const [draft, setDraft] = useState<RunDraft | null>(null);
  const [fromShifts, setFromShifts] = useState(0);

  const load = useCallback(async () => {
    const [timetable, pointRows, routeRows, picks] = await Promise.all([
      fetchRuns(supabase),
      supabase.from('pickup_points').select('*').not('route_id', 'is', null).order('name'),
      supabase.from('routes').select('id, name').order('name'),
      supabase.from('weekly_schedules').select('morning_run_id, evening_run_id').gte('week_start', getPakistanWeekStart()).limit(10000),
    ]);
    setMissing(missingTable(timetable.error ?? ''));
    setError(timetable.error && !missingTable(timetable.error) ? 'Couldn’t load the runs. Check your connection and try again.' : '');
    // Runs made from shifts are changed in Setup › Sectors & shifts.
    setRuns(timetable.runs.filter((run) => !run.fromShift));
    setFromShifts(timetable.runs.filter((run) => run.fromShift && run.active).length);
    setPoints((pointRows.data ?? []) as Point[]);
    setCampuses((routeRows.data ?? []) as Campus[]);
    const counts = new Map<string, number>();
    for (const row of picks.error ? [] : ((picks.data ?? []) as { morning_run_id?: string | null; evening_run_id?: string | null }[])) {
      for (const id of [row.morning_run_id, row.evening_run_id]) if (id) counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    setPicked(counts);
  }, [supabase]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  if (!runs) return <div className="h-64 animate-pulse rounded-2xl bg-zinc-900/80" aria-label="Loading runs" />;
  if (missing) return <NeedsUpdate what="The run timetable" />;

  const open = (next: RunDraft) => setDraft(next);
  const blank = (leg: TripLeg): RunDraft => ({ id: null, name: newName(leg, runs), leg, weekdays: [1, 2, 3, 4, 5], active: true, stops: [], campuses: campuses.length === 1 ? [{ ...campuses[0], time: '' }] : [] });

  const toggle = async (run: Run) => {
    const { error: failed } = await supabase.from('runs').update({ active: !run.active }).eq('id', run.id);
    if (failed) return say('error', 'Couldn’t change that run. Try again.');
    setRuns((list) => (list ?? []).map((item) => (item.id === run.id ? { ...item, active: !run.active } : item)));
    const days = picked.get(run.id) ?? 0;
    say(run.active && days ? 'warn' : 'ok', run.active ? `${run.name} is off.${days ? ' Riders who already picked it show in Setup › Older tools › Plan.' : ''}` : `${run.name} is on. Students can pick it.`);
  };

  return (
    <div className="space-y-6">
      <Panel
        id="runs-title"
        title="Runs"
        hint="A run is one trip a van makes: its stops, the time at each, and the campuses it serves. Students pick the run that suits their class and see only the time for their own stop."
        action={
          canEdit && (
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => open(blank('morning'))} className="ee-btn ee-btn-primary">
                <Icon name="plus" size={16} /> Morning run
              </button>
              <button type="button" onClick={() => open(blank('evening'))} className="ee-btn ee-btn-secondary">
                <Icon name="plus" size={16} /> Return run
              </button>
            </div>
          )
        }
      >
        {error && <p role="alert" className="mb-4 text-sm text-red-300">{error}</p>}
        {fromShifts > 0 && <p className="mb-4 rounded-xl border border-sky-400/20 bg-sky-400/[0.05] px-4 py-3 text-sm text-sky-100">{fromShifts} more {fromShifts === 1 ? 'run is' : 'runs are'} made by the app from your shifts and home routes. Change those in Setup › Routes &amp; shifts.</p>}
        {runs.length === 0 && !draft ? (
          <Empty>{fromShifts ? 'No runs made by hand. You only need one for a trip that doesn’t follow a shift.' : 'No runs yet. Until you add one, students keep choosing from the times in Setup › Older tools › Time slots.'}</Empty>
        ) : (
          <div className="grid items-start gap-5 xl:grid-cols-2">
            {LEGS.map((leg) => {
              const list = runs.filter((run) => run.leg === leg.key);
              return (
                <section key={leg.key} aria-label={leg.title}>
                  <h3 className="mb-2.5 text-sm font-semibold text-zinc-200">{leg.title}</h3>
                  {list.length === 0 ? (
                    <Empty>{leg.empty}</Empty>
                  ) : (
                    <ul className="grid gap-2.5">
                      {list.map((run) => (
                        <RunCard key={run.id} run={run} picked={picked.get(run.id) ?? 0} canEdit={canEdit} editing={draft?.id === run.id} onToggle={() => void toggle(run)} onEdit={() => open(draftOf(run))} onCopy={(to) => open(copyDraft(draftOf(run), to, runs))} />
                      ))}
                    </ul>
                  )}
                </section>
              );
            })}
          </div>
        )}
      </Panel>

      {draft && (
        <RunEditor
          key={`${draft.id ?? 'new'}-${draft.leg}-${draft.name}`}
          initial={draft}
          points={points}
          campuses={campuses}
          picked={draft.id ? (picked.get(draft.id) ?? 0) : 0}
          onClose={() => setDraft(null)}
          onSave={async (next) => {
            // Stops a campus doesn't have yet go on its list first.
            const missingOnes = missingPoints(next, points);
            let all = points;
            if (missingOnes.length) {
              const { data, error: failed } = await supabase.from('pickup_points').insert(missingOnes).select('id, name, route_id');
              if (failed) return 'Couldn’t add the new stops. Try again.';
              all = [...points, ...((data ?? []) as Point[])];
              setPoints(all);
            }
            const { error: failed } = await supabase.rpc('save_run', { p_id: next.id, p_name: next.name.trim(), p_leg: next.leg, p_weekdays: next.weekdays, p_active: next.active, p_stops: placesOf(next, all) });
            if (failed) return /fetch|network/i.test(failed.message) ? 'No connection. Try again.' : failed.message;
            await load();
            setDraft(null);
            say('ok', `${next.name.trim()} saved`);
            return null;
          }}
          onDelete={async (id, name) => {
            const { error: failed } = await supabase.from('runs').delete().eq('id', id);
            // Past trips point at the run, so it can only be switched off.
            if (failed) return 'This run has trips on record, so it can’t be deleted. Switch it off instead.';
            await load();
            setDraft(null);
            say('ok', `${name} deleted`);
            return null;
          }}
        />
      )}
    </div>
  );
}

function RunCard({ run, picked, canEdit, editing, onToggle, onEdit, onCopy }: { run: Run; picked: number; canEdit: boolean; editing: boolean; onToggle: () => void; onEdit: () => void; onCopy: (leg: TripLeg) => void }) {
  const draft = draftOf(run);
  const problems = runProblems(run);
  const timed = run.leg === 'morning' ? draft.stops : draft.campuses;
  const first = timed[0]?.time;
  const last = timed[timed.length - 1]?.time;
  return (
    <li className={`rounded-2xl border bg-zinc-950/60 p-4 ${editing ? 'border-yellow-400/60' : 'border-zinc-800'} ${run.active ? '' : 'opacity-70'}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h4 className="flex flex-wrap items-center gap-2 text-[15px] font-semibold text-white">
            {run.name}
            {!run.active && <Pill tone="muted">Off</Pill>}
            {problems.length > 0 && <Pill tone="bad">Not ready</Pill>}
          </h4>
          <p className="mt-0.5 text-xs text-zinc-400">
            {weekdaysLabel(run.weekdays)} · {draft.campuses.map((campus) => campus.name).join(', ') || 'No campus'}
          </p>
        </div>
        {first && (
          <p className="ee-mono shrink-0 text-right text-sm font-semibold text-yellow-200">
            {formatTime12(first)}
            {last && last !== first && <span className="block text-xs font-normal text-zinc-400">to {formatTime12(last)}</span>}
          </p>
        )}
      </div>
      <p className="mt-2.5 text-[13px] leading-6 text-zinc-300">
        {draft.stops.map((stop, index) => (
          <span key={stop.name}>
            {index > 0 && <span className="text-zinc-600"> → </span>}
            {stop.name}
            {stop.time && <span className="ee-mono text-xs text-zinc-500"> {formatTime12(stop.time)}</span>}
          </span>
        ))}
      </p>
      {problems.map((problem) => (
        <p key={problem} className="mt-1.5 text-xs text-red-200">{problem}</p>
      ))}
      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-zinc-800 pt-3">
        <span className="mr-auto text-xs text-zinc-400">{picked ? `Picked for ${picked} ride${picked === 1 ? '' : 's'} from this week on` : 'Nobody has picked it yet'}</span>
        {canEdit && (
          <>
            <button type="button" onClick={() => onCopy(run.leg)} aria-label={`Copy ${run.name}`} className={ghostBtn}>Copy</button>
            <button type="button" onClick={() => onCopy(run.leg === 'morning' ? 'evening' : 'morning')} aria-label={`Make a ${run.leg === 'morning' ? 'return' : 'morning'} run from ${run.name}`} className={ghostBtn}>
              {run.leg === 'morning' ? 'Make return' : 'Make morning'}
            </button>
            <button type="button" onClick={onEdit} aria-label={`Edit ${run.name}`} className={ghostBtn}>Edit</button>
            <Switch on={run.active} label={`${run.name} on`} onChange={onToggle} />
          </>
        )}
      </div>
    </li>
  );
}

const iconBtn = 'grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-zinc-700 bg-zinc-800 text-zinc-300 hover:bg-zinc-700 hover:text-white disabled:opacity-35';

/** One list of places with times that can be moved up and down. */
function PlaceList<T extends { name: string; time: string }>({ list, what, timed, optional, onChange, note }: { list: T[]; what: string; timed: boolean; optional?: boolean; onChange: (list: T[]) => void; note?: (item: T) => string | null }) {
  const move = (index: number, by: -1 | 1) => {
    const next = [...list];
    [next[index], next[index + by]] = [next[index + by], next[index]];
    onChange(next);
  };
  return (
    <ol className="grid gap-2">
      {list.map((item, index) => (
        <li key={item.name} className="flex flex-wrap items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-950/60 px-3 py-2">
          <span className="ee-mono w-5 text-xs text-zinc-500">{index + 1}</span>
          <span className="min-w-0 flex-1 basis-32 text-sm font-medium text-white">
            {item.name}
            {note?.(item) && <span className="block text-xs font-normal text-zinc-400">{note(item)}</span>}
          </span>
          {timed && (
            <input
              type="time"
              value={item.time}
              aria-label={`Time at ${item.name}${optional ? ' (optional)' : ''}`}
              onChange={(event) => onChange(list.map((other, at) => (at === index ? { ...other, time: event.target.value } : other)))}
              className={`${input} !w-32`}
            />
          )}
          <span className="flex gap-1.5">
            <button type="button" aria-label={`Move ${item.name} up`} disabled={index === 0} onClick={() => move(index, -1)} className={iconBtn}>↑</button>
            <button type="button" aria-label={`Move ${item.name} down`} disabled={index === list.length - 1} onClick={() => move(index, 1)} className={iconBtn}>↓</button>
            <button type="button" aria-label={`Remove ${what} ${item.name}`} onClick={() => onChange(list.filter((_, at) => at !== index))} className={`${iconBtn} hover:border-red-500/50 hover:text-red-300`}>
              <Icon name="close" size={15} />
            </button>
          </span>
        </li>
      ))}
    </ol>
  );
}

function RunEditor({
  initial,
  points,
  campuses,
  picked,
  onSave,
  onDelete,
  onClose,
}: {
  initial: RunDraft;
  points: Point[];
  campuses: Campus[];
  picked: number;
  onSave: (draft: RunDraft) => Promise<string | null>;
  onDelete: (id: string, name: string) => Promise<string | null>;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(initial);
  const [newStop, setNewStop] = useState('');
  const [gap, setGap] = useState('8');
  const [busy, setBusy] = useState(false);
  const [tried, setTried] = useState(false);
  const [error, setError] = useState('');
  const box = useRef<HTMLElement>(null);
  const set = (patch: Partial<RunDraft>) => setDraft((current) => ({ ...current, ...patch }));
  const morning = draft.leg === 'morning';

  useEffect(() => {
    box.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, []);

  const problems = [...(draft.name.trim() ? [] : ['Give the run a name.']), ...runProblems(asRun(draft))];
  const onRun = (name: string) => draft.stops.some((stop) => samePlace(stop.name, name));
  // Stops the chosen campuses already use come first.
  const chosen = new Set(draft.campuses.map((campus) => campus.id));
  const names = (list: Point[]) => [...new Map(list.map((point) => [point.name.trim().toLowerCase(), point.name.trim()])).values()].filter((name) => !onRun(name)).sort((a, b) => a.localeCompare(b));
  const offered = points.filter(shownStop);
  const own = names(offered.filter((point) => point.route_id && chosen.has(point.route_id)));
  const others = names(offered).filter((name) => !own.some((item) => samePlace(item, name)));
  const added = missingPoints(draft, points);
  const addStop = (name: string) => {
    if (!name.trim() || onRun(name)) return;
    set({ stops: [...draft.stops, { name: name.trim(), time: '' }] });
  };
  const serves = (name: string) => {
    const without = added.filter((item) => samePlace(item.name, name)).map((item) => campuses.find((campus) => campus.id === item.route_id)?.name ?? '');
    return without.length ? `New stop for ${without.join(', ')}` : null;
  };

  const save = async () => {
    setTried(true);
    if (problems.length) return;
    setBusy(true);
    setError('');
    const problem = await onSave(draft);
    setBusy(false);
    if (problem) setError(problem);
  };

  const day = (value: number) => {
    const current = draft.weekdays?.length ? draft.weekdays : [1, 2, 3, 4, 5, 6, 7];
    const next = current.includes(value) ? current.filter((item) => item !== value) : [...current, value].sort((a, b) => a - b);
    if (next.length) set({ weekdays: next.length === 7 ? null : next });
  };

  return (
    <section ref={box} aria-labelledby="run-editor-title" className={`${panel} scroll-mt-24 border-yellow-400/40 p-4 sm:p-5`}>
      <div className="flex items-center justify-between gap-3">
        <h2 id="run-editor-title" className="text-lg font-semibold text-white">
          {initial.id ? `Edit ${initial.name}` : morning ? 'New morning run' : 'New return run'}
        </h2>
        <button type="button" onClick={onClose} aria-label="Close without saving" className={iconBtn}>
          <Icon name="close" size={17} />
        </button>
      </div>

      <div className="mt-4 grid gap-4 md:grid-cols-[minmax(0,16rem)_minmax(0,1fr)]">
        <label>
          <span className={label}>Name students see</span>
          <input value={draft.name} maxLength={60} onChange={(event) => set({ name: event.target.value })} className={input} />
        </label>
        <div role="group" aria-label="Days it runs">
          <span className={label}>Days · {weekdaysLabel(draft.weekdays)}</span>
          <div className="flex flex-wrap gap-1.5">
            {DAYS.map(([value, name]) => {
              const on = !draft.weekdays?.length || draft.weekdays.includes(value);
              return (
                <button key={value} type="button" aria-pressed={on} onClick={() => day(value)} className={`min-h-11 min-w-12 rounded-lg px-2 text-xs font-semibold ${on ? 'bg-yellow-400/15 text-yellow-200' : 'border border-zinc-800 text-zinc-500'}`}>
                  {name}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="mt-6 grid items-start gap-6 lg:grid-cols-2">
        <div className={morning ? 'lg:order-2' : ''}>
          <h3 className="text-sm font-semibold text-white">{morning ? 'Campuses, in the order the van reaches them' : 'Campus gates, in pickup order'}</h3>
          <p className="mb-3 mt-0.5 text-xs text-zinc-400">{morning ? 'Arrival time is optional. It helps plan the van’s next run.' : 'Riders must be at the gate by this time.'}</p>
          <PlaceList list={draft.campuses} what="campus" timed optional={morning} onChange={(list) => set({ campuses: list })} />
          <select
            value=""
            aria-label="Add a campus"
            onChange={(event) => {
              const campus = campuses.find((item) => item.id === event.target.value);
              if (campus) set({ campuses: [...draft.campuses, { ...campus, time: '' }] });
            }}
            className={`${input} mt-2`}
          >
            <option value="">+ Add a campus…</option>
            {campuses.filter((campus) => !chosen.has(campus.id)).map((campus) => (
              <option key={campus.id} value={campus.id}>{campus.name}</option>
            ))}
          </select>
        </div>

        <div>
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-white">{morning ? 'Stops, in pickup order' : 'Stops, in drop-off order'}</h3>
              <p className="mb-3 mt-0.5 text-xs text-zinc-400">{morning ? 'Riders must be at their stop by this time.' : 'No times: nobody is promised a drop-off time.'}</p>
            </div>
            {morning && draft.stops.length > 1 && draft.stops[0].time && (
              <div className="mb-3 flex items-center gap-1.5 text-xs text-zinc-400">
                Every
                <input type="number" min={1} max={60} value={gap} aria-label="Minutes between stops" onChange={(event) => setGap(event.target.value)} className={`${input} !min-h-9 !w-16 !py-1`} />
                min
                <button type="button" disabled={!(Number(gap) >= 1 && Number(gap) <= 60)} onClick={() => set({ stops: spaceOut(draft.stops, Math.round(Number(gap))) })} className={ghostBtn}>Fill times</button>
              </div>
            )}
          </div>
          <PlaceList list={draft.stops} what="stop" timed={morning} onChange={(list) => set({ stops: list })} note={(stop) => serves(stop.name)} />
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            <select value="" aria-label="Add a stop" disabled={!draft.campuses.length} onChange={(event) => addStop(event.target.value)} className={`${input} disabled:opacity-50`}>
              <option value="">{draft.campuses.length ? '+ Add a stop…' : 'Choose a campus first'}</option>
              {own.length > 0 && <optgroup label="Stops of these campuses">{own.map((name) => <option key={name} value={name}>{name}</option>)}</optgroup>}
              {others.length > 0 && <optgroup label="Other campuses’ stops">{others.map((name) => <option key={name} value={name}>{name}</option>)}</optgroup>}
            </select>
            <form
              className="flex gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                addStop(newStop);
                setNewStop('');
              }}
            >
              <input value={newStop} maxLength={80} aria-label="New stop name" placeholder="or type a new stop" disabled={!draft.campuses.length} onChange={(event) => setNewStop(event.target.value)} className={`${input} disabled:opacity-50`} />
              <button type="submit" disabled={!newStop.trim() || onRun(newStop)} className={ghostBtn}>Add</button>
            </form>
          </div>
        </div>
      </div>

      {tried && problems.length > 0 && (
        <ul role="alert" className="mt-5 grid gap-1 rounded-xl border border-red-500/20 bg-red-500/[0.05] px-4 py-3 text-sm text-red-200">
          {problems.map((problem) => <li key={problem}>{problem}</li>)}
        </ul>
      )}
      {error && <p role="alert" className="mt-5 rounded-xl border border-red-500/20 bg-red-500/[0.05] px-4 py-3 text-sm text-red-200">{error}</p>}
      {picked > 0 && (
        <p className="mt-5 text-xs leading-5 text-zinc-400">
          Picked for {picked} ride{picked === 1 ? '' : 's'} from this week on. New times reach those riders’ coming days at once. If you remove a stop or campus, its riders show in Setup › Older tools › Plan so you can move them.
        </p>
      )}
      <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-zinc-800 pt-4">
        <button type="button" onClick={() => void save()} disabled={busy} aria-busy={busy} data-loading={busy ? 'true' : undefined} className="ee-btn ee-btn-primary">Save run</button>
        <button type="button" onClick={onClose} className="ee-btn ee-btn-secondary">Cancel</button>
        {initial.id && (
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              if (!window.confirm(`Delete ${initial.name}?${picked ? ` ${picked} booked ride${picked === 1 ? '' : 's'} will lose ${picked === 1 ? 'its' : 'their'} run.` : ''}`)) return;
              setBusy(true);
              const problem = await onDelete(initial.id!, initial.name);
              setBusy(false);
              if (problem) setError(problem);
            }}
            className="ml-auto min-h-11 rounded-lg px-3 text-sm font-medium text-red-300 hover:bg-red-500/10"
          >
            Delete run
          </button>
        )}
      </div>
    </section>
  );
}
