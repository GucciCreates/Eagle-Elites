'use client';

import { EditArea } from './kit';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import Icon from '@/components/ui/icons';
import { createClient } from '@/lib/supabase/client';
import { useToaster } from '@/components/ui/toast';
import { useDialog } from '@/lib/ui/use-dialog';
import { failText } from '@/lib/offline';
import { getPakistanDate } from '@/lib/date/pakistan';
import { Empty, Pill } from '@/components/admin/kit';
import { vanStatus } from '@/components/admin/today-board';
import { input, label, panel } from '@/components/admin/ui';
import { standbyText } from '@/lib/board/standby';
import type { Route, Coaster, DailyAssignment, Driver } from '@/components/admin/dashboard-types';

const STATUS_LABEL: Record<string, string> = { active: 'Active', maintenance: 'In maintenance', retired: 'Retired' };
const TYPES = [
  ['coaster', 'Coaster'],
  ['hiace', 'Hiace'],
  ['van', 'Van'],
  ['bus', 'Bus'],
  ['other', 'Other'],
];
const typeName = (type?: string) => TYPES.find(([key]) => key === (type ?? 'van'))?.[1] ?? 'Van';

type Check = { coaster_id: string | null; driver_id: string; all_ok: boolean; fuel_ok: boolean; tyres_ok: boolean; lights_ok: boolean; brakes_ok: boolean; mirrors_horn_ok: boolean };
type Events = (Parameters<typeof vanStatus>[0][number])[];
const CHECK_NAMES = [
  ['fuel_ok', 'Fuel'],
  ['tyres_ok', 'Tyres'],
  ['lights_ok', 'Lights'],
  ['brakes_ok', 'Brakes'],
  ['mirrors_horn_ok', 'Mirrors & horn'],
] as const;

