'use client';

import { EditArea } from './kit';
import { useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { getPakistanDate } from '@/lib/date/pakistan';
import { shortDate } from '@/components/admin/kit';
import { useToaster } from '@/components/ui/toast';
import { failText } from '@/lib/offline';
import { fetchDepartureSlots } from '@/lib/admin/queries';
import type { Student, DepartureSelection, DepartureGroup, DepartureSlot, SlotDraft } from '@/components/admin/dashboard-types';

/** Admin › Trips › Departures: university groups and the return times riders can pick each day. */
export default function DeparturesTab({ canEdit = true, students, departureSelections, departureGroups, departureSlots, departureStatusError, slotDate, setSlotDate, selectedDepartureIds, setDepartureGroups, setDepartureSlots, slotsLoadedFrom, setSlotsLoadedFrom, logAdminActivity }: { canEdit?: boolean; students: Student[]; departureSelections: DepartureSelection[]; departureGroups: DepartureGroup[]; departureSlots: DepartureSlot[]; departureStatusError: string; slotDate: string; setSlotDate: (date: string) => void; selectedDepartureIds: string[]; setDepartureGroups: React.Dispatch<React.SetStateAction<DepartureGroup[]>>; setDepartureSlots: React.Dispatch<React.SetStateAction<DepartureSlot[]>>; slotsLoadedFrom: string; setSlotsLoadedFrom: (date: string) => void; logAdminActivity: (action: string, details: Record<string, unknown>) => Promise<void> }) {
  const [supabase] = useState(() => createClient());
  const say = useToaster();

  const [selectedGroupId, setSelectedGroupId] = useState('');

  const [slotInputs, setSlotInputs] = useState<Record<number, SlotDraft>>({
    1: {
      slot_number: 1,
      pickup_time: '',
      departure_time: '',
      notes: '',
      status: 'available',
    },
    2: {
      slot_number: 2,
      pickup_time: '',
      departure_time: '',
      notes: '',
      status: 'available',
    },
    3: {
      slot_number: 3,
      pickup_time: '',
      departure_time: '',
      notes: '',
      status: 'available',
    },
    4: {
      slot_number: 4,
      pickup_time: '',
      departure_time: '',
      notes: '',
      status: 'available',
    },
    5: {
      slot_number: 5,
      pickup_time: '',
      departure_time: '',
      notes: '',
      status: 'available',
    },
  });

  const [savingSlots, setSavingSlots] = useState(false);
  const [slotsSuccess, setSlotsSuccess] = useState(false);

  const [newGroup, setNewGroup] = useState({
    university: '',
    department: '',
    description: '',
  });

  const [addingGroup, setAddingGroup] = useState(false);
  const [groupSuccess, setGroupSuccess] = useState(false);

  const todaySlotGroups = new Set(
    departureSlots
      .filter((slot) => slot.slot_date === getPakistanDate())
      .map((slot) => slot.group_id),
  );

  const studentsWithoutDepartureSelection = students.filter(
    (student) =>
      student.departure_group_id &&
      todaySlotGroups.has(student.departure_group_id) &&
      !selectedDepartureIds.includes(student.id),
  );

  const handleAddDepartureGroup = async () => {
    if (!newGroup.university || !newGroup.department) return;
    setAddingGroup(true);

    const { data, error } = await supabase
      .from('departure_groups')
      .insert({
        university: newGroup.university,
        department: newGroup.department,
        description: newGroup.description,
        active: true,
      })
      .select()
      .single();

    if (!error && data) {
      setDepartureGroups((prev) => [data as DepartureGroup, ...prev]);
      setSelectedGroupId(data.id);
      setNewGroup({ university: '', department: '', description: '' });
      setGroupSuccess(true);
      setTimeout(() => setGroupSuccess(false), 3000);
    }

    setAddingGroup(false);
  };

  const handleSaveDepartureSlots = async () => {
    if (!selectedGroupId || !slotDate) return;
    setSavingSlots(true);

    const entries = Array.from({ length: 5 }, (_, index) => index + 1)
      .map((slotNumber) => slotInputs[slotNumber])
      .filter(
        (entry) =>
          Boolean(entry?.pickup_time) ||
          Boolean(entry?.departure_time) ||
          Boolean(entry?.notes),
      )
      .map((entry) => ({
        group_id: selectedGroupId,
        slot_date: slotDate,
        slot_number: entry.slot_number,
        pickup_time: entry.pickup_time || '08:00',
        departure_time: entry.departure_time || '09:00',
        notes: entry.notes || '',
        status: entry.status || 'available',
      }));

    if (entries.length > 0) {
      const { error } = await supabase
        .from('departure_slots')
        .upsert(entries, { onConflict: 'group_id,slot_date,slot_number' });
      if (error) {
        say('error', `Could not post departure slots: ${error.message}`);
        setSavingSlots(false);
        return;
      }
    }

    const reloadFrom = slotsLoadedFrom && slotsLoadedFrom < slotDate ? slotsLoadedFrom : slotDate;
    const { data } = await fetchDepartureSlots(supabase, reloadFrom);

    if (data) {
      setDepartureSlots(data as DepartureSlot[]);
      setSlotsLoadedFrom(reloadFrom);
    }
    if (entries.length) void logAdminActivity('Posted departure slots', { group: departureGroups.find((group) => group.id === selectedGroupId)?.university, date: slotDate, count: entries.length });

    setSlotsSuccess(true);
    setTimeout(() => setSlotsSuccess(false), 3000);
    setSavingSlots(false);
  };

  const handleToggleDepartureSlotStatus = async (
    slotId: string,
    currentStatus: string,
  ) => {
    const nextStatus =
      currentStatus === 'available' ? 'unavailable' : 'available';
    const { error } = await supabase
      .from('departure_slots')
      .update({ status: nextStatus })
      .eq('id', slotId);
    if (error) return say('error', failText('Couldn’t change that time', error.message));

    setDepartureSlots((prev) =>
      prev.map((slot) =>
        slot.id === slotId ? { ...slot, status: nextStatus } : slot,
      ),
    );
  };

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-yellow-500/20 bg-zinc-900/80 p-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-yellow-300">Today · {shortDate(getPakistanDate())}</p>
            <h2 className="mt-1 text-xl font-semibold text-white">Today&apos;s departure overview</h2>
            <p className="mt-1 text-sm text-zinc-400">Vehicle planning by university, department, and departure slot.</p>
          </div>
          <span className="rounded-full bg-zinc-800 px-3 py-1 text-sm text-zinc-200">{departureSelections.length} selected students</span>
        </div>
        {departureStatusError ? <p role="alert" className="mt-4 rounded-xl border border-red-500/20 bg-red-500/[0.05] px-4 py-4 text-sm text-red-200">Couldn&apos;t load departure selections: {departureStatusError}</p> : todaySlotGroups.size === 0 ? (
          <div className="mt-4 rounded-2xl border border-dashed border-zinc-700 bg-zinc-950/50 px-5 py-8 text-center"><p className="font-medium text-zinc-200">No departures posted for today yet</p><p className="mt-1 text-sm text-zinc-500">Once slots are posted, their student lists and headcounts will appear here.</p></div>
        ) : (
          <div className="mt-4 grid gap-4 xl:grid-cols-2">
            {departureGroups.filter((group) => todaySlotGroups.has(group.id)).map((group) => {
              const slots = departureSlots.filter((slot) => slot.slot_date === getPakistanDate() && slot.group_id === group.id).sort((a, b) => a.slot_number - b.slot_number);
              return <div key={group.id} className="rounded-2xl border border-zinc-800 bg-zinc-950/60 p-4">
                <div className="mb-3 flex items-start justify-between gap-3"><div><h3 className="font-semibold text-white">{group.university}</h3><p className="text-xs text-zinc-500">{group.department}</p></div><span className="text-xs text-zinc-400">{slots.reduce((total, slot) => total + departureSelections.filter((selection) => selection.slot_id === slot.id).length, 0)} students</span></div>
                <div className="space-y-3">{slots.map((slot) => {
                  const slotSelections = departureSelections.filter((selection) => selection.slot_id === slot.id);
                  return <div key={slot.id} className="rounded-xl border border-zinc-800 px-3 py-3"><div className="flex items-center justify-between gap-3"><p className="font-medium text-zinc-100">Slot {slot.slot_number} <span className="font-normal text-zinc-400">· depart {slot.departure_time}</span></p><span className="rounded-full bg-yellow-400/10 px-2.5 py-1 text-xs font-semibold text-yellow-200">{slotSelections.length} {slotSelections.length === 1 ? 'student' : 'students'}</span></div>{slot.notes && <p className="mt-1 text-xs text-zinc-500">{slot.notes}</p>}{slotSelections.length ? <ul className="mt-3 divide-y divide-zinc-800">{slotSelections.map((selection) => { const student = students.find((item) => item.id === selection.student_id); return <li key={selection.student_id} className="flex justify-between gap-3 py-2 text-sm"><span className="text-zinc-200">{student?.full_name ?? 'Student record unavailable'}</span><span className="shrink-0 text-xs text-zinc-500">{student?.cnic_last4 || student?.email || ''}</span></li>; })}</ul> : <p className="mt-3 text-sm text-zinc-500">No students selected this slot yet.</p>}</div>;
                })}</div>
              </div>;
            })}
          </div>
        )}
      </section>
      <section className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-yellow-300">Today · {shortDate(getPakistanDate())}</p>
            <h2 className="mt-1 text-xl font-semibold text-white">Students without a departure selection</h2>
            <p className="mt-1 text-sm text-zinc-400">Only students in groups with slots posted for today are included.</p>
          </div>
          <span className="inline-flex w-fit items-center rounded-full border border-amber-400/20 bg-amber-400/10 px-3 py-1 text-sm font-semibold text-amber-200">
            {studentsWithoutDepartureSelection.length} remaining
          </span>
        </div>
        {departureStatusError ? (
          <p role="alert" className="mt-4 rounded-xl border border-red-500/20 bg-red-500/[0.05] px-4 py-5 text-sm text-red-200">Couldn&apos;t load today&apos;s departure status: {departureStatusError}</p>
        ) : todaySlotGroups.size === 0 ? (
          <p className="mt-4 rounded-xl border border-dashed border-zinc-700 px-4 py-5 text-sm text-zinc-400">No departure slots have been posted for today yet, so students cannot make a selection.</p>
        ) : studentsWithoutDepartureSelection.length === 0 ? (
          <p className="mt-4 rounded-xl border border-emerald-500/15 bg-emerald-500/[0.04] px-4 py-5 text-sm text-emerald-200">All students in today&apos;s groups have selected a slot.</p>
        ) : (
          <div className="mt-4 max-h-[28rem] space-y-2 overflow-y-auto pr-1">
            {studentsWithoutDepartureSelection.map((student) => {
              const group = departureGroups.find((item) => item.id === student.departure_group_id);
              return (
                <div key={student.id} className="flex flex-col gap-1 rounded-xl border border-zinc-800 bg-zinc-950/70 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="truncate font-medium text-white">{student.full_name}</p>
                    <p className="truncate text-xs text-zinc-400">{student.email}</p>
                  </div>
                  <p className="shrink-0 text-xs text-zinc-500">{group ? `${group.university} · ${group.department}` : 'Departure group'}</p>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <div className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-5">
        <h2 className="mb-3 text-xl font-semibold text-white">
          Departure Groups
        </h2>

        <EditArea canEdit={canEdit}><div className="grid gap-3 md:grid-cols-[1fr_1fr_1fr_auto]">
          <input aria-label="University"
            value={newGroup.university}
            onChange={(event) =>
              setNewGroup((prev) => ({
                ...prev,
                university: event.target.value,
              }))
            }
            placeholder="University"
            className="rounded-xl border border-zinc-700 bg-zinc-800 px-4 py-3 text-white placeholder:text-zinc-600 outline-none focus:border-yellow-400"
          />
          <input aria-label="Department"
            value={newGroup.department}
            onChange={(event) =>
              setNewGroup((prev) => ({
                ...prev,
                department: event.target.value,
              }))
            }
            placeholder="Department"
            className="rounded-xl border border-zinc-700 bg-zinc-800 px-4 py-3 text-white placeholder:text-zinc-600 outline-none focus:border-yellow-400"
          />
          <input aria-label="Optional note"
            value={newGroup.description}
            onChange={(event) =>
              setNewGroup((prev) => ({
                ...prev,
                description: event.target.value,
              }))
            }
            placeholder="Optional note"
            className="rounded-xl border border-zinc-700 bg-zinc-800 px-4 py-3 text-white placeholder:text-zinc-600 outline-none focus:border-yellow-400"
          />
          <button
            type="button"
            onClick={handleAddDepartureGroup}
            disabled={addingGroup}
            className="rounded-xl bg-gradient-to-r from-[#e8bb40] via-[#f1cf6c] to-[#d39f25] px-4 py-3 text-sm font-semibold text-slate-950"
          >
            {addingGroup ? 'Adding...' : 'Add'}
          </button>
        </div></EditArea>

        {groupSuccess && (
          <div className="mt-4 rounded-xl border border-emerald-500/20 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-300">
            Departure group added.
          </div>
        )}
      </div>

      <div className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-5">
        <div className="mb-4 flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
          <div>
            <h2 className="text-xl font-semibold text-white">
              Post Departure Slots
            </h2>
            <p className="text-sm text-zinc-400">
              Assign slot times by university and department group.
            </p>
          </div>

          <div className="w-full max-w-[220px]">
            <label className="mb-1 block text-sm text-zinc-300">
              Slot Date
            </label>
            <input aria-label="Slot Date"
              type="date"
              value={slotDate}
              onChange={(event) => setSlotDate(event.target.value)}
              className="w-full rounded-xl border border-zinc-700 bg-zinc-800 px-3 py-2.5 text-sm text-white outline-none focus:border-yellow-400"
            />
          </div>
        </div>

        <div className="mb-4">
          <label className="mb-2 block text-sm text-zinc-300">
            Select Group
          </label>
          <select aria-label="Select Group"
            value={selectedGroupId}
            onChange={(event) => setSelectedGroupId(event.target.value)}
            className="w-full rounded-xl border border-zinc-700 bg-zinc-800 px-3 py-2.5 text-sm text-white outline-none focus:border-yellow-400"
          >
            <option value="">Choose a department group...</option>
            {departureGroups.map((group) => (
              <option key={group.id} value={group.id}>
                {group.university} — {group.department}
              </option>
            ))}
          </select>
        </div>

        {selectedGroupId && (
          <EditArea canEdit={canEdit}><div className="space-y-3">
            {Array.from({ length: 5 }, (_, index) => index + 1).map(
              (slotNumber) => {
                const draft = slotInputs[slotNumber] ?? {
                  slot_number: slotNumber,
                  pickup_time: '',
                  departure_time: '',
                  notes: '',
                  status: 'available',
                };

                return (
                  <div
                    key={slotNumber}
                    className="rounded-2xl border border-zinc-800 bg-zinc-950/70 p-3"
                  >
                    <div className="mb-2 flex items-center justify-between gap-3">
                      <h3 className="font-semibold text-white">
                        Slot {slotNumber}
                      </h3>
                      <select
                        aria-label={`Slot ${slotNumber} status`}
                        value={draft.status}
                        onChange={(event) =>
                          setSlotInputs((prev) => ({
                            ...prev,
                            [slotNumber]: {
                              ...draft,
                              status: event.target.value,
                            },
                          }))
                        }
                        className="rounded-lg border border-zinc-700 bg-zinc-800 px-2 py-1.5 text-xs text-white outline-none"
                      >
                        <option value="available">Available</option>
                        <option value="unavailable">Unavailable</option>
                      </select>
                    </div>

                    <div className="grid gap-3 md:grid-cols-3">
                      <input
                        aria-label={`Slot ${slotNumber} pickup time`}
                        type="time"
                        value={draft.pickup_time}
                        onChange={(event) =>
                          setSlotInputs((prev) => ({
                            ...prev,
                            [slotNumber]: {
                              ...draft,
                              pickup_time: event.target.value,
                            },
                          }))
                        }
                        className="rounded-xl border border-zinc-700 bg-zinc-800 px-3 py-2.5 text-sm text-white outline-none focus:border-yellow-400"
                      />
                      <input
                        aria-label={`Slot ${slotNumber} departure time`}
                        type="time"
                        value={draft.departure_time}
                        onChange={(event) =>
                          setSlotInputs((prev) => ({
                            ...prev,
                            [slotNumber]: {
                              ...draft,
                              departure_time: event.target.value,
                            },
                          }))
                        }
                        className="rounded-xl border border-zinc-700 bg-zinc-800 px-3 py-2.5 text-sm text-white outline-none focus:border-yellow-400"
                      />
                      <input aria-label={`Slot ${slotNumber} notes`}
                        value={draft.notes}
                        onChange={(event) =>
                          setSlotInputs((prev) => ({
                            ...prev,
                            [slotNumber]: {
                              ...draft,
                              notes: event.target.value,
                            },
                          }))
                        }
                        placeholder="Notes"
                        className="rounded-xl border border-zinc-700 bg-zinc-800 px-3 py-2.5 text-sm text-white placeholder:text-zinc-500 outline-none focus:border-yellow-400"
                      />
                    </div>
                  </div>
                );
              },
            )}

            {slotsSuccess && (
              <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-300">
                Departure slots posted for the selected date.
              </div>
            )}

            <button
              type="button"
              onClick={handleSaveDepartureSlots}
              disabled={savingSlots}
              className="rounded-xl bg-gradient-to-r from-[#e8bb40] via-[#f1cf6c] to-[#d39f25] px-5 py-3 text-sm font-semibold text-slate-950 shadow-[0_15px_30px_rgba(232,187,64,0.3)]"
            >
              {savingSlots ? 'Posting...' : 'Post Slots for This Group →'}
            </button>
          </div></EditArea>
        )}
      </div>

      {selectedGroupId && (
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-5">
          <h2 className="mb-4 text-xl font-semibold text-white">
            Posted Slots
          </h2>

          {departureSlots.filter(
            (slot) =>
              slot.group_id === selectedGroupId &&
              slot.slot_date === slotDate,
          ).length === 0 ? (
            <p className="text-zinc-400">
              No slots posted for this group yet.
            </p>
          ) : (
            <div className="space-y-3">
              {departureSlots
                .filter(
                  (slot) =>
                    slot.group_id === selectedGroupId &&
                    slot.slot_date === slotDate,
                )
                .map((slot) => (
                  <div
                    key={slot.id}
                    className="flex items-center justify-between gap-3 rounded-2xl border border-zinc-800 bg-zinc-950/70 px-4 py-3"
                  >
                    <div>
                      <p className="font-medium text-white">
                        Slot {slot.slot_number}
                      </p>
                      <p className="text-xs text-zinc-400">
                        {slot.pickup_time} → {slot.departure_time}
                      </p>
                    </div>

                    <EditArea canEdit={canEdit}><button
                      type="button"
                      onClick={() =>
                        handleToggleDepartureSlotStatus(
                          slot.id,
                          slot.status,
                        )
                      }
                      className={`rounded-full px-2 py-1 text-[10px] font-medium ${
                        slot.status === 'available'
                          ? 'bg-emerald-500/15 text-emerald-300'
                          : 'bg-red-500/15 text-red-300'
                      }`}
                    >
                      {slot.status === 'available'
                        ? 'Available'
                        : 'Hidden'}
                    </button></EditArea>
                  </div>
                ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
