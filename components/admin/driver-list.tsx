'use client';

import { useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Coaster, Driver } from './dashboard-types';
import { Pill } from './kit';
import { ghostBtn, input, label, primaryBtn } from './ui';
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
  const [draft, setDraft] = useState({ phone: '', vehicle: '' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const open = (driver: Driver) => {
    setEditing(driver.id);
    setDraft({ phone: driver.phone ?? '', vehicle: driver.usual_vehicle_id ?? '' });
    setError('');
  };

  const save = async (driver: Driver) => {
    const phone = draft.phone.trim();
    if (phone && !/^[+\d][\d\s-]{6,19}$/.test(phone)) return setError('Type a phone number like 0300 1234567.');
    setSaving(true);
    const changes = { phone: phone || null, usual_vehicle_id: draft.vehicle || null };
    const { data, error: saveError } = await supabase.from('drivers').update(changes).eq('id', driver.id).select('id');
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
        return (
          <li key={driver.id} className="rounded-xl border border-zinc-800 bg-zinc-950/60 px-4 py-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="font-medium text-white">{driver.full_name}</p>
                <p className="text-xs text-zinc-400">
                  {driver.email}
                  {driver.phone ? ` · ${driver.phone}` : ''}
                  {driver.cnic ? ` · CNIC ${driver.cnic}` : ''}
                </p>
                <p className="mt-1 text-xs text-zinc-500">
                  Usual vehicle: {vehicle?.coaster_number ?? 'Not set'} · {trips} completed trip{trips === 1 ? '' : 's'} this month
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
