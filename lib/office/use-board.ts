'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { addDays, getPakistanDate, getPakistanTime } from '@/lib/date/pakistan';
import { problemText } from '@/lib/office/problem';
import { OTHER_AREA, type OfficeDay, type Plan, type Rider, type Sector, type Van } from '@/lib/office/trips';
import type { VanSetup } from '@/lib/office/van-setup';
import { isRideDay, parseRideSettings, type Kind, type Now, type RideData, type RideSettings, type RideTime } from '@/lib/rides';
import { stopLabel } from '@/lib/stops';
import { isMissingSchema } from '@/lib/supabase/missing-schema';
import { everyWhileVisible } from '@/lib/visible-interval';

type TimeRow = { id: string; kind: Kind; ride_time: string; closes_at?: string | null; plan_id?: string | null; active: boolean; ride_time_stops: { stop_time: string; pickup_points: { id: string; name: string; subsector?: string | null; area?: string | null } | null }[] };
type RiderRow = { student_id: string; full_name: string | null; phone: string | null; gender: string | null; institution: string | null; area: string | null; stop_id: string | null; ride_time_id: string; coaster_id: string | null; sent_coaster_id: string | null };
type VanRow = { id: string; coaster_number: string; vehicle_type: string | null; seat_capacity: number; maintenance_status: string };

export type Board = {
  settings: RideSettings;
  /** Every time, those no longer used included. */
  times: RideTime[];
  vans: Van[];
  plans: Plan[];
  sectors: Sector[];
  /** Van tables kept to use again. */
  setups: VanSetup[];
  /** "departure|2026-12-30" → that day. */
  days: Map<string, OfficeDay>;
  /** Why there are no rides on a date. */
  off: Map<string, string>;
};
const KINDS: Kind[] = ['departure', 'arrival'];
const readNow = (): Now => ({ date: getPakistanDate(), time: getPakistanTime() });

