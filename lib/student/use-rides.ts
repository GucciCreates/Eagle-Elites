'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getPakistanDate, getPakistanTime, weekStartOf } from '@/lib/date/pakistan';
import { looksOffline, NO_CONNECTION } from '@/lib/offline';
import { parseRideSettings, weekdayNumber, type Choice, type Now, type RideData, type RideTime } from '@/lib/rides';
import { stopLabel } from '@/lib/stops';
import { isMissingSchema } from '@/lib/supabase/missing-schema';
import { everyWhileVisible } from '@/lib/visible-interval';

export type HomeStop = { id: string; name: string; area: string | null };
type StopRow = { id: string; name: string; subsector?: string | null; area?: string | null; home_route_id?: string | null };
type TimeRow = { id: string; plan_id?: string | null; kind: RideTime['kind']; ride_time: string; closes_at?: string | null; active: boolean; ride_time_stops: { stop_time: string; pickup_points: StopRow | null }[] };
type VanRow = { ride_date: string; ride_time_id: string; van: string; van_type: string | null; driver: string | null; phone: string | null; road: string | null; late_minutes: number; note?: string | null };
type GateRow = { ride_time_id: string; university: string; leaves_at: string };
type RideRow = { arrival_id: string | null; stop_id: string | null; departure_id: string | null };

const readNow = (): Now => ({ date: getPakistanDate(), time: getPakistanTime() });
const choiceOf = (row: RideRow): Choice => ({ arrival: row.arrival_id, stop: row.stop_id, departure: row.departure_id });
const toStop = (row: StopRow): HomeStop => ({ id: row.id, name: stopLabel(row), area: row.area?.trim() || row.home_route_id || null });

/** When it leaves this student's own university, and whether it is for them at all. */
function ownTime(row: TimeRow, gates: GateRow[], university: string | null) {
  const own = gates.find((gate) => gate.university === university);
  return { time: (own?.leaves_at ?? row.ride_time).slice(0, 5), mine: gates.length === 0 || own !== undefined };
}

/** Refused by a rule in the database: its words are written for the student. Anything else isn't. */
function saveError(error: { code?: string; message: string }) {
  if (looksOffline(error.message)) return NO_CONNECTION;
  return error.code === '23514' || error.code === '42501' ? error.message : 'Could not save. Please try again.';
}

/** The changed days with this one in it, the way the database keeps them (save_ride): the same as usual is not a change. */
function withDay({ days, week }: RideData, date: string, choice: Choice) {
  const usual = week.get(weekdayNumber(date));
  const next = new Map(days);
  if (usual && usual.arrival === choice.arrival && usual.stop === choice.stop && usual.departure === choice.departure) next.delete(date);
  else next.set(date, choice);
  return next;
}

/**
 * The office's times, this student's choices, and the clock the deadlines go by.
 * Nothing is loaded until `ready`: before the login is checked, the answers could be empty.
 */
