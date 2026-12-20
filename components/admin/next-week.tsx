'use client';

import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { Empty, missingTable, NeedsUpdate, Panel, Pill, shortDate, Stat } from '@/components/admin/kit';
import { ghostBtn } from '@/components/admin/ui';
import { addDays, getPakistanDate, getPakistanTime, weekStartOf } from '@/lib/date/pakistan';
import { fetchFullRuns, fetchWeek, fullRunText, notBookedWeek, type FullRun, type WeekRider } from '@/lib/ops/riding';
import { normalizePkPhone } from '@/lib/phone';
import { DEFAULT_OPERATIONS_SETTINGS } from '@/lib/settings/operations';

/** Weekly schedule › vans booked past their seats, and students with nothing booked for the week. */
export default function NextWeek({ supabase }: { supabase: SupabaseClient }) {
  const [today] = useState(() => getPakistanDate());
  // On Monday this is still about the week that just began.
  const [week] = useState(() => notBookedWeek(today, getPakistanTime(), DEFAULT_OPERATIONS_SETTINGS.pickup_cutoff) ?? addDays(weekStartOf(today), 7));
  const [loaded, setLoaded] = useState<{ riders: WeekRider[]; full: FullRun[]; problem: string | null } | null>(null);

  useEffect(() => {
    void Promise.all([fetchWeek(supabase, week), fetchFullRuns(supabase, addDays(today, 1), addDays(today, 14))]).then(([riders, full]) =>
      setLoaded({ riders: riders.data, full: full.data, problem: riders.error ?? full.error }),
    );
  }, [supabase, today, week]);

  if (!loaded) return <span role="status" aria-label="Loading" className="block h-40 animate-pulse rounded-2xl bg-zinc-800/60" />;
  if (loaded.problem) return missingTable(loaded.problem) ? <NeedsUpdate what="Who has booked next week" /> : <p role="alert" className="text-sm text-red-200">Couldn’t load next week’s bookings. Please reload the page.</p>;

  const count = (state: WeekRider['state']) => loaded.riders.filter((rider) => rider.state === state).length;
  const empty = loaded.riders.filter((rider) => rider.state === 'empty');
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <Panel id="not-booked-title" title="Not booked yet" hint={`Week from ${shortDate(week)}. The app reminds them on Sunday evening; call whoever is left after that.`}>
        <div className="mb-4 grid grid-cols-3 gap-2.5">
          <Stat label="Booked" value={count('booked')} tone="text-emerald-300" />
          <Stat label="Not booked" value={empty.length} tone={empty.length ? 'text-amber-200' : 'text-white'} />
          <Stat label="Away" value={count('away')} />
        </div>
        {empty.length === 0 ? (
          <Empty>Everyone who is riding has booked.</Empty>
        ) : (
          <ul className="max-h-96 divide-y divide-zinc-800 overflow-y-auto">
            {empty.map((rider) => {
              const whatsapp = normalizePkPhone(rider.phone);
              return (
                <li key={rider.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="font-medium text-white">{rider.name ?? 'Student'}</p>
                    <p className="text-xs text-zinc-400">{[rider.university, rider.last_ride ? `Last booked day ${shortDate(rider.last_ride)}` : 'Never booked'].filter(Boolean).join(' · ')}</p>
                  </div>
                  <div className="flex gap-2">
                    {rider.phone && <a href={`tel:${rider.phone}`} className={`${ghostBtn} min-h-11 px-4`}>Call</a>}
                    {whatsapp && (
                      <a
                        href={`https://wa.me/${whatsapp}?text=${encodeURIComponent(`Hello ${rider.name ?? ''}, this is Eagles Elite transport. You have no rides booked for the week of ${shortDate(week)}. Please open the app and book your rides.`)}`}
                        target="_blank"
                        rel="noreferrer"
                        className={`${ghostBtn} min-h-11 px-4`}
                      >
                        WhatsApp
                      </a>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
      <Panel id="full-vans-title" title="Vans too full" hint="Next 2 weeks: more students booked than seats. Put a second van on the run, or a bigger one.">
        {loaded.full.length === 0 ? (
          <Empty>Every booked student has a seat.</Empty>
        ) : (
          <ul className="max-h-96 space-y-2 overflow-y-auto">
            {loaded.full.map((run) => (
              <li key={`${run.date}-${run.run_id}`} className="flex items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-950/60 px-4 py-3">
                <div className="min-w-0">
                  <p className="font-medium text-white">{fullRunText(run)}</p>
                  <p className="text-xs text-zinc-400">{run.name} · {shortDate(run.date)}</p>
                </div>
                <Pill tone="bad">{run.booked - run.seats} too many</Pill>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
