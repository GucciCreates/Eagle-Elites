'use client';

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { createClient } from '@/lib/supabase/client';
import Icon from '@/components/ui/icons';
import { useToaster } from '@/components/ui/toast';
import { fetchSetup, firstPickup, routeDraft, routePayload, routeProblem, saveError, setupSteps, shiftDraft, shiftPayload, shiftProblem, shownStops, type BoardSetup, type Place, type RouteDraft, type Sector, type ShiftDraft } from '@/lib/board/setup';
import { formatPkr } from '@/lib/money';
import { samePlace } from '@/lib/runs/plan';
import { weekdaysLabel } from '@/lib/runs/timetable';
import type { TripLeg } from '@/lib/ops/trip-messages';
import { formatTime12 } from '@/lib/time-options';
import { Empty, missingTable, NeedsUpdate, Panel, Pill, Segmented, Switch } from './kit';
import { StopsTab } from './stops-tab';
import { ghostBtn, input, label, primaryBtn } from './ui';

type View = 'sectors' | 'routes' | 'shifts';
type Save = (action: () => PromiseLike<{ error: { message: string } | null }>, done: string) => Promise<string>;
const DAYS = [[1, 'Mon'], [2, 'Tue'], [3, 'Wed'], [4, 'Thu'], [5, 'Fri'], [6, 'Sat'], [7, 'Sun']] as const;
const LEG_WORDS: Record<TripLeg, { title: string; time: string; add: string; empty: string }> = {
  morning: { title: 'Arrivals', time: 'Students at the gate by', add: 'Add arrival shift', empty: 'No arrival shifts yet.' },
  evening: { title: 'Departures', time: 'Van leaves the gate at', add: 'Add departure', empty: 'No departures yet.' },
};
const box = 'grid gap-4 rounded-xl border border-zinc-700 bg-zinc-950/60 p-3 sm:p-4';

export type RoutesView = View | 'stops' | 'areas';

/**
 * Setup › Routes & shifts. The app makes every run from the first three lists;
 * every stop and the sign-up areas are beside them.
 */
