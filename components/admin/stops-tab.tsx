'use client';

import { useCallback, useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { getPakistanWeekStart } from '@/lib/date/pakistan';
import { googleLink, parseCoordinates } from '@/lib/live-van';
import { areaProblem, byOrder, deleteStopError, moveArea, NAME_MAX, stopProblem, stopUsage, usageLabel, type AreaRow, type StopRow, type StopUse } from '@/lib/admin/stops';
import { Empty, missingTable, Panel, Pill, Segmented } from './kit';
import { ghostBtn, input, label, primaryBtn } from './ui';
import { useToaster } from '@/components/ui/toast';

type Campus = { id: string; name: string };
type StopDraft = { id: string | null; name: string; routeId: string; place: string; homeRouteId?: string | null };
type StopFilter = 'all' | 'no-place' | 'hidden';

const placeText = (stop: Pick<StopRow, 'latitude' | 'longitude'>) =>
  stop.latitude != null && stop.longitude != null ? `${Number(stop.latitude).toFixed(6)}, ${Number(stop.longitude).toFixed(6)}` : '';
const shown = (stop: StopRow) => stop.active !== false;
const linkBtn = 'min-h-9 rounded-lg px-2 text-sm text-sky-300 hover:text-sky-200 disabled:opacity-50';

/**
 * Every pickup stop and sign-up area, which the office adds, changes, hides
 * and removes. Inside Routes & shifts the view is chosen there, with no toggle here.
 */
export function StopsTab({ canEdit, view: chosen }: { canEdit: boolean; view?: 'stops' | 'areas' }) {
  const [own, setView] = useState<'stops' | 'areas'>('stops');
  const view = chosen ?? own;
  const toggle = (
    <Segmented
      label="Show"
      value={view}
      onChange={setView}
      options={[
        { key: 'stops', label: 'Stops' },
        { key: 'areas', label: 'Sign-up areas' },
      ]}
    />
  );
  const shown = chosen ? null : toggle;
  return view === 'stops' ? <StopList canEdit={canEdit} toggle={shown} /> : <AreaList canEdit={canEdit} toggle={shown} />;
}

/* ------------------------------------------------------------------ */
/* Stops                                                               */
/* ------------------------------------------------------------------ */

function StopList({ canEdit, toggle }: { canEdit: boolean; toggle: React.ReactNode }) {
  const [supabase] = useState(() => createClient());
  const say = useToaster();
  const [stops, setStops] = useState<StopRow[] | null>(null);
  const [campuses, setCampuses] = useState<Campus[]>([]);
  const [homeRoutes, setHomeRoutes] = useState<Campus[]>([]);
  const [usage, setUsage] = useState<Map<string, StopUse>>(new Map());
  const [loadError, setLoadError] = useState('');
  const [filter, setFilter] = useState<StopFilter>('all');
  const [draft, setDraft] = useState<StopDraft | null>(null);

  const load = useCallback(async () => {
    const [points, routeRows, profiles, weeks, runStops, homeRows] = await Promise.all([
      supabase.from('pickup_points').select('*').order('name'),
      supabase.from('routes').select('id, name').order('name'),
      supabase.from('profiles').select('id, pickup_point_id').not('pickup_point_id', 'is', null).limit(10000),
      supabase.from('weekly_schedules').select('student_id, pickup_point_id').gte('week_start', getPakistanWeekStart()).not('pickup_point_id', 'is', null).limit(20000),
      supabase.from('run_stops').select('run_id, pickup_point_id').not('pickup_point_id', 'is', null).limit(10000),
      supabase.from('home_routes').select('id, name'),
    ]);
    if (points.error) {
      setLoadError('Couldn’t load the stops. Check your connection and try again.');
      setStops([]);
      return;
    }
    setLoadError('');
    setStops((points.data ?? []) as StopRow[]);
    setCampuses((routeRows.data ?? []) as Campus[]);
    setHomeRoutes((homeRows.data ?? []) as Campus[]);
    setUsage(stopUsage((profiles.data ?? []) as never[], (weeks.data ?? []) as never[], runStops.error ? [] : ((runStops.data ?? []) as never[])));
  }, [supabase]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const list = stops ?? [];
  const canHide = list.length === 0 || 'active' in list[0];
  const counts = { all: list.length, 'no-place': list.filter((stop) => stop.latitude == null).length, hidden: list.filter((stop) => !shown(stop)).length };
  const picked = list.filter((stop) => (filter === 'all' ? true : filter === 'hidden' ? !shown(stop) : stop.latitude == null));
  // A home route's stops are grouped under it, the rest under their campus.
  const groupOf = (stop: StopRow) => stop.home_route_id ?? stop.route_id ?? '';
  const groups = [...new Set(picked.map(groupOf))]
    .map((id) => ({ id, name: [...homeRoutes, ...campuses].find((item) => item.id === id)?.name ?? 'No campus', stops: picked.filter((stop) => groupOf(stop) === id) }))
    .sort((a, b) => a.name.localeCompare(b.name));

  const save = async (next: StopDraft): Promise<string> => {
    const problem = stopProblem(next, list);
    if (problem) return problem;
    const point = next.place.trim() ? parseCoordinates(next.place) : null;
    if (next.place.trim() && !point) return 'For the location, paste a map link or type “33.6844, 73.0479”.';
    const fields = {
      name: next.name.trim(),
      route_id: next.homeRouteId ? null : next.routeId,
      latitude: point ? Number(point.lat.toFixed(6)) : null,
      longitude: point ? Number(point.lng.toFixed(6)) : null,
    };
    const { data, error } = next.id
      ? await supabase.from('pickup_points').update(fields).eq('id', next.id).select('*').maybeSingle()
      : await supabase.from('pickup_points').insert(fields).select('*').single();
    if (error) return /fetch|network/i.test(error.message) ? 'No connection. Try again.' : missingTable(error.message) || /policy|permission/i.test(error.message) ? 'Saving stops needs the latest database update.' : 'Couldn’t save the stop. Try again.';
    if (!data) return 'Saving stops needs the latest database update.';
    setStops((current) => {
      const rest = (current ?? []).filter((stop) => stop.id !== (data as StopRow).id);
      return [...rest, data as StopRow].sort((a, b) => a.name.localeCompare(b.name));
    });
    setDraft(null);
    say('ok', `${fields.name} ${next.id ? 'saved' : 'added'}`);
    return '';
  };

  const setShown = async (stop: StopRow, on: boolean): Promise<string> => {
    const { data, error } = await supabase.from('pickup_points').update({ active: on }).eq('id', stop.id).select('*').maybeSingle();
    if (error || !data) return error && /fetch|network/i.test(error.message) ? 'No connection. Try again.' : 'Hiding stops needs the latest database update.';
    setStops((current) => (current ?? []).map((item) => (item.id === stop.id ? (data as StopRow) : item)));
    say('ok', on ? `${stop.name} is offered again` : `${stop.name} is hidden from new riders`);
    return '';
  };

  const remove = async (stop: StopRow): Promise<string> => {
    const { data, error } = await supabase.from('pickup_points').delete().eq('id', stop.id).select('id');
    if (error) return deleteStopError(error.message);
    if (!data?.length) return 'Deleting stops needs the latest database update.';
    setStops((current) => (current ?? []).filter((item) => item.id !== stop.id));
    setDraft(null);
    say('ok', `${stop.name} deleted`);
    return '';
  };

  const options: { key: StopFilter; label: string; count?: number }[] = [
    { key: 'all', label: 'All', count: counts.all },
    { key: 'no-place', label: 'No location', count: counts['no-place'] },
    ...(canHide ? [{ key: 'hidden' as const, label: 'Hidden', count: counts.hidden }] : []),
  ];

  return (
    <Panel
      id="stops-title"
      eyebrow="Routes"
      title="Stops"
      hint="Every pickup stop, by campus. Students pick from these, runs use them, and a stop with a location shows riders how far the van is. For a location, press and hold the spot in Google Maps, then copy the numbers or the link."
      action={toggle}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented label="Which stops" value={filter} onChange={setFilter} options={options} />
        {canEdit && !draft?.id && (
          <button type="button" disabled={draft !== null || campuses.length === 0} onClick={() => setDraft({ id: null, name: '', routeId: campuses.length === 1 ? campuses[0].id : '', place: '' })} className={primaryBtn}>
            Add stop
          </button>
        )}
      </div>
      {!canHide && <p className="mt-3 text-xs text-zinc-500">Hiding stops appears once the latest database update is applied.</p>}

      {draft && draft.id === null && (
        <div className="mt-4">
          <StopEditor draft={draft} campuses={campuses} onCancel={() => setDraft(null)} onSave={save} />
        </div>
      )}

      <div className="mt-4">
        {stops === null ? (
          <p className="text-sm text-zinc-500">Loading…</p>
        ) : loadError ? (
          <p className="text-sm text-red-300">{loadError}</p>
        ) : picked.length === 0 ? (
          <Empty>{filter === 'hidden' ? 'No hidden stops.' : filter === 'no-place' ? 'Every stop has a location.' : 'No stops yet. Add the first one.'}</Empty>
        ) : (
          <div className="grid gap-5">
            {groups.map((group) => (
              <section key={group.id || 'none'} aria-label={group.name}>
                <h3 className="mb-1 text-sm font-semibold text-zinc-200">
                  {group.name} <span className="font-normal text-zinc-500">· {group.stops.length}</span>
                </h3>
                <ul className="divide-y divide-zinc-800">
                  {group.stops.map((stop) =>
                    draft?.id === stop.id ? (
                      <li key={stop.id} className="py-3">
                        <StopEditor
                          draft={draft}
                          campuses={campuses}
                          use={usage.get(stop.id)}
                          stop={stop}
                          canHide={canHide}
                          onCancel={() => setDraft(null)}
                          onSave={save}
                          onShown={(on) => setShown(stop, on)}
                          onDelete={() => remove(stop)}
                        />
                      </li>
                    ) : (
                      <li key={stop.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3">
                        <div className="min-w-0 flex-1">
                          <p className={`truncate text-sm font-medium ${shown(stop) ? 'text-white' : 'text-zinc-400'}`}>{stop.name}</p>
                          <p className="text-xs text-zinc-500">{usageLabel(usage.get(stop.id))}</p>
                        </div>
                        {!shown(stop) && <Pill tone="muted">Hidden</Pill>}
                        {stop.latitude != null && stop.longitude != null ? (
                          <a href={googleLink({ lat: Number(stop.latitude), lng: Number(stop.longitude) })} target="_blank" rel="noopener noreferrer" className="ee-mono text-xs text-sky-300 underline underline-offset-2">
                            {Number(stop.latitude).toFixed(4)}, {Number(stop.longitude).toFixed(4)}
                          </a>
                        ) : (
                          <Pill tone="warn">No location</Pill>
                        )}
                        {canEdit && (
                          <button type="button" disabled={draft !== null} onClick={() => setDraft({ id: stop.id, name: stop.name, routeId: stop.route_id ?? '', place: placeText(stop), homeRouteId: stop.home_route_id })} className={linkBtn}>
                            Edit <span className="sr-only">{stop.name}</span>
                          </button>
                        )}
                      </li>
                    ),
                  )}
                </ul>
              </section>
            ))}
          </div>
        )}
      </div>
    </Panel>
  );
}

function StopEditor({
  draft: initial,
  campuses,
  use,
  stop,
  canHide = false,
  onCancel,
  onSave,
  onShown,
  onDelete,
}: {
  draft: StopDraft;
  campuses: Campus[];
  use?: StopUse;
  stop?: StopRow;
  canHide?: boolean;
  onCancel: () => void;
  onSave: (draft: StopDraft) => Promise<string>;
  onShown?: (on: boolean) => Promise<string>;
  onDelete?: () => Promise<string>;
}) {
  const [draft, setDraftState] = useState(initial);
  const [error, setError] = useState('');
  const setDraft = (next: StopDraft) => {
    setDraftState(next);
    setError('');
  };
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const key = initial.id ?? 'new';
  const used = Boolean(use && (use.riders || use.runs));
  const run = async (action: () => Promise<string>) => {
    setBusy(true);
    setError('');
    const problem = await action();
    setBusy(false);
    setError(problem);
  };
  const moved = Boolean(stop && stop.route_id && draft.routeId !== stop.route_id && use?.runs);

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void run(() => onSave(draft));
      }}
      className="grid gap-3 rounded-xl border border-zinc-700 bg-zinc-950/60 p-3 sm:grid-cols-2"
      aria-label={initial.id ? `Change ${initial.name}` : 'New stop'}
    >
      <div>
        <label className={label} htmlFor={`stop-name-${key}`}>
          Stop name
        </label>
        <input id={`stop-name-${key}`} value={draft.name} maxLength={NAME_MAX} autoFocus={!initial.id} onChange={(event) => setDraft({ ...draft, name: event.target.value })} placeholder="G-11 Markaz, metro stop" className={input} />
      </div>
      {draft.homeRouteId ? (
        <p className="self-center text-xs text-zinc-400">Its place and minutes on the home route are under Home routes.</p>
      ) : (<div>
        <label className={label} htmlFor={`stop-campus-${key}`}>
          Campus it serves
        </label>
        <select id={`stop-campus-${key}`} value={draft.routeId} onChange={(event) => setDraft({ ...draft, routeId: event.target.value })} className={input}>
          <option value="">Choose…</option>
          {campuses.map((campus) => (
            <option key={campus.id} value={campus.id}>
              {campus.name}
            </option>
          ))}
        </select>
      </div>)}
      <div className="sm:col-span-2">
        <label className={label} htmlFor={`stop-place-${key}`}>
          Location <span className="text-zinc-500">(optional)</span>
        </label>
        <input id={`stop-place-${key}`} value={draft.place} onChange={(event) => setDraft({ ...draft, place: event.target.value })} placeholder="Paste a map link or 33.6844, 73.0479" className={input} />
      </div>
      {stop && <p className="text-xs text-zinc-500 sm:col-span-2">{usageLabel(use)}. Riders and runs that use it keep it when you rename or move it.</p>}
      {moved && <p className="text-xs text-amber-200 sm:col-span-2">Runs that use this stop still list it under their own campuses. Check them in Setup › Older tools › Runs.</p>}
      {error && (
        <p role="alert" className="text-sm text-red-300 sm:col-span-2">
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
        <button type="submit" disabled={busy} className={primaryBtn}>
          {busy ? 'Saving…' : initial.id ? 'Save' : 'Add stop'}
        </button>
        <button type="button" onClick={onCancel} className={ghostBtn}>
          Cancel
        </button>
        <span className="flex-1" />
        {stop && canHide && onShown && !draft.homeRouteId && (
          <button type="button" disabled={busy} onClick={() => void run(() => onShown(!shown(stop)))} className={ghostBtn}>
            {shown(stop) ? 'Hide from new riders' : 'Offer it again'}
          </button>
        )}
        {stop && onDelete && !used && !draft.homeRouteId && (
          <button
            type="button"
            disabled={busy}
            onClick={() => (confirming ? void run(onDelete) : setConfirming(true))}
            className={`${ghostBtn} ${confirming ? 'border-red-500/50 text-red-200' : ''}`}
          >
            {confirming ? 'Delete for good' : 'Delete'}
          </button>
        )}
      </div>
      {stop && used && canHide && !draft.homeRouteId && <p className="text-xs text-zinc-500 sm:col-span-2">A stop in use can’t be deleted. Hiding it stops new riders and new runs picking it.</p>}
    </form>
  );
}

/* ------------------------------------------------------------------ */
/* Sign-up areas                                                       */
/* ------------------------------------------------------------------ */

function AreaList({ canEdit, toggle }: { canEdit: boolean; toggle: React.ReactNode }) {
  const [supabase] = useState(() => createClient());
  const say = useToaster();
  const [areas, setAreas] = useState<AreaRow[] | null>(null);
  const [ready, setReady] = useState(true);
  const [draft, setDraft] = useState<{ id: string | null; name: string } | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void supabase
      .from('pickup_zones')
      .select('id, name, sort_order, active')
      .then(({ data, error: failed }) => {
        if (failed) setReady(!missingTable(failed.message));
        setAreas(byOrder((data ?? []) as AreaRow[]));
      });
  }, [supabase]);

  const list = areas ?? [];
  const failed = (message: string) => (/fetch|network/i.test(message) ? 'No connection. Try again.' : /duplicate|unique/i.test(message) ? 'That area is already on the list.' : 'Couldn’t save. Try again.');

  const save = async () => {
    if (!draft) return;
    const problem = areaProblem(draft, list);
    if (problem) return setError(problem);
    setBusy(true);
    const name = draft.name.trim();
    const { data, error: saveError } = draft.id
      ? await supabase.from('pickup_zones').update({ name }).eq('id', draft.id).select('id, name, sort_order, active').maybeSingle()
      : await supabase.from('pickup_zones').insert({ name, sort_order: Math.max(0, ...list.map((area) => area.sort_order)) + 10 }).select('id, name, sort_order, active').single();
    setBusy(false);
    if (saveError || !data) return setError(saveError ? failed(saveError.message) : 'Couldn’t save. Try again.');
    setAreas(byOrder([...list.filter((area) => area.id !== (data as AreaRow).id), data as AreaRow]));
    setDraft(null);
    setError('');
    say('ok', `${name} ${draft.id ? 'saved' : 'added'}`);
  };

  const patch = async (changes: { id: string; fields: Partial<AreaRow> }[], done: string) => {
    if (!changes.length) return;
    setBusy(true);
    const results = await Promise.all(changes.map(({ id, fields }) => supabase.from('pickup_zones').update(fields).eq('id', id)));
    setBusy(false);
    const problem = results.find((result) => result.error)?.error;
    if (problem) return setError(failed(problem.message));
    setError('');
    setAreas(byOrder(list.map((area) => ({ ...area, ...(changes.find((change) => change.id === area.id)?.fields ?? {}) }))));
    if (done) say('ok', done);
  };

  const remove = async (area: AreaRow) => {
    setBusy(true);
    const { error: removeError } = await supabase.from('pickup_zones').delete().eq('id', area.id);
    setBusy(false);
    if (removeError) return setError(failed(removeError.message));
    setAreas(list.filter((item) => item.id !== area.id));
    setDraft(null);
    say('ok', `${area.name} deleted`);
  };

  return (
    <Panel
      id="stops-title"
      eyebrow="Routes"
      title="Sign-up areas"
      hint="The areas new students choose from when they sign up, in this order. A hidden area isn’t offered; students who already chose it keep it. Deleting one only takes it off the list."
      action={toggle}
    >
      {!ready ? (
        <Empty>Sign-up areas need the latest database update.</Empty>
      ) : areas === null ? (
        <p className="text-sm text-zinc-500">Loading…</p>
      ) : (
        <>
          {canEdit && (
            <div className="mb-4 flex justify-end">
              <button type="button" disabled={draft !== null} onClick={() => setDraft({ id: null, name: '' })} className={primaryBtn}>
                Add area
              </button>
            </div>
          )}
          {error && (
            <p role="alert" className="mb-3 text-sm text-red-300">
              {error}
            </p>
          )}
          {draft?.id === null && <AreaForm draft={draft} busy={busy} onChange={setDraft} onSave={save} onCancel={() => (setDraft(null), setError(''))} />}
          {list.length === 0 ? (
            <Empty>No areas yet. Students will see a short built-in list until you add some.</Empty>
          ) : (
            <ol className="divide-y divide-zinc-800">
              {list.map((area, index) =>
                draft?.id === area.id ? (
                  <li key={area.id} className="py-3">
                    <AreaForm draft={draft} busy={busy} onChange={setDraft} onSave={save} onCancel={() => (setDraft(null), setError(''))} onDelete={() => void remove(area)} />
                  </li>
                ) : (
                  <li key={area.id} className="flex flex-wrap items-center gap-x-2 gap-y-1 py-2.5">
                    <span className="w-6 text-right text-xs text-zinc-500">{index + 1}</span>
                    <p className={`min-w-0 flex-1 truncate text-sm font-medium ${area.active ? 'text-white' : 'text-zinc-400'}`}>{area.name}</p>
                    {!area.active && <Pill tone="muted">Hidden</Pill>}
                    {canEdit && (
                      <span className="flex items-center gap-1">
                        <button type="button" aria-label={`Move ${area.name} up`} disabled={busy || index === 0} onClick={() => void patch(moveArea(list, area.id, -1).map(({ id, sort_order }) => ({ id, fields: { sort_order } })), '')} className={linkBtn}>
                          ↑
                        </button>
                        <button type="button" aria-label={`Move ${area.name} down`} disabled={busy || index === list.length - 1} onClick={() => void patch(moveArea(list, area.id, 1).map(({ id, sort_order }) => ({ id, fields: { sort_order } })), '')} className={linkBtn}>
                          ↓
                        </button>
                        <button type="button" disabled={busy} onClick={() => void patch([{ id: area.id, fields: { active: !area.active } }], area.active ? `${area.name} is hidden` : `${area.name} is offered again`)} className={linkBtn}>
                          {area.active ? 'Hide' : 'Show'} <span className="sr-only">{area.name}</span>
                        </button>
                        <button type="button" disabled={busy || draft !== null} onClick={() => (setDraft({ id: area.id, name: area.name }), setError(''))} className={linkBtn}>
                          Edit <span className="sr-only">{area.name}</span>
                        </button>
                      </span>
                    )}
                  </li>
                ),
              )}
            </ol>
          )}
        </>
      )}
    </Panel>
  );
}

