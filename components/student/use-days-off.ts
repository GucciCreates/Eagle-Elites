'use client';

import { useCallback, useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { addDays, getPakistanDate, getPakistanTime } from '@/lib/date/pakistan';
import { DEFAULT_OPERATIONS_SETTINGS, fetchOperationsSettings } from '@/lib/settings/operations';
import type { Cutoffs } from '@/lib/schedule-cutoffs';

export type SeatPause = { id: string; start_date: string; end_date: string; reason: string | null; office_hold?: 'fee' | 'start' | null };
type Result = { ok: true } | { ok: false; error: string };

const missing = (message?: string) => /does not exist|schema cache|could not find/i.test(message ?? '');
/** Database rule messages are written for students; pass those on as-is. */
const friendly = (message: string, fallback: string) =>
  /closed at|two weeks|pause|ride again|can only|already have|four months/i.test(message) ? message : fallback;

/**
 * "Not riding" days (next 14 days) and longer seat pauses, kept in one place
 * so Home's quick action and My week stay in step.
 */
export function useDaysOff(supabase: SupabaseClient, studentId: string | null, demo: boolean) {
  const [today] = useState(() => getPakistanDate());
  const [cutoff, setCutoff] = useState(DEFAULT_OPERATIONS_SETTINGS.skip_cutoff);
  const [waitMinutes, setWaitMinutes] = useState(DEFAULT_OPERATIONS_SETTINGS.wait_minutes);
  const [feeGraceDays, setFeeGraceDays] = useState(DEFAULT_OPERATIONS_SETTINGS.fee_grace_days);
  const [cleanDiscount, setCleanDiscount] = useState<number | null>(DEFAULT_OPERATIONS_SETTINGS.clean_month_discount_pkr);
  const [cutoffs, setCutoffs] = useState<Cutoffs>({
    pickup_cutoff: DEFAULT_OPERATIONS_SETTINGS.pickup_cutoff,
    return_cutoff: DEFAULT_OPERATIONS_SETTINGS.return_cutoff,
    late_return_cutoff: DEFAULT_OPERATIONS_SETTINGS.late_return_cutoff,
    late_return_from: DEFAULT_OPERATIONS_SETTINGS.late_return_from,
  });
  const [skips, setSkips] = useState<Set<string>>(new Set());
  const [pauses, setPauses] = useState<SeatPause[]>([]);
  const [skipsReady, setSkipsReady] = useState(true);
  const [pausesReady, setPausesReady] = useState(true);

  useEffect(() => {
    if (demo || !studentId) return;
    void Promise.all([
      fetchOperationsSettings(supabase),
      supabase.from('ride_skips').select('skip_date').eq('student_id', studentId).gt('skip_date', today),
      supabase.from('seat_pauses').select('id, start_date, end_date, reason, office_hold').eq('student_id', studentId).gte('end_date', today).order('start_date'),
    ]).then(([settings, skipRes, pauseRes]) => {
      if (settings) {
        setCutoff(settings.skip_cutoff);
        setWaitMinutes(settings.wait_minutes);
        setFeeGraceDays(settings.fee_grace_days);
        setCleanDiscount(settings.clean_month_discount_pkr);
        setCutoffs({
          pickup_cutoff: settings.pickup_cutoff,
          return_cutoff: settings.return_cutoff,
          late_return_cutoff: settings.late_return_cutoff,
          late_return_from: settings.late_return_from,
        });
      }
      if (skipRes.error) setSkipsReady(false);
      else setSkips(new Set((skipRes.data ?? []).map((row) => row.skip_date as string)));
      if (pauseRes.error) setPausesReady(false);
      else setPauses((pauseRes.data ?? []) as SeatPause[]);
    });
  }, [demo, studentId, supabase, today]);

  /** Tomorrow can't change once today's cutoff has passed. */
  const earliest = addDays(today, getPakistanTime() >= cutoff ? 2 : 1);
  const pausedOn = useCallback(
    (date: string) => pauses.find((pause) => pause.start_date <= date && pause.end_date >= date) ?? null,
    [pauses],
  );

  const toggleSkip = async (date: string): Promise<Result> => {
    if (!studentId) return { ok: false, error: 'Please sign in again.' };
    const skipping = !skips.has(date);
    if (!demo) {
      const { error } = skipping
        ? await supabase.from('ride_skips').insert({ student_id: studentId, skip_date: date })
        : await supabase.from('ride_skips').delete().eq('student_id', studentId).eq('skip_date', date);
      if (error) return { ok: false, error: friendly(error.message, 'Could not save. Check your connection and try again.') };
    }
    setSkips((current) => {
      const next = new Set(current);
      if (skipping) next.add(date);
      else next.delete(date);
      return next;
    });
    return { ok: true };
  };

  const addPause = async (start: string, end: string, reason: string): Promise<Result> => {
    if (!studentId) return { ok: false, error: 'Please sign in again.' };
    const row = { student_id: studentId, start_date: start, end_date: end, reason: reason.trim() || null };
    if (demo) {
      setPauses((list) => [...list, { id: `demo-${Date.now()}`, ...row }].sort((a, b) => a.start_date.localeCompare(b.start_date)));
      return { ok: true };
    }
    const { data, error } = await supabase.from('seat_pauses').insert(row).select('id, start_date, end_date, reason').single();
    if (error) {
      return { ok: false, error: missing(error.message) ? 'Pausing needs a quick update on our side. Please message the office for now.' : friendly(error.message, 'Could not save the pause. Try again.') };
    }
    setPauses((list) => [...list, data as SeatPause].sort((a, b) => a.start_date.localeCompare(b.start_date)));
    return { ok: true };
  };

  /** Cancel a pause that hasn't started, or end a running one early. */
  const stopPause = async (pause: SeatPause): Promise<Result> => {
    const started = pause.start_date < earliest;
    const newEnd = addDays(earliest, -1);
    if (!demo) {
      const { error } = started
        ? await supabase.from('seat_pauses').update({ end_date: newEnd }).eq('id', pause.id)
        : await supabase.from('seat_pauses').delete().eq('id', pause.id);
      if (error) return { ok: false, error: friendly(error.message, 'Could not change the pause. Try again.') };
    }
    setPauses((list) =>
      started ? list.map((item) => (item.id === pause.id ? { ...item, end_date: newEnd } : item)) : list.filter((item) => item.id !== pause.id),
    );
    return { ok: true };
  };

  return { today, cutoff, cutoffs, waitMinutes, feeGraceDays, cleanDiscount, earliest, skips, pauses, skipsReady, pausesReady, pausedOn, toggleSkip, addPause, stopPause };
}

export type DaysOff = ReturnType<typeof useDaysOff>;
