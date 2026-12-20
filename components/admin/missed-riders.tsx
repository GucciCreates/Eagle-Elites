'use client';

import { useCallback, useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { useToaster } from '@/components/ui/toast';
import { Empty, missingTable, NeedsUpdate, Panel, Pill, shortDate } from '@/components/admin/kit';
import { ghostBtn } from '@/components/admin/ui';
import { getPakistanDate } from '@/lib/date/pakistan';
import { failText } from '@/lib/offline';
import { fetchMissedRiders, MISSED_IN_A_ROW, missedText, type MissedRider } from '@/lib/ops/riding';

/** Attendance › students who book a seat and don't come. The app asks them "Still riding?"; the office decides. */
export default function MissedRiders({ supabase, canEdit }: { supabase: SupabaseClient; canEdit: boolean }) {
  const say = useToaster();
  const [riders, setRiders] = useState<MissedRider[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  /** The student whose rides are about to be stopped, waiting for a second tap. */
  const [stopping, setStopping] = useState<string | null>(null);

  const show = useCallback(({ data, error }: Awaited<ReturnType<typeof fetchMissedRiders>>) => {
    setRiders(data);
    setProblem(error);
  }, []);
  useEffect(() => {
    void fetchMissedRiders(supabase).then(show);
  }, [show, supabase]);

  const act = async (rider: MissedRider, stop: boolean) => {
    setBusy(rider.id);
    const { data, error } = stop
      ? await supabase.rpc('cancel_rides', { p_from: getPakistanDate(), p_student: rider.id })
      : await supabase.rpc('clear_missed_flag', { p_student: rider.id });
    setBusy(null);
    setStopping(null);
    if (error) return say('error', failText(stop ? 'Couldn’t stop the rides' : 'Couldn’t clear the flag', error.message));
    say('ok', stop ? `${rider.name ?? 'Student'}: ${Number(data) || 0} booked days removed.` : `Flag cleared for ${rider.name ?? 'the student'}.`);
    show(await fetchMissedRiders(supabase));
  };

  return (
    <Panel
      id="missed-title"
      title="Booked but didn’t come"
      hint={`Last 3 weeks: missed ${MISSED_IN_A_ROW} booked days in a row, or at least half of them. The app asks these students if they still ride. Guardians are never told.`}
    >
      {problem ? (
        missingTable(problem) ? <NeedsUpdate what="This list" /> : <p role="alert" className="text-sm text-red-200">Couldn’t load this list. Please reload the page.</p>
      ) : !riders ? (
        <span role="status" aria-label="Loading" className="block h-20 animate-pulse rounded-xl bg-zinc-800/60" />
      ) : riders.length === 0 ? (
        <Empty>Everyone who booked is coming.</Empty>
      ) : (
        <ul className="space-y-2">
          {riders.map((rider) => (
            <li key={rider.id} className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-4">
              <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
                <div className="min-w-0">
                  <p className="font-medium text-white">{rider.name ?? 'Student'}</p>
                  <p className="mt-0.5 text-sm text-zinc-300">{missedText(rider)}</p>
                  <p className="mt-0.5 text-xs text-zinc-400">
                    {[rider.university, rider.last_rode ? `Last rode ${shortDate(rider.last_rode)}` : 'Has not ridden yet', rider.ahead ? `${rider.ahead} days still booked` : 'Nothing booked now'].filter(Boolean).join(' · ')}
                  </p>
                </div>
                {rider.answer ? (
                  <Pill tone={rider.answer === 'yes' ? 'info' : 'muted'}>{rider.answer === 'yes' ? 'Says still riding' : 'Says not riding'}</Pill>
                ) : (
                  rider.streak >= MISSED_IN_A_ROW && <Pill tone="warn">No answer yet</Pill>
                )}
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {rider.phone && (
                  <a href={`tel:${rider.phone}`} className={`${ghostBtn} min-h-11 px-4`}>
                    Call student
                  </a>
                )}
                {canEdit && (
                  <button type="button" disabled={busy === rider.id} onClick={() => void act(rider, false)} className={`${ghostBtn} min-h-11 px-4`}>
                    Clear the flag
                  </button>
                )}
                {canEdit &&
                  rider.ahead > 0 &&
                  (stopping === rider.id ? (
                    <>
                      <button type="button" disabled={busy === rider.id} onClick={() => void act(rider, true)} className="min-h-11 rounded-lg border border-red-500/50 bg-red-500/15 px-4 text-xs font-semibold text-red-200 disabled:opacity-50">
                        Yes, remove {rider.ahead} days
                      </button>
                      <button type="button" onClick={() => setStopping(null)} className={`${ghostBtn} min-h-11 px-4`}>
                        Keep them
                      </button>
                    </>
                  ) : (
                    <button type="button" onClick={() => setStopping(rider.id)} className={`${ghostBtn} min-h-11 px-4`}>
                      Stop their rides
                    </button>
                  ))}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