function AreaForm({
  draft,
  busy,
  onChange,
  onSave,
  onCancel,
  onDelete,
}: {
  draft: { id: string | null; name: string };
  busy: boolean;
  onChange: (draft: { id: string | null; name: string }) => void;
  onSave: () => Promise<void>;
  onCancel: () => void;
  onDelete?: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const key = draft.id ?? 'new';
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void onSave();
      }}
      className="mb-3 flex flex-wrap items-end gap-2 rounded-xl border border-zinc-700 bg-zinc-950/60 p-3"
      aria-label={draft.id ? 'Change area' : 'New area'}
    >
      <div className="min-w-48 flex-1">
        <label className={label} htmlFor={`area-name-${key}`}>
          Area name
        </label>
        <input id={`area-name-${key}`} value={draft.name} maxLength={NAME_MAX} autoFocus onChange={(event) => onChange({ ...draft, name: event.target.value })} placeholder="Wah Cantt (Br1–Br3)" className={input} />
      </div>
      <button type="submit" disabled={busy} className={primaryBtn}>
        {busy ? 'Saving…' : draft.id ? 'Save' : 'Add area'}
      </button>
      <button type="button" onClick={onCancel} className={ghostBtn}>
        Cancel
      </button>
      {onDelete && (
        <button type="button" disabled={busy} onClick={() => (confirming ? onDelete() : setConfirming(true))} className={`${ghostBtn} ${confirming ? 'border-red-500/50 text-red-200' : ''}`}>
          {confirming ? 'Delete for good' : 'Delete'}
        </button>
      )}
    </form>
  );
}
