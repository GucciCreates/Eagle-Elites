'use client';

import { useState } from 'react';
import Icon from '@/components/ui/icons';
import { createClient } from '@/lib/supabase/client';
import { useToaster } from '@/components/ui/toast';
import { failText } from '@/lib/offline';
import type { Route, Coaster, DailyAssignment } from '@/components/admin/dashboard-types';

const STATUS_LABEL: Record<string, string> = { active: 'Available', maintenance: 'In maintenance', retired: 'Retired' };

/** Admin › Setup › Vehicles: the fleet, each van's type, seats, usual route and repair status. */
export default function VehiclesTab({ routes, coasters, setCoasters, todayAssignments }: { routes: Route[]; coasters: Coaster[]; setCoasters: React.Dispatch<React.SetStateAction<Coaster[]>>; todayAssignments: DailyAssignment[] }) {
  const [supabase] = useState(() => createClient());
  const say = useToaster();

  const [newVehicleDetails, setNewVehicleDetails] = useState({ type: 'van', capacity: '28', routeId: '' });
  const [newVehicle, setNewVehicle] = useState('');
  const [addingVehicle, setAddingVehicle] = useState(false);

  const handleAddVehicle = async () => {
    if (!newVehicle.trim()) return;
    setAddingVehicle(true);

    const { data, error } = await supabase
      .from('coasters')
      .insert({
        coaster_number: newVehicle.trim(),
        vehicle_type: newVehicleDetails.type,
        seat_capacity: Number(newVehicleDetails.capacity) || 28,
        default_route_id: newVehicleDetails.routeId || null,
      })
      .select()
      .single();

    setAddingVehicle(false);
    if (error || !data) return say('error', failText('Couldn’t add the vehicle', error?.message));
    setCoasters((prev) => [...prev, data as Coaster]);
    setNewVehicle('');
  };

  const handleUpdateVehicle = async (vehicle: Coaster, changes: Partial<Coaster>) => {
    const { error } = await supabase.from('coasters').update(changes).eq('id', vehicle.id);
    if (error) say('error', failText(`Couldn’t update ${vehicle.coaster_number}`, error.message));
    else setCoasters((current) => current.map((item) => item.id === vehicle.id ? { ...item, ...changes } : item));
  };

  return (
    <div className="rounded-3xl border border-zinc-800 bg-zinc-900/80 p-5">
      <h2 className="mb-3 text-xl font-semibold text-white">Add a vehicle</h2>
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <input aria-label="Vehicle number"
          value={newVehicle}
          onChange={(event) => setNewVehicle(event.target.value)}
          placeholder="Number, e.g. C-01"
          className="rounded-xl border border-zinc-700 bg-zinc-800 px-4 py-3 text-white placeholder:text-zinc-600 outline-none focus:border-yellow-400"
        />
        <select aria-label="Vehicle type" value={newVehicleDetails.type} onChange={(event) => setNewVehicleDetails((value) => ({ ...value, type: event.target.value }))} className="rounded-xl border border-zinc-700 bg-zinc-800 px-3 py-3 text-sm text-white"><option value="coaster">Coaster</option><option value="hiace">Hiace</option><option value="van">Van</option><option value="bus">Bus</option><option value="other">Other</option></select>
        <input aria-label="Seat capacity" type="number" min="1" value={newVehicleDetails.capacity} onChange={(event) => setNewVehicleDetails((value) => ({ ...value, capacity: event.target.value }))} placeholder="Seat capacity" className="rounded-xl border border-zinc-700 bg-zinc-800 px-3 py-3 text-sm text-white" />
        <select aria-label="Vehicle route" value={newVehicleDetails.routeId} onChange={(event) => setNewVehicleDetails((value) => ({ ...value, routeId: event.target.value }))} className="rounded-xl border border-zinc-700 bg-zinc-800 px-3 py-3 text-sm text-white"><option value="">Usual route (optional)</option>{routes.map((route) => <option key={route.id} value={route.id}>{route.name}</option>)}</select>
        <button
          type="button"
          onClick={handleAddVehicle}
          className="col-span-2 rounded-xl lg:col-span-1 bg-gradient-to-r from-[#e8bb40] via-[#f1cf6c] to-[#d39f25] px-5 py-3 text-sm font-semibold text-slate-950"
        >
          {addingVehicle ? 'Adding...' : 'Add'}
        </button>
      </div>

      <div className="rounded-2xl border border-zinc-800 bg-zinc-950/70 p-4">
        <h2 className="mb-4 text-xl font-semibold text-white">
          All vehicles ({coasters.length})
        </h2>

        {coasters.length === 0 ? (
          <p className="text-zinc-400">No vehicles added yet</p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {coasters.map((coaster) => (
              <div
                key={coaster.id}
                className="rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-3 text-white"
              >
                <div className="flex items-center justify-between"><p className="flex items-center gap-2 font-semibold"><Icon name="bus" size={17} className="text-yellow-300" />{coaster.coaster_number}</p><span className={`rounded-full px-2 py-1 text-[10px] ${coaster.maintenance_status === 'active' || !coaster.maintenance_status ? 'bg-emerald-500/10 text-emerald-300' : 'bg-amber-500/10 text-amber-200'}`}>{STATUS_LABEL[coaster.maintenance_status ?? 'active'] ?? coaster.maintenance_status}</span></div>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <select aria-label={`${coaster.coaster_number} vehicle type`} value={coaster.vehicle_type ?? 'van'} onChange={(event) => void handleUpdateVehicle(coaster, { vehicle_type: event.target.value })} className="rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-2 text-xs text-zinc-200"><option value="coaster">Coaster</option><option value="hiace">Hiace</option><option value="van">Van</option><option value="bus">Bus</option><option value="other">Other</option></select>
                  <input aria-label={`${coaster.coaster_number} seat capacity`} type="number" min="1" value={coaster.seat_capacity ?? 28} onChange={(event) => setCoasters((current) => current.map((item) => item.id === coaster.id ? { ...item, seat_capacity: Number(event.target.value) } : item))} onBlur={(event) => void handleUpdateVehicle(coaster, { seat_capacity: Number(event.target.value) || 1 })} className="rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-2 text-xs text-zinc-200" />
                  <select aria-label={`${coaster.coaster_number} usual route`} value={coaster.default_route_id ?? ''} onChange={(event) => void handleUpdateVehicle(coaster, { default_route_id: event.target.value || null })} className="rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-2 text-xs text-zinc-200"><option value="">No usual route</option>{routes.map((route) => <option key={route.id} value={route.id}>{route.name}</option>)}</select>
                  <select aria-label={`${coaster.coaster_number} maintenance status`} value={coaster.maintenance_status ?? 'active'} onChange={(event) => void handleUpdateVehicle(coaster, { maintenance_status: event.target.value })} className="rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-2 text-xs text-zinc-200"><option value="active">Available</option><option value="maintenance">In maintenance</option><option value="retired">Retired</option></select>
                </div>
                <p className="mt-2 text-xs text-zinc-500">{coaster.seat_capacity ?? 28} seats · usual route {routes.find((route) => route.id === coaster.default_route_id)?.name ?? 'not set'}</p>
                <p className="mt-1 text-xs text-zinc-400">Today&apos;s route: {routes.find((route) => route.id === todayAssignments.find((assignment) => assignment.coaster_id === coaster.id)?.route_id)?.name ?? 'not assigned'} · {todayAssignments.filter((assignment) => assignment.coaster_id === coaster.id).length} assigned</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