export default function SectorsTab({ canEdit, view: shown, onView, onRoutesChanged, onImport }: { canEdit: boolean; view?: string; onView?: (view: RoutesView) => void; onRoutesChanged?: () => void; onImport?: () => void }) {
  const [supabase] = useState(() => createClient());
  const say = useToaster();
  const [setup, setSetup] = useState<BoardSetup | null>(null);
  const [error, setError] = useState('');
  const [own, setOwn] = useState<RoutesView>('sectors');
  const view = (['sectors', 'routes', 'shifts', 'stops', 'areas'].includes(shown ?? '') ? shown : own) as RoutesView;
  const setView = (next: RoutesView) => (onView ? onView(next) : setOwn(next));

  const load = useCallback(async () => {
    const answer = await fetchSetup(supabase);
    setSetup((current) => answer.setup ?? current);
    setError(answer.error);
  }, [supabase]);
  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const save: Save = async (action, done) => {
    const { error: failed } = await action();
    if (failed) return missingTable(failed.message) ? 'Saving this needs the latest database update.' : saveError(failed.message);
    await load();
    onRoutesChanged?.();
    say('ok', done);
    return '';
  };

  const picker = (
    <Segmented
      label="Show"
      value={view}
      onChange={setView}
      options={[
        { key: 'sectors', label: 'Sectors', count: setup?.sectors.length },
        { key: 'routes', label: 'Home routes', count: setup?.homeRoutes.length },
        { key: 'shifts', label: 'Shifts', count: setup?.shifts.length },
        { key: 'stops', label: 'All stops' },
        { key: 'areas', label: 'Sign-up areas' },
      ]}
    />
  );
  // Stops and areas work before the sector board's database update too.
  if (view === 'stops' || view === 'areas') return <div className="space-y-4">{picker}<StopsTab canEdit={canEdit} view={view} /></div>;
  if (!setup) {
    if (missingTable(error)) return <div className="space-y-4">{picker}<NeedsUpdate what="The sector board" /></div>;
    if (error) return <Empty>Couldn’t load the sectors. <button type="button" onClick={() => void load()} className="text-sky-300 underline">Try again</button></Empty>;
    return <div className="h-64 animate-pulse rounded-2xl bg-zinc-900/80" aria-label="Loading sectors" />;
  }
  const steps = setupSteps(setup);
  const props = { setup, canEdit, save, supabase };

  return (
    <div className="space-y-4">
      {steps.some((step) => !step.done) && (
        <section aria-label="Getting started" className="rounded-2xl border border-yellow-400/20 bg-yellow-400/[0.04] p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-white">Three steps, then the app makes the timetable</h2>
            <span className="ee-mono text-xs text-zinc-400">{steps.filter((step) => step.done).length} of {steps.length} done</span>
          </div>
          <div aria-hidden="true" className="mt-2.5 h-1 overflow-hidden rounded-full bg-zinc-800">
            <div className="h-full rounded-full bg-yellow-400 transition-all" style={{ width: `${Math.round((steps.filter((step) => step.done).length / Math.max(1, steps.length)) * 100)}%` }} />
          </div>
          <ol className="mt-3 grid gap-2">
            {steps.map((step, index) => (
              <li key={step.view} className="flex items-center gap-3 text-sm">
                <span aria-hidden="true" className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs font-semibold ${step.done ? 'bg-emerald-500/20 text-emerald-200' : 'bg-zinc-800 text-zinc-300'}`}>{step.done ? '✓' : index + 1}</span>
                <button type="button" onClick={() => setView(step.view)} className={`min-h-9 text-left ${step.done ? 'text-zinc-400' : 'text-zinc-100 underline decoration-zinc-600 underline-offset-4 hover:decoration-yellow-400'}`}>{step.text}</button>
              </li>
            ))}
          </ol>
        </section>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        {picker}
        {canEdit && onImport && <button type="button" onClick={onImport} className={`${ghostBtn} min-h-10`}>Import from Excel</button>}
      </div>
      {view === 'sectors' && <SectorList {...props} />}
      {view === 'routes' && <RouteList {...props} />}
      {view === 'shifts' && <ShiftList {...props} />}
    </div>
  );
}

type ListProps = { setup: BoardSetup; canEdit: boolean; save: Save; supabase: ReturnType<typeof createClient> };

/** Runs an action, shows why it failed, and blocks a second press. */
function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = async (action: () => Promise<string>) => {
    setBusy(true);
    setError('');
    const problem = await action();
    setBusy(false);
    setError(problem);
    return !problem;
  };
  return { busy, error, setError, run };
}
const Problem = ({ text }: { text: string }) => (text ? <p role="alert" className="text-sm text-red-300">{text}</p> : null);
const Field = ({ name, children, hint }: { name: string; children: ReactNode; hint?: string }) => (
  <label className="block min-w-0">
    <span className={label}>{name}</span>
    {children}
    {hint && <span className="mt-1 block text-xs text-zinc-500">{hint}</span>}
  </label>
);

/* ---------- sectors and places of study ---------- */

function SectorList({ setup, canEdit, save, supabase }: ListProps) {
  const [editing, setEditing] = useState<string | null>(null);
  const [adding, setAdding] = useState<'sector' | 'place' | null>(null);
  const loose = setup.places.filter((place) => !setup.sectors.some((sector) => sector.id === place.sector_id));
  const move = (place: Place, sectorId: string) => save(() => supabase.from('routes').update({ sector_id: sectorId || null }).eq('id', place.id), `${place.name} moved`);

  return (
    <Panel
      id="sectors-title"
      eyebrow="Where students study"
      title="Sectors"
      hint="Places of study close enough for one van to serve, such as E-9, E-8 and F-8. A trip goes to one sector only."
      action={
        canEdit && !adding && (
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setAdding('sector')} className={primaryBtn}><Icon name="plus" size={16} /> Sector</button>
            {setup.sectors.length > 0 && <button type="button" onClick={() => setAdding('place')} className="ee-btn ee-btn-secondary"><Icon name="plus" size={16} /> Place of study</button>}
          </div>
        )
      }
    >
      <div className="grid gap-4">
        {adding === 'sector' && <SectorEditor sector={null} setup={setup} save={save} supabase={supabase} onClose={() => setAdding(null)} />}
        {adding === 'place' && <PlaceEditor setup={setup} save={save} supabase={supabase} onClose={() => setAdding(null)} />}
        {loose.length > 0 && (
          <section aria-label="Places without a sector" className="rounded-xl border border-amber-400/20 bg-amber-400/[0.05] p-3 sm:p-4">
            <h3 className="text-sm font-semibold text-amber-100">Not in a sector yet</h3>
            <p className="mt-0.5 text-xs text-amber-100/80">Their students can’t book shifts until you choose one.</p>
            <PlaceRows places={loose} setup={setup} canEdit={canEdit} onMove={move} />
          </section>
        )}
        {setup.sectors.length === 0 && !adding ? (
          <Empty>No sectors yet. Add the first one, then choose its places of study.</Empty>
        ) : (
          <div className="grid items-start gap-3 lg:grid-cols-2">
            {setup.sectors.map((sector) => {
              const places = setup.places.filter((place) => place.sector_id === sector.id);
              if (editing === sector.id) return <SectorEditor key={sector.id} sector={sector} setup={setup} save={save} supabase={supabase} onClose={() => setEditing(null)} />;
              return (
                <section key={sector.id} aria-label={sector.name} className="rounded-xl border border-zinc-800 bg-zinc-950/50 p-3 sm:p-4">
                  <div className="flex items-center gap-2">
                    <h3 className="min-w-0 flex-1 truncate font-semibold text-white">{sector.name}</h3>
                    {!sector.active && <Pill tone="muted">Off</Pill>}
                    {canEdit && <button type="button" onClick={() => setEditing(sector.id)} className={ghostBtn}>Edit<span className="sr-only"> {sector.name}</span></button>}
                  </div>
                  {places.length ? <PlaceRows places={places} setup={setup} canEdit={canEdit} onMove={move} /> : <p className="mt-2 text-sm text-zinc-500">No places here yet.</p>}
                </section>
              );
            })}
          </div>
        )}
      </div>
    </Panel>
  );
}

function PlaceRows({ places, setup, canEdit, onMove }: { places: Place[]; setup: BoardSetup; canEdit: boolean; onMove: (place: Place, sectorId: string) => Promise<string> }) {
  const { busy, error, run } = useAction();
  return (
    <>
      <ul className="mt-2 divide-y divide-zinc-800">
        {places.map((place) => (
          <li key={place.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 py-2">
            <div className="min-w-0">
              <p className="text-sm text-zinc-100">{place.name}</p>
              <p className="text-xs text-zinc-500">{formatPkr(place.price)} a month</p>
            </div>
            {canEdit && setup.sectors.length > 0 && (
              <select aria-label={`Sector for ${place.name}`} disabled={busy} value={place.sector_id ?? ''} onChange={(event) => void run(() => onMove(place, event.target.value))} className="min-h-10 rounded-lg border border-zinc-700 bg-zinc-950 px-2 text-sm text-zinc-200">
                <option value="">No sector</option>
                {setup.sectors.map((sector) => <option key={sector.id} value={sector.id}>{sector.name}</option>)}
              </select>
            )}
          </li>
        ))}
      </ul>
      <Problem text={error} />
    </>
  );
}

function SectorEditor({ sector, setup, save, supabase, onClose }: { sector: Sector | null; onClose: () => void } & Omit<ListProps, 'canEdit'>) {
  const [name, setName] = useState(sector?.name ?? '');
  const [active, setActive] = useState(sector?.active ?? true);
  const { busy, error, run } = useAction();
  const submit = async () => {
    const typed = name.trim();
    if (!typed) return 'Give the sector a name.';
    if (setup.sectors.some((item) => item.id !== sector?.id && samePlace(item.name, typed))) return 'That sector is already on the list.';
    const order = Math.max(0, ...setup.sectors.map((item) => item.sort_order)) + 10;
    return save(() => (sector ? supabase.from('sectors').update({ name: typed, active }).eq('id', sector.id) : supabase.from('sectors').insert({ name: typed, sort_order: order })), `${typed} saved`);
  };
  return (
    <form aria-label={sector ? `Change ${sector.name}` : 'New sector'} className={box} onSubmit={(event) => { event.preventDefault(); void run(submit).then((ok) => ok && onClose()); }}>
      <Field name="Sector name" hint="Short, as your drivers say it."><input value={name} maxLength={24} autoFocus onChange={(event) => setName(event.target.value)} placeholder="E-9 / F-8" className={input} /></Field>
      {sector && <div className="flex items-center gap-3 text-sm text-zinc-200"><Switch on={active} label={`${sector.name} is running`} onChange={setActive} />{active ? 'Vans go here' : 'Off: students can’t book shifts here'}</div>}
      <Problem text={error} />
      <div className="flex gap-2"><button type="submit" disabled={busy} className={primaryBtn}>{busy ? 'Saving…' : 'Save'}</button><button type="button" onClick={onClose} className={ghostBtn}>Cancel</button></div>
    </form>
  );
}

function PlaceEditor({ setup, save, supabase, onClose }: { onClose: () => void } & Omit<ListProps, 'canEdit'>) {
  const [draft, setDraft] = useState({ name: '', price: '', sectorId: setup.sectors.length === 1 ? setup.sectors[0].id : '' });
  const { busy, error, run } = useAction();
  const submit = async () => {
    const price = Number(draft.price);
    if (draft.name.trim().length < 2) return 'Type the name of the place.';
    if (!draft.sectorId) return 'Choose its sector.';
    if (!Number.isInteger(price) || price <= 0) return 'Set the monthly fee.';
    return save(() => supabase.rpc('add_place', { p_name: draft.name.trim(), p_price: price, p_sector: draft.sectorId }), `${draft.name.trim()} added. Students can choose it when they sign up.`);
  };
  return (
    <form aria-label="New place of study" className={`${box} sm:grid-cols-3`} onSubmit={(event) => { event.preventDefault(); void run(submit).then((ok) => ok && onClose()); }}>
      <Field name="University, college or school"><input value={draft.name} maxLength={80} autoFocus onChange={(event) => setDraft({ ...draft, name: event.target.value })} className={input} /></Field>
      <Field name="Sector">
        <select value={draft.sectorId} onChange={(event) => setDraft({ ...draft, sectorId: event.target.value })} className={input}>
          <option value="">Choose…</option>
          {setup.sectors.map((sector) => <option key={sector.id} value={sector.id}>{sector.name}</option>)}
        </select>
      </Field>
      <Field name="Monthly fee (Rs)"><input type="number" inputMode="numeric" min="1" value={draft.price} onChange={(event) => setDraft({ ...draft, price: event.target.value })} className={input} /></Field>
      <div className="grid gap-3 sm:col-span-3">
        <Problem text={error} />
        <div className="flex gap-2"><button type="submit" disabled={busy} className={primaryBtn}>{busy ? 'Adding…' : 'Add'}</button><button type="button" onClick={onClose} className={ghostBtn}>Cancel</button></div>
      </div>
    </form>
  );
}

/* ---------- home routes ---------- */

function RouteList({ setup, canEdit, save, supabase }: ListProps) {
  const [draft, setDraft] = useState<RouteDraft | null>(null);
  const editor = draft && <RouteEditor key={draft.id ?? 'new'} initial={draft} setup={setup} onClose={() => setDraft(null)} onSave={(next) => save(() => supabase.rpc('save_home_route', { p_id: next.id, p_route: routePayload(next) }), `${next.name.trim()} saved`)} />;
  const areas = [...new Set(setup.homeRoutes.map((route) => route.area_id))]
    .map((id) => ({ id, name: setup.areas.find((area) => area.id === id)?.name ?? 'No area', routes: setup.homeRoutes.filter((route) => route.area_id === id) }))
    .sort((a, b) => Number(!a.id) - Number(!b.id) || a.name.localeCompare(b.name));
  return (
    <Panel
      id="home-routes-title"
      eyebrow="Where students are picked up"
      title="Home routes"
      hint="Each one is a road with its stops in order, such as Wah Route A. The same stops serve every sector the route goes to."
      action={canEdit && !draft && <button type="button" onClick={() => setDraft(routeDraft(setup, null))} className={primaryBtn}><Icon name="plus" size={16} /> Home route</button>}
    >
      {draft && !draft.id && <div className="mb-4">{editor}</div>}
      {setup.homeRoutes.length === 0 ? (
        !draft && <Empty>No home routes yet.</Empty>
      ) : (
        <div className="grid gap-5">
          {areas.map((area) => (
            <section key={area.id ?? 'none'} aria-label={area.name}>
              <h3 className="mb-2 text-sm font-semibold text-zinc-200">{area.name}</h3>
              <div className="grid items-start gap-3 lg:grid-cols-2">
                {area.routes.map((route) => {
                  if (draft?.id === route.id) return <div key={route.id} className="lg:col-span-2">{editor}</div>;
                  const stops = shownStops(setup, route.id);
                  const links = setup.links.filter((link) => link.home_route_id === route.id);
                  const near = setup.homeRoutes.filter((other) => route.near.includes(other.id));
                  return (
                    <article key={route.id} className="rounded-xl border border-zinc-800 bg-zinc-950/50 p-3 sm:p-4">
                      <div className="flex items-center gap-2">
                        <h4 className="min-w-0 flex-1 truncate font-semibold text-white">{route.name}</h4>
                        {!route.active && <Pill tone="muted">Off</Pill>}
                        {canEdit && <button type="button" disabled={Boolean(draft)} onClick={() => setDraft(routeDraft(setup, route))} className={ghostBtn}>Edit<span className="sr-only"> {route.name}</span></button>}
                      </div>
                      {stops.length ? (
                        <ol aria-label={`Stops on ${route.name}`} className="mt-2.5 flex flex-wrap gap-1.5">
                          {stops.map((stop, index) => (
                            <li key={stop.id} className="inline-flex items-center gap-1.5 rounded-md border border-zinc-800 bg-zinc-900/70 px-2 py-0.5 text-xs text-zinc-200">
                              <span className="ee-mono text-[12px] text-zinc-400">{index + 1}</span>
                              <span>{stop.name}</span>
                            </li>
                          ))}
                        </ol>
                      ) : (
                        <p className="mt-2 text-xs text-zinc-500">No stops yet</p>
                      )}
                      {links.length > 0 ? (
                        <div className="mt-2.5 flex flex-wrap gap-1.5">
                          {links.map((link) => (
                            <span key={`${link.home_route_id}:${link.sector_id}`} className="rounded-md border border-zinc-800 bg-zinc-950/60 px-2 py-0.5 text-xs text-zinc-300">
                              {setup.sectors.find((sector) => sector.id === link.sector_id)?.name ?? 'Sector'}
                              <span className="ee-mono ml-1.5 text-zinc-500">{link.minutes} min</span>
                            </span>
                          ))}
                        </div>
                      ) : (
                        <p className="mt-2 text-xs text-zinc-400">Choose the sectors it goes to</p>
                      )}
                      {near.length > 0 && <p className="mt-2 text-xs text-zinc-500">Close to {near.map((other) => other.name).join(', ')}</p>}
                    </article>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </Panel>
  );
}

function RouteEditor({ initial, setup, onClose, onSave }: { initial: RouteDraft; setup: BoardSetup; onClose: () => void; onSave: (draft: RouteDraft) => Promise<string> }) {
  const [draft, setState] = useState(initial);
  const { busy, error, setError, run } = useAction();
  const set = (next: Partial<RouteDraft>) => { setState((current) => ({ ...current, ...next })); setError(''); };
  const setStop = (index: number, next: Partial<RouteDraft['stops'][number]>) => set({ stops: draft.stops.map((stop, at) => (at === index ? { ...stop, ...next } : stop)) });
  const swap = (index: number) => {
    const stops = [...draft.stops];
    // The places trade; the minutes stay in order down the road.
    [stops[index - 1], stops[index]] = [{ ...stops[index], minutes: stops[index - 1].minutes }, { ...stops[index - 1], minutes: stops[index].minutes }];
    set({ stops });
  };
  const others = setup.homeRoutes.filter((route) => route.id !== draft.id);
  return (
    <form aria-label={draft.id ? `Change ${initial.name}` : 'New home route'} className={box} onSubmit={(event) => { event.preventDefault(); void run(async () => routeProblem(draft, setup) || onSave(draft)).then((ok) => ok && onClose()); }}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field name="Name"><input value={draft.name} maxLength={30} autoFocus={!draft.id} onChange={(event) => set({ name: event.target.value })} placeholder="Wah Route A" className={input} /></Field>
        <Field name="Area (optional)">
          <select value={draft.areaId} onChange={(event) => set({ areaId: event.target.value })} className={input}>
            <option value="">No area</option>
            {setup.areas.map((area) => <option key={area.id} value={area.id}>{area.name}</option>)}
          </select>
        </Field>
      </div>

      <fieldset className="min-w-0">
        <legend className="text-sm font-semibold text-zinc-100">Stops, in road order</legend>
        <p className="mt-0.5 text-xs text-zinc-400">Minutes count from the first stop. Going home, the van calls at them in reverse.</p>
        <ol className="mt-2 grid gap-2">
          {draft.stops.map((stop, index) => (
            <li key={stop.id ?? `new-${index}`} className="flex items-center gap-2">
              <span aria-hidden="true" className="w-5 shrink-0 text-right text-xs tabular-nums text-zinc-500">{index + 1}</span>
              <input aria-label={`Stop ${index + 1} name`} value={stop.name} maxLength={80} onChange={(event) => setStop(index, { name: event.target.value })} placeholder="Stop name" className={`${input} min-w-0 flex-1`} />
              {index === 0 ? (
                <span className="w-[5.5rem] shrink-0 text-center text-xs text-zinc-400">first stop</span>
              ) : (
                <span className="relative w-[5.5rem] shrink-0">
                  <input aria-label={`Minutes to stop ${index + 1}`} type="number" inputMode="numeric" min="1" max="240" value={stop.minutes} onChange={(event) => setStop(index, { minutes: event.target.value })} className={`${input} pr-9 tabular-nums`} />
                  <span aria-hidden="true" className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-zinc-500">min</span>
                </span>
              )}
              <button type="button" aria-label={`Move ${stop.name || `stop ${index + 1}`} up`} disabled={index === 0} onClick={() => swap(index)} className="grid h-11 w-8 shrink-0 place-items-center rounded-lg text-zinc-400 hover:text-white disabled:opacity-25"><span aria-hidden="true">↑</span></button>
              <button type="button" aria-label={`Take off ${stop.name || `stop ${index + 1}`}`} onClick={() => set({ stops: draft.stops.filter((_, at) => at !== index) })} className="grid h-11 w-8 shrink-0 place-items-center rounded-lg text-zinc-400 hover:text-red-300"><Icon name="close" size={15} /></button>
            </li>
          ))}
        </ol>
        <button type="button" onClick={() => set({ stops: [...draft.stops, { id: null, name: '', minutes: draft.stops.length ? '' : '0' }] })} className={`${ghostBtn} mt-2`}><Icon name="plus" size={14} /> Add stop</button>
      </fieldset>

      <fieldset className="min-w-0">
        <legend className="text-sm font-semibold text-zinc-100">Sectors its vans go to</legend>
        <p className="mt-0.5 text-xs text-zinc-400">Minutes from the first stop to the gates, on a normal day.</p>
        {setup.sectors.length === 0 ? <p className="mt-2 text-sm text-zinc-500">Add a sector first.</p> : (
          <ul className="mt-2 grid gap-2 sm:grid-cols-2">
            {setup.sectors.map((sector) => {
              const on = sector.id in draft.sectors;
              return (
                <li key={sector.id} className="flex min-h-11 items-center gap-3">
                  <label className="flex min-w-0 flex-1 items-center gap-2.5 text-sm text-zinc-200">
                    <input type="checkbox" checked={on} onChange={() => set({ sectors: on ? Object.fromEntries(Object.entries(draft.sectors).filter(([id]) => id !== sector.id)) : { ...draft.sectors, [sector.id]: '' } })} className="h-4 w-4 accent-yellow-400" />
                    <span className="truncate">{sector.name}</span>
                  </label>
                  {on && (
                    <span className="relative w-24">
                      <input aria-label={`Minutes to ${sector.name}`} type="number" inputMode="numeric" min="5" max="300" value={draft.sectors[sector.id]} onChange={(event) => set({ sectors: { ...draft.sectors, [sector.id]: event.target.value } })} className={`${input} pr-9 tabular-nums`} />
                      <span aria-hidden="true" className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-zinc-500">min</span>
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </fieldset>

      {others.length > 0 && (
        <fieldset className="min-w-0">
          <legend className="text-sm font-semibold text-zinc-100">Home routes close to this one</legend>
          <p className="mt-0.5 text-xs text-zinc-400">When one is nearly empty or full, the app suggests sharing a van between them.</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {others.map((route) => {
              const on = draft.near.includes(route.id);
              return <button key={route.id} type="button" aria-pressed={on} onClick={() => set({ near: on ? draft.near.filter((id) => id !== route.id) : [...draft.near, route.id] })} className={`min-h-10 rounded-full border px-3.5 text-sm ${on ? 'border-yellow-400 bg-yellow-400/10 text-yellow-100' : 'border-zinc-700 text-zinc-300'}`}>{on && '✓ '}{route.name}</button>;
            })}
          </div>
        </fieldset>
      )}
      {draft.id && <div className="flex items-center gap-3 text-sm text-zinc-200"><Switch on={draft.active} label={`${initial.name} is running`} onChange={(active) => set({ active })} />{draft.active ? 'Running' : 'Off: students can’t book it'}</div>}
      <Problem text={error} />
      <div className="flex gap-2"><button type="submit" disabled={busy} className={primaryBtn}>{busy ? 'Saving…' : 'Save home route'}</button><button type="button" onClick={onClose} className={ghostBtn}>Cancel</button></div>
    </form>
  );
}

/* ---------- shifts ---------- */

function ShiftList({ setup, canEdit, save, supabase }: ListProps) {
  const [draft, setDraft] = useState<ShiftDraft | null>(null);
  if (!setup.sectors.length) return <Empty>Add a sector first. Each one has its own arrival and departure times.</Empty>;
  return (
    <div className="grid gap-4">
      {setup.sectors.map((sector) => (
        <Panel key={sector.id} id={`shifts-${sector.id}`} eyebrow="Sector" title={sector.name} hint={setup.places.filter((place) => place.sector_id === sector.id).map((place) => place.name).join(', ') || 'No places of study yet'}>
          <div className="grid items-start gap-5 xl:grid-cols-2">
            {(['morning', 'evening'] as const).map((leg) => {
              const words = LEG_WORDS[leg];
              const list = setup.shifts.filter((shift) => shift.sector_id === sector.id && shift.leg === leg);
              const here = draft?.sectorId === sector.id && draft.leg === leg ? draft : null;
              const editor = here && (
                <ShiftEditor
                  key={here.id ?? 'new'}
                  initial={here}
                  setup={setup}
                  onClose={() => setDraft(null)}
                  onSave={(next) => save(() => supabase.rpc('save_shift', { p_id: next.id, p_shift: shiftPayload(next) }), `${next.name.trim()} saved`)}
                  onSwitch={(runId, on) => save(() => supabase.rpc('switch_run', { p_run: runId, p_on: on }), on ? 'A van goes on this shift again' : 'No van on this shift for that route')}
                />
              );
              return (
                <section key={leg} aria-label={`${sector.name} ${words.title}`}>
                  <div className="mb-2 flex items-center justify-between gap-3">
                    <h3 className="text-sm font-semibold text-zinc-200">{words.title}</h3>
                    {canEdit && <button type="button" disabled={Boolean(draft)} onClick={() => setDraft(shiftDraft(setup, sector.id, leg, null))} className={ghostBtn}><Icon name="plus" size={14} /> {words.add}</button>}
                  </div>
                  <div className="grid gap-2">
                    {list.map((shift) => {
                      if (here?.id === shift.id) return <div key={shift.id}>{editor}</div>;
                      const own = setup.times.filter((time) => time.shift_id === shift.id);
                      const off = setup.runs.filter((run) => run.shift_id === shift.id && run.kept_off).length;
                      return (
                        <article key={shift.id} className="flex items-center gap-3 rounded-xl border border-zinc-800 bg-zinc-950/50 p-3">
                          <span className="ee-mono shrink-0 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs font-semibold text-white">{formatTime12(shift.at_time)}</span>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium text-zinc-100">{shift.name}</p>
                            <p className="mt-0.5 text-xs text-zinc-500">
                              {weekdaysLabel(shift.weekdays)}
                              {shift.extra_minutes > 0 && ` · leaves ${shift.extra_minutes} min earlier`}
                              {own.map((time) => ` · ${setup.places.find((place) => place.id === time.route_id)?.name ?? 'One place'} ${formatTime12(time.at_time)}`)}
                              {off > 0 && ` · ${off} home route${off === 1 ? '' : 's'} without a van`}
                            </p>
                          </div>
                          {!shift.active && <Pill tone="muted">Off</Pill>}
                          {canEdit && <button type="button" disabled={Boolean(draft)} onClick={() => setDraft(shiftDraft(setup, sector.id, leg, shift))} className={ghostBtn}>Edit<span className="sr-only"> {shift.name}</span></button>}
                        </article>
                      );
                    })}
                    {here && !here.id && editor}
                    {!list.length && !here && <Empty>{words.empty}</Empty>}
                  </div>
                </section>
              );
            })}
          </div>
        </Panel>
      ))}
    </div>
  );
}

function ShiftEditor({ initial, setup, onClose, onSave, onSwitch }: { initial: ShiftDraft; setup: BoardSetup; onClose: () => void; onSave: (draft: ShiftDraft) => Promise<string>; onSwitch: (runId: string, on: boolean) => Promise<string> }) {
  const [draft, setState] = useState(initial);
  const { busy, error, setError, run } = useAction();
  const set = (next: Partial<ShiftDraft>) => { setState((current) => ({ ...current, ...next })); setError(''); };
  const days = draft.weekdays ?? [1, 2, 3, 4, 5, 6, 7];
  const places = setup.places.filter((place) => place.sector_id === draft.sectorId);
  const routes = setup.links.filter((link) => link.sector_id === draft.sectorId).flatMap((link) => {
    const route = setup.homeRoutes.find((item) => item.id === link.home_route_id && item.active);
    return route ? [{ route, minutes: link.minutes, run: setup.runs.find((item) => item.home_route_id === route.id && item.shift_id === draft.id) }] : [];
  });
  return (
    <form aria-label={draft.id ? `Change ${initial.name}` : `New ${draft.leg === 'morning' ? 'arrival shift' : 'departure'}`} className={box} onSubmit={(event) => { event.preventDefault(); void run(async () => shiftProblem(draft, setup) || onSave(draft)).then((ok) => ok && onClose()); }}>
      <div className="grid grid-cols-2 gap-3">
        <Field name="Name"><input value={draft.name} maxLength={20} onChange={(event) => set({ name: event.target.value })} className={input} /></Field>
        <Field name={LEG_WORDS[draft.leg].time}><input type="time" value={draft.time} onChange={(event) => set({ time: event.target.value })} className={input} /></Field>
      </div>
      <fieldset>
        <legend className={label}>Days</legend>
        <div className="flex flex-wrap gap-1.5">
          {DAYS.map(([day, name]) => (
            <button key={day} type="button" aria-pressed={days.includes(day)} onClick={() => set({ weekdays: days.includes(day) ? days.filter((item) => item !== day) : [...days, day].sort() })} className={`min-h-10 min-w-11 rounded-lg px-2 text-xs font-semibold ${days.includes(day) ? 'bg-yellow-400 text-black' : 'border border-zinc-700 text-zinc-400'}`}>{name}</button>
          ))}
        </div>
        <p className="mt-1.5 text-xs text-zinc-500">A different time on Friday? Take Friday off here and add one more for Friday only.</p>
      </fieldset>
      {places.length > 1 && (
        <fieldset>
          <legend className={label}>Does any place have its own time?</legend>
          <ul className="grid gap-2">
            {places.map((place) => {
              const own = place.id in draft.times;
              return (
                <li key={place.id} className="flex min-h-11 items-center gap-3 text-sm text-zinc-200">
                  <label className="flex min-w-0 flex-1 items-center gap-2.5">
                    <input type="checkbox" checked={own} onChange={() => set({ times: own ? Object.fromEntries(Object.entries(draft.times).filter(([id]) => id !== place.id)) : { ...draft.times, [place.id]: draft.time } })} className="h-4 w-4 accent-yellow-400" />
                    <span className="truncate">{place.name}</span>
                  </label>
                  {own && <input type="time" aria-label={`Time for ${place.name}`} value={draft.times[place.id]} onChange={(event) => set({ times: { ...draft.times, [place.id]: event.target.value } })} className={`${input} w-32`} />}
                </li>
              );
            })}
          </ul>
        </fieldset>
      )}
      {draft.leg === 'morning' && <Field name="Extra minutes for traffic (optional)" hint="Every van leaves this much earlier on this shift."><input type="number" inputMode="numeric" min="0" max="120" value={draft.extra} onChange={(event) => set({ extra: event.target.value })} className={`${input} max-w-32`} /></Field>}
      {routes.length > 0 && (
        <fieldset>
          <legend className={label}>Home routes on this {draft.leg === 'morning' ? 'shift' : 'departure'}</legend>
          <ul className="divide-y divide-zinc-800">
            {routes.map(({ route, minutes, run: made }) => {
              const pickup = firstPickup({ leg: draft.leg, time: draft.time, extra: Number(draft.extra || 0), times: Object.values(draft.times) }, minutes);
              return (
                <li key={route.id} className="flex min-h-11 items-center gap-3 py-1.5 text-sm">
                  <span className="min-w-0 flex-1 truncate text-zinc-200">{route.name}</span>
                  {pickup && !made?.kept_off && <span className="ee-mono text-xs text-zinc-400">first stop {formatTime12(pickup)}</span>}
                  {made && <Switch on={!made.kept_off} disabled={busy} label={`${route.name} has a van on ${initial.name}`} onChange={(on) => void run(() => onSwitch(made.id, on))} />}
                </li>
              );
            })}
          </ul>
          {draft.id && <p className="mt-1 text-xs text-zinc-500">Switch one off when that home route has no van on this {draft.leg === 'morning' ? 'shift' : 'departure'}.</p>}
        </fieldset>
      )}
      {draft.id && <div className="flex items-center gap-3 text-sm text-zinc-200"><Switch on={draft.active} label={`${initial.name} is running`} onChange={(active) => set({ active })} />{draft.active ? 'Running' : 'Off: students can’t book it'}</div>}
      <Problem text={error} />
      <div className="flex gap-2"><button type="submit" disabled={busy} className={primaryBtn}>{busy ? 'Saving…' : 'Save'}</button><button type="button" onClick={onClose} className={ghostBtn}>Cancel</button></div>
    </form>
  );
}
