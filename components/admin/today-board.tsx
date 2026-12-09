'use client';

import { useEffect, useMemo, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import Icon from '@/components/ui/icons';
import { getPakistanDate } from '@/lib/date/pakistan';
import { osmLink } from '@/lib/live-van';
import { PROBLEM_LABELS, type ProblemType, type TripKind, type TripLeg } from '@/lib/ops/trip-messages';
import { Pill, pkr, timeOf } from './kit';
import { card } from './ui';

type Trip = {
  coaster_id: string | null;
  driver_id: string | null;
  driver_name: string | null;
  attendance_status: 'present' | 'absent' | null;
  coasters: { coaster_number: string } | { coaster_number: string }[] | null;
};
type Event = { driver_id: string; leg: TripLeg; kind: TripKind; problem_type: ProblemType | null; created_at: string; resolved_at: string | null };

export type VanStatus = { tone: 'good' | 'warn' | 'bad' | 'info' | 'muted'; label: string; at: string | null };

const one = <T,>(value: T | T[] | null) => (Array.isArray(value) ? (value[0] ?? null) : value);

/**
 * Where a van's day is, from its driver's trip updates. One colour scheme
 * everywhere: red needs action, amber is waiting, blue is moving, green is done.
 */
export function vanStatus(events: Event[]): VanStatus {
  const sorted = [...events].sort((a, b) => a.created_at.localeCompare(b.created_at));
  const problem = [...sorted].reverse().find((event) => event.kind === 'problem' && !event.resolved_at);
  if (problem) return { tone: 'bad', label: problem.problem_type ? PROBLEM_LABELS[problem.problem_type] : 'Problem reported', at: problem.created_at };
  const has = (leg: TripLeg, kind: TripKind) => sorted.find((event) => event.leg === leg && event.kind === kind);
  const evening = has('evening', 'arrived');
  if (evening) return { tone: 'good', label: 'Day finished', at: evening.created_at };
  const eveningMoving = has('evening', 'arriving') ?? has('evening', 'on_the_way');
  if (eveningMoving) return { tone: 'info', label: 'Return trip on the road', at: eveningMoving.created_at };
  const morning = has('morning', 'arrived');
  if (morning) return { tone: 'good', label: 'Reached campus', at: morning.created_at };
  const near = has('morning', 'arriving');
  if (near) return { tone: 'info', label: 'Near campus', at: near.created_at };
  const left = has('morning', 'on_the_way');
  if (left) return { tone: 'info', label: 'Picking up', at: left.created_at };
  return { tone: 'warn', label: 'Not started', at: null };
}

/** Today › every van in one glance, refreshed every minute. */
export function LiveVanBoard({ supabase, onOpenTab }: { supabase: SupabaseClient; onOpenTab: (tab: string) => void }) {
  const [trips, setTrips] = useState<Trip[]>([]);
  const [events, setEvents] = useState<Event[]>([]);
  const [spots, setSpots] = useState<Record<string, { lat: number; lng: number; at: string }>>({});
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const today = getPakistanDate();
    const load = () =>
      void Promise.all([
        supabase.from('daily_assignments').select('coaster_id, driver_id, driver_name, attendance_status, coasters(coaster_number)').eq('assignment_date', today).limit(5000),
        supabase.from('trip_events').select('driver_id, leg, kind, problem_type, created_at, resolved_at').eq('trip_date', today).limit(5000),
        supabase.from('van_locations').select('driver_id, latitude, longitude, updated_at').eq('trip_date', today).gte('updated_at', new Date(Date.now() - 10 * 60_000).toISOString()),
      ]).then(([tripRes, eventRes, spotRes]) => {
        setSpots(
          spotRes.error
            ? {}
            : Object.fromEntries(
                ((spotRes.data ?? []) as { driver_id: string; latitude: number; longitude: number; updated_at: string }[]).map((row) => [
                  row.driver_id,
                  { lat: Number(row.latitude), lng: Number(row.longitude), at: row.updated_at },
                ]),
              ),
        );
        setTrips((tripRes.data ?? []) as unknown as Trip[]);
        setEvents(eventRes.error ? [] : ((eventRes.data ?? []) as Event[]));
        setLoaded(true);
      });
    load();
    const timer = window.setInterval(load, 60_000);
    return () => window.clearInterval(timer);
  }, [supabase]);

  const vans = useMemo(() => {
    const byVan = new Map<string, { key: string; number: string; driver: string | null; driverId: string | null; riders: number; onBoard: number; absent: number }>();
    for (const trip of trips) {
      const key = trip.coaster_id ?? `driver:${trip.driver_id ?? 'none'}`;
      const entry = byVan.get(key) ?? { key, number: one(trip.coasters)?.coaster_number ?? 'No van', driver: trip.driver_name, driverId: trip.driver_id, riders: 0, onBoard: 0, absent: 0 };
      entry.riders += 1;
      if (trip.attendance_status === 'present') entry.onBoard += 1;
      if (trip.attendance_status === 'absent') entry.absent += 1;
      entry.driver ??= trip.driver_name;
      entry.driverId ??= trip.driver_id;
      byVan.set(key, entry);
    }
    const rank = { bad: 0, warn: 1, info: 2, muted: 3, good: 4 } as const;
    return [...byVan.values()]
      .map((van) => ({ ...van, status: vanStatus(events.filter((event) => event.driver_id === van.driverId)) }))
      .sort((a, b) => rank[a.status.tone] - rank[b.status.tone] || a.number.localeCompare(b.number));
  }, [events, trips]);

  return (
    <section className={card} aria-labelledby="van-board-title">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-yellow-300">Live</p>
          <h2 id="van-board-title" className="mt-1 text-xl font-semibold text-white">
            Vans today
          </h2>
        </div>
        <button type="button" onClick={() => onOpenTab('attendance')} className="min-h-10 rounded-xl border border-zinc-700 px-3 text-sm font-medium text-zinc-200 hover:border-zinc-500">
          Attendance
        </button>
      </div>
      {!loaded ? (
        <div className="mt-4 grid gap-2 sm:grid-cols-2">
          {[0, 1].map((index) => (
            <span key={index} className="h-20 animate-pulse rounded-xl bg-zinc-800/60" />
          ))}
        </div>
      ) : vans.length === 0 ? (
        <p className="mt-3 text-sm text-zinc-400">No vans planned for today.</p>
      ) : (
        <ul className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {vans.map((van) => (
            <li key={van.key} className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-3">
              <div className="flex items-center gap-3">
                <span className="ee-mono grid h-10 min-w-12 shrink-0 place-items-center rounded-lg border border-zinc-700 px-2 text-sm font-semibold text-white">{van.number}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-white">{van.driver ?? 'No driver'}</p>
                  <p className="text-xs text-zinc-400">
                    {van.onBoard}/{van.riders - van.absent} picked up{van.absent ? ` · ${van.absent} absent` : ''}
                  </p>
                </div>
              </div>
              <div className="mt-2.5 flex items-center justify-between gap-2">
                <Pill tone={van.status.tone}>{van.status.label}</Pill>
                <span className="flex items-center gap-3">
                  {van.driverId && spots[van.driverId] && (
                    <a href={osmLink(spots[van.driverId])} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-xs font-medium text-sky-300 hover:text-sky-200">
                      <Icon name="pin" size={13} /> Map
                    </a>
                  )}
                  {van.status.at && <span className="ee-mono text-xs text-zinc-500">{timeOf(van.status.at)}</span>}
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Today › this month's money in one row (owner and accounts only). */
export function MoneyStrip({ supabase, onOpenTab }: { supabase: SupabaseClient; onOpenTab: (tab: string) => void }) {
  const [numbers, setNumbers] = useState<{ collected: number; unpaid: number; receipts: number; spent: number } | null>(null);

  useEffect(() => {
    const today = getPakistanDate();
    const month = `${today.slice(0, 7)}-01`;
    void Promise.all([
      supabase.from('fee_payments').select('amount').eq('fee_month', month).limit(10000),
      supabase.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'student').eq('status', 'active').neq('fee_status', 'paid'),
      supabase.from('fee_receipts').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
      supabase.from('vehicle_expenses').select('amount_pkr').gte('expense_date', month).limit(10000),
    ]).then(([paid, unpaid, receipts, spent]) => {
      setNumbers({
        collected: (paid.data ?? []).reduce((sum, row) => sum + Number(row.amount ?? 0), 0),
        unpaid: unpaid.error ? 0 : (unpaid.count ?? 0),
        receipts: receipts.error ? 0 : (receipts.count ?? 0),
        spent: (spent.data ?? []).reduce((sum, row) => sum + Number(row.amount_pkr ?? 0), 0),
      });
    });
  }, [supabase]);

  const items = [
    { key: 'collected', label: 'Collected this month', value: numbers ? pkr(numbers.collected) : '…', tab: 'fees', tone: numbers?.collected ? 'text-emerald-300' : 'text-white' },
    { key: 'unpaid', label: 'Students unpaid', value: numbers ? String(numbers.unpaid) : '…', tab: 'fees', tone: numbers?.unpaid ? 'text-red-300' : 'text-white' },
    { key: 'receipts', label: 'Receipts to check', value: numbers ? String(numbers.receipts) : '…', tab: 'receipts', tone: numbers?.receipts ? 'text-amber-200' : 'text-white' },
    { key: 'spent', label: 'Spent this month', value: numbers ? pkr(numbers.spent) : '…', tab: 'expenses', tone: 'text-white' },
  ];

  return (
    <section aria-label="Money this month" className="grid grid-cols-2 gap-2 lg:grid-cols-4">
      {items.map((item) => (
        <button
          key={item.key}
          type="button"
          onClick={() => onOpenTab(item.tab)}
          className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-4 text-left transition hover:border-zinc-600"
        >
          <p className="flex items-center gap-1.5 text-xs text-zinc-400">
            <Icon name="wallet" size={13} />
            {item.label}
          </p>
          <p className={`ee-mono mt-1 text-xl font-semibold ${item.tone}`}>{item.value}</p>
        </button>
      ))}
    </section>
  );
}
