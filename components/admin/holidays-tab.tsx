'use client';

import { EditArea } from './kit';
import SemesterDates from './semester-dates';
import { useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { notifyWhatsApp } from '@/lib/whatsapp/client';
import { useToaster } from '@/components/ui/toast';
import { failText } from '@/lib/offline';
import { sayWhatsAppWith } from '@/components/admin/whatsapp-feedback';
import type { Holiday } from '@/components/admin/dashboard-types';

/** Admin › Setup › Holidays & semesters: days with no vans for anyone (with an optional WhatsApp notice), then each university's dates. */
export default function HolidaysTab({ canEdit = true, holidays, setHolidays, universities, riding }: { canEdit?: boolean; universities: string[]; /** Universities with active riders. */ riding: string[]; holidays: Holiday[]; setHolidays: React.Dispatch<React.SetStateAction<Holiday[]>> }) {
  const [supabase] = useState(() => createClient());
  const say = useToaster();
  const sayWhatsApp = sayWhatsAppWith(say);

  const [holidayWhatsApp, setHolidayWhatsApp] = useState(true);
  const [holidayDate, setHolidayDate] = useState('');
  const [holidayReason, setHolidayReason] = useState('');
  const [addingHoliday, setAddingHoliday] = useState(false);

  const handleAddHoliday = async () => {
    if (!holidayDate || !holidayReason) return;
    setAddingHoliday(true);

    const { data, error } = await supabase
      .from('holidays')
      .insert({ date: holidayDate, reason: holidayReason })
      .select()
      .single();
    if (error || !data) {
      // Keep what was typed so the admin can try again.
      say('error', failText('Couldn’t add the no-service day', error?.message));
      setAddingHoliday(false);
      return;
    }

    if (data) {
      setHolidays((prev) =>
        [...prev, data as Holiday].sort((a, b) => a.date.localeCompare(b.date)),
      );
      if (holidayWhatsApp) {
        void notifyWhatsApp({
          event: 'holiday',
          date: holidayDate,
          reason: holidayReason,
        }).then((result) => sayWhatsApp(result));
      }
    }

    setHolidayDate('');
    setHolidayReason('');
    setAddingHoliday(false);
  };

  const handleDeleteHoliday = async (id: string) => {
    const { error } = await supabase.from('holidays').delete().eq('id', id);
    if (error) return say('error', failText('Couldn’t remove the no-service day', error.message));
    setHolidays((prev) => prev.filter((holiday) => holiday.id !== id));
  };

  return (
    <EditArea canEdit={canEdit}><div className="space-y-6"><SemesterDates supabase={supabase} universities={universities} riding={riding} /><div className="grid grid-cols-1 gap-6 lg:grid-cols-[0.9fr_1.1fr]">
      <div className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-5">
        <h2 className="mb-4 text-xl font-semibold text-white">
          Add No-Service Day
        </h2>

        <div className="space-y-4">
          <div>
            <label className="mb-1 block text-sm text-zinc-300">
              Date
            </label>
            <input aria-label="Date"
              type="date"
              value={holidayDate}
              onChange={(event) => setHolidayDate(event.target.value)}
              className="w-full rounded-xl border border-zinc-700 bg-zinc-800 px-3 py-2.5 text-sm text-white outline-none focus:border-yellow-400"
            />
          </div>

          <div>
            <label className="mb-1 block text-sm text-zinc-300">
              Reason
            </label>
            <input aria-label="Reason"
              value={holidayReason}
              onChange={(event) => setHolidayReason(event.target.value)}
              placeholder="e.g. Eid Holiday"
              className="w-full rounded-xl border border-zinc-700 bg-zinc-800 px-3 py-2.5 text-sm text-white placeholder:text-zinc-500 outline-none focus:border-yellow-400"
            />
          </div>

          <label className="flex items-center gap-2 text-sm text-zinc-300">
            <input
              type="checkbox"
              checked={holidayWhatsApp}
              onChange={(event) =>
                setHolidayWhatsApp(event.target.checked)
              }
              className="h-4 w-4 accent-yellow-400"
            />
            Notify opted-in students on WhatsApp
          </label>

          <p className="rounded-xl border border-zinc-800 bg-zinc-950/60 px-3 py-2.5 text-xs text-zinc-400">
            Trips already planned for this day are cancelled automatically, except ones a driver has already marked.
          </p>

          <button
            type="button"
            onClick={handleAddHoliday}
            className="rounded-xl bg-gradient-to-r from-[#e8bb40] via-[#f1cf6c] to-[#d39f25] px-5 py-3 text-sm font-semibold text-slate-950"
          >
            {addingHoliday ? 'Adding...' : 'Add No-Service Day →'}
          </button>
        </div>
      </div>

      <div className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-5">
        <h2 className="mb-4 text-xl font-semibold text-white">
          Scheduled No-Service Days
        </h2>

        {holidays.length === 0 ? (
          <p className="text-zinc-400">No holidays added yet</p>
        ) : (
          <div className="space-y-3">
            {holidays.map((holiday) => (
              <div
                key={holiday.id}
                className="flex items-center justify-between gap-3 rounded-2xl border border-zinc-800 bg-zinc-950/70 px-3 py-3"
              >
                <div>
                  <p className="font-medium text-white">
                    {holiday.reason}
                  </p>
                  <p className="text-xs text-zinc-400">
                    {new Date(`${holiday.date}T00:00:00Z`).toLocaleDateString('en-PK', {
                      weekday: 'long',
                      year: 'numeric',
                      month: 'long',
                      day: 'numeric',
                      timeZone: 'UTC',
                    })}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => handleDeleteHoliday(holiday.id)}
                  className="rounded-lg border border-red-800 bg-red-950 px-3 py-1.5 text-xs text-red-300 transition hover:bg-red-900"
                >
                  Remove
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div></div></EditArea>
  );
}
