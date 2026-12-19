'use client';

import { seatingCount } from '@/lib/seating';
import { EditArea } from './kit';
import { useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { notifyWhatsApp } from '@/lib/whatsapp/client';
import { useToaster } from '@/components/ui/toast';
import { sayWhatsAppWith } from '@/components/admin/whatsapp-feedback';
import { shortDate } from '@/components/admin/kit';
import type { Student, Route, Coaster, Driver, DailyGroup, AssignmentGroup, DailyAssignment } from '@/components/admin/dashboard-types';

/** Admin › Trips › Assignments: pick each route's van and driver for a day and ask riders to confirm seats. */
export default function AssignmentsTab({ canEdit = true, students, routes, coasters, drivers, todayAssignments, assignDate, setAssignDate }: { canEdit?: boolean; students: Student[]; routes: Route[]; coasters: Coaster[]; drivers: Driver[]; todayAssignments: DailyAssignment[]; assignDate: string; setAssignDate: (date: string) => void }) {
  const [supabase] = useState(() => createClient());
  const say = useToaster();
  const sayWhatsApp = sayWhatsAppWith(say);

  const [groupAssignments, setGroupAssignments] = useState<
    Record<string, AssignmentGroup>
  >({});

  const [savingAssignment, setSavingAssignment] = useState(false);
  const [assignmentError, setAssignmentError] = useState('');
  const [assignSuccess, setAssignSuccess] = useState(false);

  const dailyGroups: DailyGroup[] = routes
    .map((route) => ({
      route_id: route.id,
      route_name: route.name,
      students: students.filter((s) => s.route_id === route.id),
    }))
    .filter((group) => group.students.length > 0);

  /** What a route's menus show: the admin's pick, or the van and driver already saved for the day. */
  const choiceFor = (routeId: string): AssignmentGroup => {
    if (groupAssignments[routeId]) return groupAssignments[routeId];
    const saved = todayAssignments.find((row) => row.route_id === routeId);
    return { coaster_id: saved?.coaster_id ?? '', driver_id: saved?.driver_id ?? '' } as AssignmentGroup;
  };

  const handleSaveAssignments = async () => {
    setSavingAssignment(true);
    setAssignmentError('');
    const inserts: Record<string, unknown>[] = [];

    for (const [routeId, assignment] of Object.entries(groupAssignments)) {
      if (!assignment.coaster_id || !assignment.driver_id) continue;
      const driver = drivers.find((item) => item.id === assignment.driver_id);
      if (!driver) continue;

      const group = dailyGroups.find((item) => item.route_id === routeId);
      if (!group) continue;

      for (const student of group.students) {
        inserts.push({
          student_id: student.id,
          route_id: group.route_id,
          coaster_id: assignment.coaster_id,
          driver_name: driver.full_name,
          driver_contact: driver.phone || '',
          driver_id: driver.id,
          assignment_date: assignDate,
          seat_confirmed: false,
        });
      }
    }

    if (inserts.length === 0) {
      setAssignmentError('Choose an active vehicle and driver account for at least one route.');
      setSavingAssignment(false);
      return;
    }
    {
      const { error } = await supabase
        .from('daily_assignments')
        .upsert(inserts, { onConflict: 'student_id,assignment_date' });

      if (error) {
        setAssignmentError(`Could not save assignments: ${error.message}`);
        setSavingAssignment(false);
        return;
      }
      // Only students whose vehicle/driver changed get a new message.
      void notifyWhatsApp({
        event: 'assignment',
        date: assignDate,
        studentIds: inserts.map((row) => String(row.student_id)),
      }).then((result) => sayWhatsApp(result));
    }

    setAssignSuccess(true);
    setTimeout(() => setAssignSuccess(false), 3000);
    setSavingAssignment(false);
  };

  const handleSeatReminder = async () => {
    const unconfirmedIds = todayAssignments.filter((item) => !item.seat_confirmed).map((item) => item.student_id);
    if (!unconfirmedIds.length) return;
    const result = await notifyWhatsApp({ event: 'announcement_students', studentIds: unconfirmedIds, title: 'Confirm your seat', message: `Please confirm your seat for your trip on ${shortDate(assignDate)}. Open the Eagles Elite student dashboard to confirm.` });
    sayWhatsApp(result);
  };

  return (
    <div className="space-y-5">
    <section className="rounded-2xl border border-yellow-500/20 bg-zinc-900/80 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-[0.16em] text-yellow-300">Seat confirmation{assignDate && ` · ${shortDate(assignDate)}`}</p><h2 className="mt-1 text-xl font-semibold text-white">{todayAssignments.filter((row) => row.seat_confirmed).length} confirmed · {todayAssignments.filter((row) => !row.seat_confirmed).length} awaiting</h2></div><EditArea canEdit={canEdit}><button type="button" disabled={!todayAssignments.some((row) => !row.seat_confirmed)} onClick={() => void handleSeatReminder()} className="rounded-xl bg-yellow-400 px-4 py-2.5 text-sm font-semibold text-zinc-950 disabled:opacity-40">Remind unconfirmed students</button></EditArea></div>
      {todayAssignments.length > 0 && <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{todayAssignments.filter((row) => !row.seat_confirmed).map((row) => <p key={row.student_id} className="rounded-xl border border-zinc-800 bg-zinc-950/70 px-3 py-2 text-sm text-zinc-300">{students.find((student) => student.id === row.student_id)?.full_name ?? 'Student'}</p>)}</div>}
      {todayAssignments.length === 0 && <p className="mt-3 text-sm text-zinc-500">Save vehicle assignments for this day to track seat confirmations.</p>}
    </section>
    <div className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-5">
      <div className="mb-5 flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <h2 className="text-xl font-semibold text-white">
            Daily Vehicle Assignments
          </h2>
          <p className="text-sm text-zinc-400">
            Assign one vehicle and driver per route group
          </p>
        </div>

        <div className="w-full max-w-[220px]">
          <label className="mb-1 block text-sm text-zinc-300">
            Assignment Date
          </label>
          <input aria-label="Assignment Date"
            type="date"
            value={assignDate}
            onChange={(event) => setAssignDate(event.target.value)}
            className="w-full rounded-xl border border-zinc-700 bg-zinc-800 px-3 py-2.5 text-sm text-white outline-none focus:border-yellow-400"
          />
        </div>
      </div>

      {dailyGroups.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-zinc-700 bg-zinc-950/60 p-8 text-center text-zinc-400">
          <p className="text-lg font-medium text-white">
            No students assigned to routes yet
          </p>
          <p className="mt-2">
            Go to Students tab and assign routes first
          </p>
        </div>
      ) : (
        <EditArea canEdit={canEdit}><div className="space-y-5">
          {dailyGroups.map((group) => (
            <div
              key={group.route_id}
              className="rounded-2xl border border-zinc-800 bg-zinc-950/70 p-4"
            >
              <div className="mb-4 flex items-center justify-between gap-3">
                <div>
                  <h3 className="text-lg font-semibold text-white">
                    {group.route_name}
                  </h3>
                  <p className="text-xs text-zinc-400">
                    {group.students.length} student{group.students.length === 1 ? '' : 's'} on this route
                    {seatingCount(group.students) && ` · ${seatingCount(group.students)}`}
                  </p>
                </div>
              </div>

              <div className="mb-4 space-y-2">
                {group.students.map((student) => (
                  <div
                    key={student.id}
                    className="rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm text-zinc-300"
                  >
                    {student.full_name}
                  </div>
                ))}
              </div>

              <div className="grid gap-3 md:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs text-zinc-400">
                    Vehicle
                  </label>
                  <select aria-label="Vehicle"
                    value={
                      choiceFor(group.route_id).coaster_id ?? ''
                    }
                    onChange={(event) =>
                      setGroupAssignments((prev) => ({
                        ...prev,
                        [group.route_id]: {
                          ...choiceFor(group.route_id),
                          coaster_id: event.target.value,
                        },
                      }))
                    }
                    className="w-full rounded-xl border border-zinc-700 bg-zinc-800 px-3 py-2.5 text-sm text-white outline-none focus:border-yellow-400"
                  >
                    <option value="">Select vehicle...</option>
                    {coasters.filter((coaster) => (coaster.maintenance_status ?? 'active') === 'active').map((coaster) => (
                      <option key={coaster.id} value={coaster.id}>
                        {coaster.coaster_number} · {coaster.vehicle_type ?? 'Vehicle'} · {coaster.seat_capacity ?? '—'} seats
                      </option>
                    ))}
                  </select>
                </div>

                <div className="md:col-span-2">
                  <label className="mb-1 block text-xs text-zinc-400">Driver account</label>
                  <select aria-label="Driver account" value={choiceFor(group.route_id).driver_id ?? ''} onChange={(event) => setGroupAssignments((prev) => ({ ...prev, [group.route_id]: { ...choiceFor(group.route_id), driver_id: event.target.value } }))} className="w-full rounded-xl border border-zinc-700 bg-zinc-800 px-3 py-2.5 text-sm text-white outline-none focus:border-yellow-400">
                    <option value="">Select driver account…</option>{drivers.filter((driver) => driver.active).map((driver) => <option key={driver.id} value={driver.id}>{driver.full_name}{driver.phone ? ` · ${driver.phone}` : ''}</option>)}
                  </select>
                </div>
              </div>
              {(() => {
                const selectedVehicle = coasters.find((item) => item.id === choiceFor(group.route_id).coaster_id);
                return selectedVehicle && selectedVehicle.seat_capacity && group.students.length > selectedVehicle.seat_capacity ? <p role="alert" className="mt-3 rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm font-medium text-red-200">Capacity warning: {group.students.length} students for {selectedVehicle.seat_capacity} seats. Choose a larger vehicle or split this route.</p> : null;
              })()}
            </div>
          ))}

          {assignmentError && <p role="alert" className="rounded-xl border border-red-500/20 bg-red-500/[0.05] px-4 py-3 text-sm text-red-200">{assignmentError}</p>}

          {assignSuccess && (
            <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-300">
              Assignments saved. All students on each route can now see
              their vehicle and driver.
            </div>
          )}

          <button
            type="button"
            onClick={handleSaveAssignments}
            className="rounded-xl bg-gradient-to-r from-[#e8bb40] via-[#f1cf6c] to-[#d39f25] px-5 py-3 text-sm font-semibold text-slate-950 shadow-[0_15px_30px_rgba(232,187,64,0.3)]"
          >
            {savingAssignment ? 'Saving...' : 'Save All Assignments →'}
          </button>
        </div></EditArea>
      )}
    </div>
    </div>
  );
}
