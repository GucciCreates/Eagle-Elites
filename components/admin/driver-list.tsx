'use client';

import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Coaster, Driver } from './dashboard-types';
import { Pill } from './kit';
import { ghostBtn, input, label, primaryBtn } from './ui';
import { standbyText } from '@/lib/board/standby';
import { failText } from '@/lib/offline';
import { useToaster } from '@/components/ui/toast';

/** Drivers & vans › Drivers: each driver login, with their phone and usual van changed in place. */
export function DriverList({
  supabase,
  drivers,
  coasters,
  tripsFor,
  canEdit,
  onToggle,
  onSaved,
}: {
  supabase: SupabaseClient;
  drivers: Driver[];
  coasters: Coaster[];
  tripsFor: (driverId: string) => number;
  canEdit: boolean;
  onToggle: (driver: Driver) => void;
  onSaved: (driver: Driver) => void;
}) {
  const say = useToaster();
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState({ phone: '', vehicle: '', standby: '', standbyLabel: '' });
  const [board, setBoard] = useState<{ homeRoutes: { id: string; name: string }[]; sectors: { id: string; name: string }[] }>({ homeRoutes: [], sectors: [] });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    void Promise.all([
      supabase.from('home_routes').select('id, name').eq('active', true).order('name'),
      supabase.from('sectors').select('id, name').eq('active', true).order('sort_order'),
    ]).then(([homeRoutes, sectors]) => {
      if (!homeRoutes.error && !sectors.error) setBoard({ homeRoutes: homeRoutes.data ?? [], sectors: sectors.data ?? [] });
    });
  }, [supabase]);

  const placeNames = {
    homeRoute: (id: string) => board.homeRoutes.find((item) => item.id === id)?.name,
    sector: (id: string) => board.sectors.find((item) => item.id === id)?.name,
  };

  const open = (driver: Driver) => {
    setEditing(driver.id);
    setDraft({
      phone: driver.phone ?? '',
      vehicle: driver.usual_vehicle_id ?? '',
      standby: driver.standby_home_route_id ? `route:${driver.standby_home_route_id}` : driver.standby_sector_id ? `sector:${driver.standby_sector_id}` : '',
      standbyLabel: driver.standby_label ?? '',
    });
    setError('');
  };

  const save = async (driver: Driver) => {
    const phone = draft.phone.trim();
    if (phone && !/^[+\d][\d\s-]{6,19}$/.test(phone)) return setError('Type a phone number like 0300 1234567.');
    setSaving(true);
    const standby_home_route_id = draft.standby.startsWith('route:') ? draft.standby.slice(6) : null;
    const standby_sector_id = draft.standby.startsWith('sector:') ? draft.standby.slice(7) : null;
    const standby_label = draft.standbyLabel.trim() || null;
    const changes = { phone: phone || null, usual_vehicle_id: draft.vehicle || null, standby_home_route_id, standby_sector_id, standby_label };
    let { data, error: saveError } = await supabase.from('drivers').update(changes).eq('id', driver.id).select('id');
    // Fallback if standby migration hasn't been applied yet and standby wasn't touched.
    if (saveError && /standby_/i.test(saveError.message) && !standby_home_route_id && !standby_sector_id && !standby_label) {
      ({ data, error: saveError } = await supabase.from('drivers').update({ phone: phone || null, usual_vehicle_id: draft.vehicle || null }).eq('id', driver.id).select('id'));
    }
    setSaving(false);
    if (saveError || !data?.length) return setError(saveError ? failText('Couldn’t save', saveError.message) : 'Your role can’t change drivers.');
    onSaved({ ...driver, ...changes });
    setEditing(null);
    say('ok', `${driver.full_name} saved`);
  };

  if (drivers.length === 0)
    return <p className="rounded-xl border border-dashed border-zinc-700 px-4 py-8 text-center text-sm text-zinc-400">No driver accounts yet. Create an account to assign trips and enable driver attendance.</p>;

  return (
    <ul className="space-y-2">
      {drivers.map((driver) => {
        const trips = tripsFor(driver.id);
        const vehicle = coasters.find((item) => item.id === driver.usual_vehicle_id);
        const standby = standbyText(
          { homeRouteId: driver.standby_home_route_id, sectorId: driver.standby_sector_id, label: driver.standby_label },
          placeNames,
        );
        return (
          <li key={driver.id} className="rounded-xl border border-zinc-800 bg-zinc-950/60 px-4 py-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="font-medium text-white">{driver.full_name}</p>
                <p className="text-xs text-zinc-400">
                  {driver.email || 'No email yet, so no sign-in'}
                  {driver.phone ? ` · ${driver.phone}` : ''}
                  {driver.cnic ? ` · CNIC ${driver.cnic}` : ''}
                </p>
                <p className="mt-1 text-xs text-zinc-500">
                  Usual vehicle: {vehicle?.coaster_number ?? 'Not set'}
                  {standby ? ` · Standby: ${standby}` : ''}
                  {' · '}{trips} completed trip{trips === 1 ? '' : 's'} this month
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Pill tone={driver.active ? 'good' : 'muted'}>{driver.active ? 'Active' : 'Inactive'}</Pill>
                {canEdit && editing !== driver.id && (
                  <button type="button" aria-label={`Edit ${driver.full_name}`} onClick={() => open(driver)} className="rounded-lg border border-zinc-700 px-3 py-2 text-xs font-semibold text-zinc-300 hover:bg-zinc-800">
                    Edit
                  </button>
                )}
                {canEdit && (
                  <button type="button" aria-label={`${driver.active ? 'Deactivate' : 'Activate'} ${driver.full_name}`} onClick={() => onToggle(driver)} className="rounded-lg border border-zinc-700 px-3 py-2 text-xs font-semibold text-zinc-300 hover:bg-zinc-800">
                    {driver.active ? 'Deactivate' : 'Activate'}
                  </button>
                )}
              </div>
            </div>
            {editing === driver.id && (
              <form
                aria-label={`Change ${driver.full_name}`}
                onSubmit={(event) => {
                  event.preventDefault();
                  void save(driver);
                }}
                className="mt-3 grid gap-3 border-t border-zinc-800 pt-3 sm:grid-cols-2"
              >
                <div>
                  <label className={label} htmlFor={`driver-phone-${driver.id}`}>
                    Phone
                  </label>
                  <input id={`driver-phone-${driver.id}`} type="tel" value={draft.phone} onChange={(event) => setDraft({ ...draft, phone: event.target.value })} placeholder="0300 1234567" className={input} />
                </div>
                <div>
                  <label className={label} htmlFor={`driver-van-${driver.id}`}>
                    Usual vehicle
                  </label>
                  <select id={`driver-van-${driver.id}`} value={draft.vehicle} onChange={(event) => setDraft({ ...draft, vehicle: event.target.value })} className={input}>
                    <option value="">Not set</option>
                    {coasters.map((van) => (
                      <option key={van.id} value={van.id}>
                        {van.coaster_number} · {van.vehicle_type ?? 'van'}
                      </option>
                    ))}
                  </select>
                </div>
                {(board.homeRoutes.length > 0 || board.sectors.length > 0) && (
                  <div>
                    <label className={label} htmlFor={`driver-standby-${driver.id}`}>
                      Standby location
                    </label>
                    <select id={`driver-standby-${driver.id}`} value={draft.standby} onChange={(event) => setDraft({ ...draft, standby: event.target.value })} className={input}>
                      <option value="">Not set</option>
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
                  </div>
                )}
                <div>
                  <label className={label} htmlFor={`driver-standby-note-${driver.id}`}>
                    Standby spot note
                  </label>
                  <input id={`driver-standby-note-${driver.id}`} type="text" maxLength={120} value={draft.standbyLabel} onChange={(event) => setDraft({ ...draft, standbyLabel: event.target.value })} placeholder="e.g. Barrier 2, Taxila Chowk" className={input} />
                </div>
                {error && (
                  <p role="alert" className="text-sm text-red-300 sm:col-span-2">
                    {error}
                  </p>
                )}
                <div className="flex gap-2 sm:col-span-2">
                  <button type="submit" disabled={saving} className={primaryBtn}>
                    {saving ? 'Saving…' : 'Save'}
                  </button>
                  <button type="button" onClick={() => setEditing(null)} className={ghostBtn}>
                    Cancel
                  </button>
                </div>
              </form>
            )}
          </li>
        );
      })}
    </ul>
  );
}