export function useRides(supabase: SupabaseClient, studentId: string, homeStopId: string | null, university: string | null, ready: boolean) {
  const [data, setData] = useState<RideData | null>(null);
  const [home, setHome] = useState<HomeStop | null>(null);
  const [at, setAt] = useState<Now | null>(null);
  const [failed, setFailed] = useState(false);
  const [now, setNow] = useState(readNow);

  // Counts what was asked and saved. An answer to an older question would put back what was just changed.
  const turn = useRef(0);

  const reload = useCallback(async () => {
    const mine = ++turn.current;
    const from = weekStartOf(getPakistanDate());
    const [times, week, days, holidays, settings, stop, vans, cancelled, gates, planDays] = await Promise.all([
      supabase.from('ride_times').select('*, ride_time_stops(stop_time, pickup_points(*))').order('ride_time'),
      supabase.from('weekly_rides').select('weekday, arrival_id, stop_id, departure_id').eq('student_id', studentId),
      supabase.from('day_rides').select('ride_date, arrival_id, stop_id, departure_id').eq('student_id', studentId).gte('ride_date', from),
      supabase.from('holidays').select('date, reason').gte('date', from),
      supabase.from('app_settings').select('value').eq('key', 'rides').maybeSingle(),
      homeStopId ? supabase.from('pickup_points').select('*').eq('id', homeStopId).maybeSingle() : null,
      supabase.rpc('my_vans'),
      supabase.from('cancelled_rides').select('ride_date, ride_time_id, moved_to').gte('ride_date', from),
      supabase.from('departure_universities').select('ride_time_id, university, leaves_at'),
      supabase.from('plan_days').select('ride_date, ride_plans(id, name)').gte('ride_date', from),
    ]);
    if (mine !== turn.current) return;
    setNow(readNow());
    // Before the database update there are no times yet, the same as when the office hasn't added any.
    const missing = [times, week, days].some((result) => isMissingSchema(result.error));
    // Vans came with a later update (20270106000000_vans.sql); before it nobody has one.
    if ([vans, cancelled, gates, planDays].some((result) => result.error && !isMissingSchema(result.error))) return setFailed(true);
    if (!missing && [times, week, days, holidays, settings].some((result) => result.error)) return setFailed(true);
    setFailed(false);
    setAt(readNow());
    setHome(stop?.data ? toStop(stop.data as StopRow) : null);
    setData({
      settings: parseRideSettings(settings.data?.value),
      times: ((times.data ?? []) as unknown as TimeRow[]).map((row) => ({
        ...ownTime(row, ((gates.data ?? []) as GateRow[]).filter((gate) => gate.ride_time_id === row.id), university),
        id: row.id,
        kind: row.kind,
        plan: row.plan_id ?? null,
        active: row.active,
        closes: row.closes_at?.slice(0, 5) ?? null,
        stops: row.ride_time_stops
          .flatMap((item) => (item.pickup_points ? [{ ...toStop(item.pickup_points), time: item.stop_time.slice(0, 5) }] : []))
          .sort((a, b) => a.time.localeCompare(b.time)),
      })).sort((a, b) => a.time.localeCompare(b.time)),
      week: new Map(((week.data ?? []) as (RideRow & { weekday: number })[]).map((row) => [row.weekday, choiceOf(row)])),
      days: new Map(((days.data ?? []) as (RideRow & { ride_date: string })[]).map((row) => [row.ride_date, choiceOf(row)])),
      holidays: new Map(((holidays.data ?? []) as { date: string; reason: string | null }[]).map((row) => [row.date, row.reason || 'Holiday'])),
      moved: new Map(((cancelled.data ?? []) as { ride_date: string; ride_time_id: string; moved_to: string }[]).map((row) => [`${row.ride_date}|${row.ride_time_id}`, row.moved_to])),
      vans: new Map(((vans.data ?? []) as VanRow[]).map((row) => [`${row.ride_date}|${row.ride_time_id}`, { number: row.van, type: row.van_type || 'Van', driver: row.driver, phone: row.phone, road: row.road, late: row.late_minutes, note: row.note ?? null }])),
      plans: new Map(((planDays.data ?? []) as unknown as { ride_date: string; ride_plans: { id: string; name: string } | null }[]).flatMap((row) => (row.ride_plans ? [[row.ride_date, row.ride_plans]] : []))),
    });
  }, [homeStopId, studentId, supabase, university]);

  useEffect(() => {
    // A deadline can pass while the page is open.
    const clock = window.setInterval(() => setNow(readNow()), 15_000);
    return () => window.clearInterval(clock);
  }, []);

  useEffect(() => {
    if (!ready) return;
    const first = window.setTimeout(() => void reload(), 0);
    const again = everyWhileVisible(() => void reload(), 120_000);
    return () => {
      window.clearTimeout(first);
      again();
    };
  }, [ready, reload]);

  /** One day, or that weekday from now on. Gives back what went wrong, or null. */
  const save = useCallback(
    async (date: string, every: boolean, choice: Choice) => {
      const { error } = await supabase.rpc('save_ride', { p_date: date, p_every: every, p_arrival: choice.arrival, p_stop: choice.stop, p_departure: choice.departure });
      if (error && looksOffline(error.message)) return NO_CONNECTION;
      if (error || every) {
        await reload();
        return error ? saveError(error) : null;
      }
      // Saved, so it shows at once. The full lists follow by themselves.
      setData((old) => old && { ...old, days: withDay(old, date, choice) });
      void reload();
      return null;
    },
    [reload, supabase],
  );

  const saveWeek = useCallback(
    async (week: Map<number, Choice>) => {
      const { error } = await supabase.rpc('save_ride_week', { p_days: [...week].map(([day, choice]) => ({ day, ...choice })) });
      if (error) return saveError(error);
      await reload();
      return null;
    },
    [reload, supabase],
  );

  return { data, home, /** When `data` was loaded. */ at, failed, now, reload, save, saveWeek };
}