function Kpi({ value, text, side, dot }: { value: ReactNode; text: string; side?: string; dot?: string }) {
  return (
    <div className={`${panel} p-4`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-2">
        <p className="ee-mono text-2xl font-semibold text-white sm:text-[28px]">{value}</p>
        {side && <p className="text-xs text-zinc-400">{side}</p>}
      </div>
      <p className="mt-1.5 flex items-center gap-2 text-[13px] text-zinc-300">
        {dot && <span aria-hidden="true" className={`h-2 w-2 rounded-full ${dot}`} />}
        {text}
      </p>
    </div>
  );
}

function AddVehicle({ routes, onAdd, onClose }: { routes: Route[]; onAdd: (vehicle: { number: string; type: string; capacity: string; routeId: string }) => Promise<boolean>; onClose: () => void }) {
  const dialog = useRef<HTMLFormElement>(null);
  const first = useRef<HTMLInputElement>(null);
  const [form, setForm] = useState({ number: '', type: 'coaster', capacity: '28', routeId: '' });
  const [saving, setSaving] = useState(false);
  useDialog(true, dialog, onClose, first);
  return (
    <div className="fixed inset-0 z-50 grid items-end bg-black/60 sm:place-items-center sm:p-6" onClick={(event) => event.target === event.currentTarget && onClose()}>
      <form
        ref={dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-vehicle-title"
        tabIndex={-1}
        className="w-full rounded-t-2xl border border-zinc-800 bg-zinc-900 p-5 outline-none sm:max-w-md sm:rounded-2xl"
        onSubmit={async (event) => {
          event.preventDefault();
          if (!form.number.trim()) return;
          setSaving(true);
          const added = await onAdd(form);
          setSaving(false);
          if (added) onClose();
        }}
      >
        <div className="flex items-center justify-between">
          <h2 id="add-vehicle-title" className="text-lg font-semibold text-white">
            Add a vehicle
          </h2>
          <button type="button" aria-label="Close" onClick={onClose} className="-mr-2 grid h-10 w-10 place-items-center rounded-lg text-zinc-400 hover:text-white">
            <Icon name="close" size={18} />
          </button>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-3">
          <label className="col-span-2">
            <span className={label}>Vehicle number</span>
            <input ref={first} required value={form.number} onChange={(event) => setForm({ ...form, number: event.target.value })} placeholder="e.g. EE-36" className={input} />
          </label>
          <label>
            <span className={label}>Type</span>
            <select value={form.type} onChange={(event) => setForm({ ...form, type: event.target.value })} className={input}>
              {TYPES.map(([key, name]) => (
                <option key={key} value={key}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span className={label}>Seats</span>
            <input type="number" min="1" max="80" value={form.capacity} onChange={(event) => setForm({ ...form, capacity: event.target.value })} className={input} />
          </label>
          <label className="col-span-2">
            <span className={label}>Usual route (optional)</span>
            <select value={form.routeId} onChange={(event) => setForm({ ...form, routeId: event.target.value })} className={input}>
              <option value="">No usual route</option>
              {routes.map((route) => (
                <option key={route.id} value={route.id}>
                  {route.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        <button type="submit" disabled={saving || !form.number.trim()} className="mt-5 min-h-12 w-full rounded-lg bg-yellow-400 text-sm font-semibold text-black disabled:opacity-50">
          {saving ? 'Adding…' : 'Add vehicle'}
        </button>
      </form>
    </div>
  );
}

/** Admin › Drivers & vans › Fleet: every van with today's load, driver, route and safety check. */
export default function VehiclesTab({ canEdit = true,
  routes,
  coasters,
  setCoasters,
  todayAssignments,
  drivers,
  query,
  adding,
  onAdding,
}: { canEdit?: boolean;
  routes: Route[];
  coasters: Coaster[];
  setCoasters: React.Dispatch<React.SetStateAction<Coaster[]>>;
  todayAssignments: DailyAssignment[];
  drivers: Driver[];
  /** What is typed in the filter box beside the tabs. */
  query: string;
  adding: boolean;
  onAdding: (open: boolean) => void;
}) {
  const [supabase] = useState(() => createClient());
  const say = useToaster();
  const [checks, setChecks] = useState<Check[] | null>(null);
  const [events, setEvents] = useState<Events>([]);
  const [editing, setEditing] = useState<string | null>(null);
  const [board, setBoard] = useState<{ homeRoutes: { id: string; name: string }[]; sectors: { id: string; name: string }[] }>({ homeRoutes: [], sectors: [] });

  // Both stay empty until the sector board is set up, and the cards stay as they were.
  useEffect(() => {
    void Promise.all([supabase.from('home_routes').select('id, name').eq('active', true).order('name'), supabase.from('sectors').select('id, name').eq('active', true).order('sort_order')]).then(([homeRoutes, sectors]) => {
      if (!homeRoutes.error && !sectors.error) setBoard({ homeRoutes: homeRoutes.data ?? [], sectors: sectors.data ?? [] });
    });
  }, [supabase]);

  useEffect(() => {
    const today = getPakistanDate();
    const load = () =>
      void Promise.all([
        supabase.from('vehicle_checks').select('coaster_id, driver_id, all_ok, fuel_ok, tyres_ok, lights_ok, brakes_ok, mirrors_horn_ok').eq('check_date', today),
        supabase.from('trip_events').select('driver_id, leg, kind, problem_type, created_at, resolved_at').eq('trip_date', today).limit(5000),
      ]).then(([checkRes, eventRes]) => {
        if (!checkRes.error) setChecks((checkRes.data ?? []) as Check[]);
        if (!eventRes.error) setEvents((eventRes.data ?? []) as Events);
      });
    load();
    const timer = window.setInterval(load, 60_000);
    return () => window.clearInterval(timer);
  }, [supabase]);

  const addVehicle = async (vehicle: { number: string; type: string; capacity: string; routeId: string }) => {
    const { data, error } = await supabase
      .from('coasters')
      .insert({
        coaster_number: vehicle.number.trim(),
        vehicle_type: vehicle.type,
        seat_capacity: Number(vehicle.capacity) || 28,
        default_route_id: vehicle.routeId || null,
      })
      .select()
      .single();
    if (error || !data) {
      say('error', failText('Couldn’t add the vehicle', error?.message));
      return false;
    }
    setCoasters((prev) => [...prev, data as Coaster]);
    say('ok', `${vehicle.number.trim()} added.`);
    return true;
  };

  const handleUpdateVehicle = async (vehicle: Coaster, changes: Partial<Coaster>) => {
    const { error } = await supabase.from('coasters').update(changes).eq('id', vehicle.id);
    if (error) say('error', failText(`Couldn’t update ${vehicle.coaster_number}`, error.message));
    else setCoasters((current) => current.map((item) => (item.id === vehicle.id ? { ...item, ...changes } : item)));
  };

  const standbyValueOf = (van: Coaster) =>
    van.standby_home_route_id ? `route:${van.standby_home_route_id}` : van.standby_sector_id ? `sector:${van.standby_sector_id}` : '';

  const changeStandby = (van: Coaster, value: string) => {
    const standby_home_route_id = value.startsWith('route:') ? value.slice(6) : null;
    const standby_sector_id = value.startsWith('sector:') ? value.slice(7) : null;
    void handleUpdateVehicle(van, { standby_home_route_id, standby_sector_id });
  };

  const placeNames = {
    homeRoute: (id: string) => board.homeRoutes.find((item) => item.id === id)?.name,
    sector: (id: string) => board.sectors.find((item) => item.id === id)?.name,
  };

  const cards = coasters.map((van) => {
    const riders = todayAssignments.filter((row) => row.coaster_id === van.id);
    const driverId = riders.find((row) => row.driver_id)?.driver_id ?? null;
    const driver = drivers.find((row) => row.id === driverId) ?? drivers.find((row) => row.active && row.usual_vehicle_id === van.id) ?? null;
    const state = van.maintenance_status || 'active';
    const trip = riders.length && driverId ? vanStatus(events.filter((event) => event.driver_id === driverId)) : null;
    const status: { tone: 'good' | 'warn' | 'bad' | 'info' | 'muted'; text: string } =
      state === 'maintenance'
        ? { tone: 'warn', text: 'In maintenance' }
        : state !== 'active'
          ? { tone: 'muted', text: STATUS_LABEL[state] ?? state }
          : !riders.length
            ? { tone: 'muted', text: 'No trip today' }
            : trip
              ? { tone: trip.tone === 'warn' ? 'muted' : trip.tone, text: trip.label }
              : { tone: 'warn', text: 'No driver yet' };
    const seats = van.seat_capacity ?? 28;
    const routeId = riders.find((row) => row.route_id)?.route_id ?? van.default_route_id;
    const standby = standbyText(
      {
        homeRouteId: van.standby_home_route_id ?? driver?.standby_home_route_id ?? null,
        sectorId: van.standby_sector_id ?? driver?.standby_sector_id ?? null,
        label: van.standby_label ?? driver?.standby_label ?? null,
      },
      placeNames,
    );
    return {
      van,
      state,
      riders: riders.length,
      seats,
      driver,
      usual: driver !== null && driver.id !== driverId,
      status,
      route: routes.find((route) => route.id === routeId)?.name ?? null,
      standby,
      check: checks?.find((check) => check.coaster_id === van.id || (driverId !== null && check.driver_id === driverId)) ?? null,
    };
  });
  const inService = cards.filter((card) => card.state === 'active');
  const running = cards.filter((card) => card.riders > 0);
  const filled = running.reduce((sum, card) => sum + card.riders, 0);
  const offered = running.reduce((sum, card) => sum + card.seats, 0);
  const checked = running.filter((card) => card.check).length;
  const words = query.trim().toLocaleLowerCase();
  const rank = { bad: 0, info: 1, good: 2, warn: 3, muted: 4 } as const;
  const shown = cards
    .filter((card) => !words || [card.van.coaster_number, typeName(card.van.vehicle_type), card.status.text, STATUS_LABEL[card.state], card.route, card.driver?.full_name, card.standby].some((value) => value?.toLocaleLowerCase().includes(words)))
    .sort((a, b) => Number(a.state === 'retired') - Number(b.state === 'retired') || rank[a.status.tone] - rank[b.status.tone] || a.van.coaster_number.localeCompare(b.van.coaster_number, undefined, { numeric: true }));
  const small = 'min-h-9 min-w-0 rounded-lg border border-zinc-700 bg-zinc-950 px-2 text-xs text-zinc-200';

  return (
    <EditArea canEdit={canEdit}><div className="space-y-4">
      {adding && <AddVehicle routes={routes} onAdd={addVehicle} onClose={() => onAdding(false)} />}
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Kpi value={inService.length} text="Active vans" side={`${running.length} with riders today`} dot="bg-emerald-400" />
        <Kpi value={cards.filter((card) => card.state === 'maintenance').length} text="In maintenance" dot="bg-amber-400" />
        <Kpi value={offered ? `${Math.round((filled / offered) * 100)}%` : '—'} text="Seats filled today" side={offered ? `${filled} of ${offered}` : undefined} />
        <Kpi value={checks === null ? '…' : running.length ? `${checked}/${running.length}` : '—'} text="Vans checked this morning" />
      </div>

      {coasters.length === 0 ? (
        <Empty>No vehicles added yet. Press “Add vehicle” to add the first one.</Empty>
      ) : shown.length === 0 ? (
        <Empty>No vans match “{query.trim()}”.</Empty>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {shown.map(({ van, state, riders, seats, driver, usual, status, route, standby, check }) => {
            const share = Math.round((riders / Math.max(seats, 1)) * 100);
            const bad = check ? CHECK_NAMES.filter(([key]) => !check[key]).map(([, name]) => name) : [];
            return (
              <li key={van.id} className={`${panel} flex flex-col p-4 ${state === 'retired' ? 'opacity-60' : ''}`}>
                <div className="flex items-start justify-between gap-3">
                  <h2 className="min-w-0 text-[15px] font-semibold text-white">
                    {typeName(van.vehicle_type)} <span className="ee-mono break-words">{van.coaster_number}</span>
                    <span className="whitespace-nowrap text-[13px] font-normal text-zinc-400"> · {seats} seats</span>
                  </h2>
                  <Pill tone={status.tone}>{status.text}</Pill>
                </div>

                <div className="mt-3.5 flex items-baseline justify-between text-[13px] text-zinc-300">
                  <span>
                    <span className="ee-mono">
                      {riders}/{seats}
                    </span>{' '}
                    seats filled today
                  </span>
                  <span className={`ee-mono text-xs ${riders > seats ? 'font-semibold text-red-300' : 'text-emerald-300'}`}>{riders > seats ? `${riders - seats} too many` : riders ? `${share}%` : ''}</span>
                </div>
                <div aria-hidden="true" className="mt-2 h-1.5 overflow-hidden rounded-full bg-zinc-800">
                  <div className={`h-full rounded-full ${riders > seats ? 'bg-red-400' : state === 'maintenance' ? 'bg-amber-400' : 'bg-emerald-500'}`} style={{ width: `${state === 'maintenance' ? 100 : Math.min(share, 100)}%` }} />
                </div>

                <p className="mt-3.5 flex min-h-7 items-center gap-2.5 text-[13px] text-zinc-200">
                  {driver ? (
                    <>
                      <span aria-hidden="true" className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-zinc-800 text-[11px] font-semibold text-yellow-200">
                        {driver.full_name.split(/\s+/).slice(0, 2).map((part) => part[0]).join('')}
                      </span>
                      <span className="min-w-0 truncate">
                        {driver.full_name}
                        {usual && <span className="text-zinc-400"> (usual)</span>}
                        {driver.phone && (
                          <>
                            {' · '}
                            <a href={`tel:${driver.phone}`} className="ee-mono text-xs text-zinc-300 hover:text-white">
                              {driver.phone}
                            </a>
                          </>
                        )}
                      </span>
                    </>
                  ) : (
                    <span className="text-zinc-400">No driver set</span>
                  )}
                </p>
                <div className="mt-2.5 flex items-center justify-between gap-3 text-[13px]">
                  <span className={`min-w-0 ${route ? 'text-zinc-200' : 'text-zinc-400'}`}>{route ?? 'No route set'}</span>
                  {check ? (
                    <span className={`shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-medium ${check.all_ok ? 'border-emerald-400/30 bg-emerald-500/10 text-emerald-200' : 'border-amber-400/40 bg-amber-400/10 text-amber-200'}`}>
                      {check.all_ok ? 'All 5 OK ✓' : bad.length === 1 ? `${bad[0]}: not OK` : `${bad.length || 'Some'} not OK`}
                    </span>
                  ) : (
                    checks !== null && riders > 0 && <span className="shrink-0 rounded-full border border-zinc-700 px-2.5 py-0.5 text-xs text-zinc-400">Not checked yet</span>
                  )}
                </div>
                {standby && (
                  <p className="mt-1.5 flex items-center gap-1.5 text-xs text-zinc-400">
                    <Icon name="pin" size={13} className="shrink-0 text-yellow-300/80" />
                    <span className="truncate">Standby: <span className="text-zinc-200">{standby}</span></span>
                  </p>
                )}

                <div className="mt-auto pt-3.5">
                  <div className="flex flex-wrap gap-2 border-t border-zinc-800 pt-3.5">
                    {(board.homeRoutes.length > 0 || board.sectors.length > 0) && (
                      <div className="grid w-full grid-cols-2 gap-2">
                        {board.homeRoutes.length > 0 && (
                          <label className="min-w-0 text-xs text-zinc-400">
                            Home route
                            <select aria-label={`${van.coaster_number} home route`} value={van.home_route_id ?? ''} onChange={(event) => void handleUpdateVehicle(van, { home_route_id: event.target.value || null })} className={`${small} mt-1 w-full`}>
                              <option value="">None (spare)</option>
                              {board.homeRoutes.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                            </select>
                          </label>
                        )}
                        {board.sectors.length > 0 && (
                          <label className="min-w-0 text-xs text-zinc-400">
                            Goes to
                            <select aria-label={`${van.coaster_number} sector`} value={van.sector_id ?? ''} onChange={(event) => void handleUpdateVehicle(van, { sector_id: event.target.value || null })} className={`${small} mt-1 w-full`}>
                              <option value="">Any sector</option>
                              {board.sectors.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                            </select>
                          </label>
                        )}
                        <label className="col-span-2 min-w-0 text-xs text-zinc-400">
                          Standby location
                          <select aria-label={`${van.coaster_number} standby location`} value={standbyValueOf(van)} onChange={(event) => changeStandby(van, event.target.value)} className={`${small} mt-1 w-full`}>
                            <option value="">Default (home route / driver standby)</option>
                            {board.homeRoutes.length > 0 && (
                              <optgroup label="Home routes">
                                {board.homeRoutes.map((item) => <option key={item.id} value={`route:${item.id}`}>{item.name}</option>)}
                              </optgroup>
                            )}
                            {board.sectors.length > 0 && (
                              <optgroup label="Campus sectors">
                                {board.sectors.map((item) => <option key={item.id} value={`sector:${item.id}`}>{item.name}</option>)}
                              </optgroup>
                            )}
                          </select>
                        </label>
                      </div>
                    )}
                    <select aria-label={`${van.coaster_number} usual route`} value={van.default_route_id ?? ''} onChange={(event) => void handleUpdateVehicle(van, { default_route_id: event.target.value || null })} className={`${small} flex-1 basis-32`}>
                      <option value="">No usual route</option>
                      {routes.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name}
                        </option>
                      ))}
                    </select>
                    <select aria-label={`${van.coaster_number} maintenance status`} value={state} onChange={(event) => void handleUpdateVehicle(van, { maintenance_status: event.target.value })} className={small}>
                      <option value="active">Active</option>
                      <option value="maintenance">In maintenance</option>
                      <option value="retired">Retired</option>
                    </select>
                    <button type="button" aria-expanded={editing === van.id} aria-label={`Edit ${van.coaster_number} type and seats`} onClick={() => setEditing(editing === van.id ? null : van.id)} className={`${small} px-3 font-medium hover:border-zinc-500`}>
                      Edit
                    </button>
                  </div>
                  {editing === van.id && (
                    <div className="ee-enter mt-2 grid grid-cols-2 gap-2">
                      <label className="text-xs text-zinc-400">
                        Type
                        <select aria-label={`${van.coaster_number} vehicle type`} value={van.vehicle_type ?? 'van'} onChange={(event) => void handleUpdateVehicle(van, { vehicle_type: event.target.value })} className={`${small} mt-1 w-full`}>
                          {TYPES.map(([key, name]) => (
                            <option key={key} value={key}>
                              {name}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="text-xs text-zinc-400">
                        Seats
                        <input
                          aria-label={`${van.coaster_number} seat capacity`}
                          type="number"
                          min="1"
                          defaultValue={seats}
                          onBlur={(event) => {
                            const value = Math.max(1, Math.round(Number(event.target.value) || 1));
                            if (value !== seats) void handleUpdateVehicle(van, { seat_capacity: value });
                          }}
                          className={`${small} mt-1 w-full`}
                        />
                      </label>
                      <label className="col-span-2 text-xs text-zinc-400">
                        Standby spot note (optional)
                        <input
                          aria-label={`${van.coaster_number} standby spot`}
                          type="text"
                          maxLength={120}
                          defaultValue={van.standby_label ?? ''}
                          placeholder="e.g. Barrier 2 parking, E-9 gate"
                          onBlur={(event) => {
                            const next = event.target.value.trim() || null;
                            if (next !== (van.standby_label ?? null)) void handleUpdateVehicle(van, { standby_label: next });
                          }}
                          className={`${small} mt-1 w-full`}
                        />
                      </label>
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div></EditArea>
  );
}