/** Today and tomorrow, both ways, with the vans. `missing`: the database doesn't have the van tables yet. */
export function useBoard(supabase: SupabaseClient, ready: boolean) {
  const [board, setBoard] = useState<Board | null>(null);
  const [state, setState] = useState<'ok' | 'failed' | 'missing'>('ok');
  const [now, setNow] = useState(readNow);
  /** Changes on their way to the database. */
  const [saving, setSaving] = useState(0);
  // Counts what was asked and changed. An answer to an older question would put back what was just chosen.
  const turn = useRef(0);
  const waiting = useRef(0);

  const reload = useCallback(async () => {
    const mine = ++turn.current;
    const today = getPakistanDate();
    const dates = [today, addDays(today, 1)];
    const wanted = dates.flatMap((date) => KINDS.map((kind) => ({ date, kind })));
    const [times, vans, drivers, onRoad, cancelled, settings, holidays, gates, plans, planDays, sectors, setups, todo, todoNext, ...riders] = await Promise.all([
      supabase.from('ride_times').select('*, ride_time_stops(stop_time, pickup_points(*))').order('ride_time'),
      supabase.from('coasters').select('id, coaster_number, vehicle_type, seat_capacity, maintenance_status').neq('maintenance_status', 'retired').order('coaster_number'),
      supabase.from('van_drivers').select('coaster_id, name, phone'),
      supabase.from('ride_vans').select('ride_date, ride_time_id, coaster_id, road, late_minutes, note, sent_note').in('ride_date', dates),
      supabase.from('cancelled_rides').select('ride_date, ride_time_id, moved_to').in('ride_date', dates),
      supabase.from('app_settings').select('value').eq('key', 'rides').maybeSingle(),
      supabase.from('holidays').select('date, reason').in('date', dates),
      supabase.from('departure_universities').select('ride_time_id, university, leaves_at').order('leaves_at').order('university'),
      supabase.from('ride_plans').select('id, name, next_day').eq('active', true).order('created_at'),
      supabase.from('plan_days').select('ride_date, plan_id').gte('ride_date', today).order('ride_date'),
      supabase.from('uni_sectors').select('id, name, universities').order('name'),
      supabase.from('van_setups').select('id, name, vans').order('created_at'),
      supabase.rpc('office_unpicked', { p_date: dates[0] }),
      supabase.rpc('office_unpicked', { p_date: dates[1] }),
      ...wanted.map(({ date, kind }) => supabase.rpc('office_riders', { p_date: date, p_kind: kind })),
    ]);
    if (mine !== turn.current) return;
    setNow(readNow());
    const answers = [times, vans, drivers, onRoad, cancelled, settings, holidays, gates, plans, planDays, sectors, setups, todo, todoNext, ...riders];
    if (answers.some((answer) => isMissingSchema(answer.error))) return setState('missing');
    if (answers.some((answer) => answer.error)) return setState('failed');
    setState('ok');

    const all = ((times.data ?? []) as unknown as TimeRow[]).map((row): RideTime => ({
      id: row.id,
      kind: row.kind,
      time: row.ride_time.slice(0, 5),
      closes: row.closes_at?.slice(0, 5) ?? null,
      active: row.active,
      plan: row.plan_id ?? null,
      gates: ((gates.data ?? []) as { ride_time_id: string; university: string; leaves_at: string }[]).filter((gate) => gate.ride_time_id === row.id).map((gate) => ({ university: gate.university, time: gate.leaves_at.slice(0, 5) })),
      stops: row.ride_time_stops
        .flatMap((item) => (item.pickup_points ? [{ id: item.pickup_points.id, name: stopLabel(item.pickup_points), plain: item.pickup_points.name, area: item.pickup_points.area?.trim() || null, time: item.stop_time.slice(0, 5) }] : []))
        .sort((a, b) => a.time.localeCompare(b.time)),
    }));
    const driverOf = new Map(((drivers.data ?? []) as { coaster_id: string; name: string | null; phone: string | null }[]).map((row) => [row.coaster_id, row]));
    const planned = (planDays.data ?? []) as { ride_date: string; plan_id: string }[];
    const rideSettings = parseRideSettings(settings.data?.value);
    const closed = new Map(((holidays.data ?? []) as { date: string; reason: string | null }[]).map((row) => [row.date, row.reason || 'Holiday']));
    setBoard({
      settings: rideSettings,
      times: all,
      vans: ((vans.data ?? []) as VanRow[]).map((row) => ({
        id: row.id,
        number: row.coaster_number,
        type: row.vehicle_type || 'Van',
        seats: row.seat_capacity,
        running: row.maintenance_status === 'active',
        driver: driverOf.get(row.id)?.name ?? null,
        phone: driverOf.get(row.id)?.phone ?? null,
      })),
      plans: ((plans.data ?? []) as { id: string; name: string; next_day: string | null }[]).map((plan) => ({ id: plan.id, name: plan.name, nextDay: plan.next_day ?? null, days: planned.filter((row) => row.plan_id === plan.id).map((row) => row.ride_date) })),
      sectors: (sectors.data ?? []) as Sector[],
      setups: (setups.data ?? []) as VanSetup[],
      off: new Map(dates.flatMap((date) => (isRideDay({ settings: rideSettings, holidays: closed } as RideData, date) ? [] : [[date, closed.get(date) ?? 'No rides on this day']] as [string, string][]))),
      days: new Map(wanted.map(({ date, kind }, index) => [
        `${kind}|${date}`,
        {
          kind,
          date,
          times: all,
          plan: planned.find((row) => row.ride_date === date)?.plan_id ?? null,
          unpicked: Number((date === today ? todo : todoNext).data) || 0,
          riders: ((riders[index].data ?? []) as RiderRow[]).map((row): Rider => ({
            id: row.student_id, name: row.full_name || 'No name', phone: row.phone, gender: row.gender, university: row.institution, area: row.area || OTHER_AREA, stop: row.stop_id, time: row.ride_time_id, van: row.coaster_id, sent: row.sent_coaster_id,
          })),
          onRoad: ((onRoad.data ?? []) as { ride_date: string; ride_time_id: string; coaster_id: string; road: string | null; late_minutes: number; note: string | null; sent_note: string | null }[])
            .filter((row) => row.ride_date === date)
            .map((row) => ({ time: row.ride_time_id, van: row.coaster_id, road: row.road, late: row.late_minutes, note: row.note, sentNote: row.sent_note })),
          cancelled: new Map(((cancelled.data ?? []) as { ride_date: string; ride_time_id: string; moved_to: string }[]).filter((row) => row.ride_date === date).map((row) => [row.ride_time_id, row.moved_to])),
        },
      ])),
    });
  }, [supabase]);

  useEffect(() => {
    const clock = window.setInterval(() => setNow(readNow()), 15_000);
    return () => window.clearInterval(clock);
  }, []);
  useEffect(() => {
    if (!ready) return;
    const quietly = () => {
      if (!waiting.current) void reload();
    };
    const first = window.setTimeout(quietly, 0);
    const again = everyWhileVisible(quietly, 30_000);
    return () => {
      window.clearTimeout(first);
      again();
    };
  }, [ready, reload]);

  /** Runs one change, then shows what the database now has. Gives back what went wrong, or null, and the answer. */
  const change = useCallback(
    async (run: () => PromiseLike<{ data?: unknown; error: { code?: string; message: string } | null }>): Promise<{ problem: string | null; data: unknown }> => {
      turn.current += 1;
      waiting.current += 1;
      setSaving(waiting.current);
      const { data, error } = await run();
      waiting.current -= 1;
      setSaving(waiting.current);
      if (!waiting.current) await reload();
      return error ? { problem: problemText(error), data: null } : { problem: null, data };
    },
    [reload],
  );

  /** Shown at once; the database follows. */
  const chooseVan = useCallback(
    (day: OfficeDay, time: string, students: string[], van: string | null) => {
      const key = `${day.kind}|${day.date}`;
      setBoard((old) => {
        const before = old?.days.get(key);
        if (!old || !before) return old;
        const riders = before.riders.map((rider) => (rider.time === time && students.includes(rider.id) ? { ...rider, van } : rider));
        return { ...old, days: new Map(old.days).set(key, { ...before, riders }) };
      });
      return change(() => supabase.rpc('choose_van', { p_date: day.date, p_time: time, p_students: students, p_van: van }));
    },
    [change, supabase],
  );

  return { board, state, now, saving: saving > 0, reload, change, chooseVan };
}
export type BoardTools = ReturnType<typeof useBoard>;
