'use client';

import { everyWhileVisible } from '@/lib/visible-interval';
import { useEffect, useMemo, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import GoogleMap, { type MapPin, type MapState } from '@/components/map/google-map';
import FleetMap, { type MapVan } from '@/components/admin/fleet-map';
import { getPakistanDate } from '@/lib/date/pakistan';
import { freshness, googleLink, isPlace } from '@/lib/live-van';
import { CAMPUSES, campusOf, type Campus } from '@/lib/map/places';
import { PROBLEM_LABELS, type ProblemType, type TripKind, type TripLeg } from '@/lib/ops/trip-messages';
import { todayTrips } from '@/lib/admin/today-data';
import { feeState, type FeeFields } from '@/lib/fees';
import { monthlyFee } from '@/lib/onboarding/pricing';
import { pkr, timeOf } from './kit';
import { panel } from './ui';

type Trip = {
  student_id: string;
  route_id: string | null;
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

type Spot = { lat: number; lng: number; at: string };
type Van = {
  key: string;
  number: string;
  driver: string | null;
  driverId: string | null;
  route: string | null;
  campus: Campus | null;
  riders: number;
  onBoard: number;
  status: VanStatus;
  /** Where it is: its driver's phone, or the campus once they tapped "We arrived". */
  spot: (Spot & { source: 'phone' | 'campus'; stale: boolean }) | null;
};

/** Today's vans with their trip status, refreshed every minute, and their place, every 15 seconds. */
function useVansToday(supabase: SupabaseClient, routes: { id: string; name: string }[], students: { id: string; institution: string | null; route_id: string | null }[]) {
  const [trips, setTrips] = useState<Trip[]>([]);
  const [events, setEvents] = useState<Event[]>([]);
  const [spots, setSpots] = useState<Record<string, Spot>>({});
  const [loadedAt, setLoadedAt] = useState(0);
  const [spotsAt, setSpotsAt] = useState(0);
  /** Part of the last refresh got no answer, so what's shown is from before. */
  const [behind, setBehind] = useState<{ day: boolean; places: boolean }>({ day: false, places: false });

  // The day's trips change slowly; the places are asked for much more often.
  useEffect(() => {
    let off = false;
    let day = getPakistanDate();
    const load = async () => {
      const today = getPakistanDate();
      if (today !== day) {
        // Left open past midnight: yesterday's vans go.
        day = today;
        setTrips([]);
        setEvents([]);
        setSpots({});
      }
      const [tripRes, eventRes] = await Promise.all([
        todayTrips(supabase, today),
        supabase.from('trip_events').select('driver_id, leg, kind, problem_type, created_at, resolved_at').eq('trip_date', today).limit(5000),
      ]);
      if (off || today !== day) return;
      // One dropped request must not empty the board: keep what it had.
      if (!tripRes.error) setTrips((tripRes.data ?? []) as unknown as Trip[]);
      if (!eventRes.error) setEvents((eventRes.data ?? []) as Event[]);
      setBehind((was) => ({ ...was, day: Boolean(tripRes.error || eventRes.error) }));
      setLoadedAt(Date.now());
    };
    const run = () => void load().catch(() => !off && setBehind((was) => ({ ...was, day: true })));
    run();
    const stop = everyWhileVisible(run, 60_000);
    return () => {
      off = true;
      stop();
    };
  }, [supabase]);

  useEffect(() => {
    let off = false;
    let asked = 0;
    let shown = 0;
    const load = () => {
      const mine = ++asked;
      // Running trips only: the database clears a van's position when it arrives.
      void supabase
        .from('van_locations')
        .select('driver_id, latitude, longitude, updated_at')
        .eq('trip_date', getPakistanDate())
        .then(({ data, error }) => {
          if (off || mine < shown) return;
          shown = mine;
          setBehind((was) => ({ ...was, places: Boolean(error) }));
          setSpotsAt(Date.now());
          if (error) return;
          const rows = (data ?? []) as { driver_id: string; latitude: number; longitude: number; updated_at: string }[];
          setSpots(Object.fromEntries(rows.map((row) => [row.driver_id, { lat: Number(row.latitude), lng: Number(row.longitude), at: row.updated_at }] as const).filter(([, spot]) => isPlace(spot))));
        });
    };
    load();
    const stop = everyWhileVisible(load, 15_000);
    window.addEventListener('online', load);
    return () => {
      off = true;
      stop();
      window.removeEventListener('online', load);
    };
  }, [supabase]);

  const vans = useMemo(() => {
    const routeName = new Map(routes.map((route) => [route.id, route.name]));
    const byId = new Map(students.map((student) => [student.id, student]));
    const byVan = new Map<string, Omit<Van, 'status' | 'spot'>>();
    for (const trip of trips) {
      const key = trip.coaster_id ?? `driver:${trip.driver_id ?? 'none'}`;
      const entry = byVan.get(key) ?? { key, number: one(trip.coasters)?.coaster_number ?? 'No van', driver: null, driverId: null, route: null, campus: null, riders: 0, onBoard: 0 };
      const student = byId.get(trip.student_id);
      if (trip.attendance_status !== 'absent') entry.riders += 1;
      if (trip.attendance_status === 'present') entry.onBoard += 1;
      entry.driver ??= trip.driver_name;
      entry.driverId ??= trip.driver_id;
      entry.route ??= routeName.get(trip.route_id ?? student?.route_id ?? '') ?? null;
      entry.campus ??= campusOf(student?.institution) ?? campusOf(entry.route);
      byVan.set(key, entry);
    }
    const rank = { bad: 0, info: 1, warn: 2, muted: 3, good: 4 } as const;
    return [...byVan.values()]
      .map((van): Van => {
        const status = vanStatus(events.filter((event) => event.driver_id === van.driverId));
        const live = van.driverId ? spots[van.driverId] : undefined;
        const arrived = status.label === 'Reached campus' && van.campus && status.at;
        return {
          ...van,
          status,
          spot: live
            ? { ...live, source: 'phone', stale: freshness(live.at, spotsAt).stale }
            : arrived
              ? { lat: van.campus!.lat, lng: van.campus!.lng, at: status.at!, source: 'campus', stale: false }
              : null,
        };
      })
      .sort((a, b) => rank[a.status.tone] - rank[b.status.tone] || a.number.localeCompare(b.number));
  }, [events, routes, spots, spotsAt, students, trips]);

  return { vans, loadedAt, spotsAt, behind: behind.day || behind.places };
}

/** Campuses side by side: the northern one's label goes above, so both can be read. */
const hasNeighbour = (campus: Campus) => CAMPUSES.some((other) => other !== campus && other.lat <= campus.lat && campus.lat - other.lat < 0.01 && Math.abs(campus.lng - other.lng) < 0.03);

/** "NUST H-12" when the van has reached campus, otherwise its usual status words. */
const statusText = (van: Van) => (van.status.label === 'Reached campus' && van.campus ? `Reached ${van.campus.label.split(' ')[0]}` : van.status.label);
const placeText = (van: Van, now: number) => {
  if (!van.spot) return van.status.tone === 'warn' ? 'Not on the map until the driver starts' : 'No position yet';
  if (van.spot.source === 'campus') return `At ${van.campus!.label} since ${timeOf(van.spot.at)}`;
  return `${van.spot.stale ? 'Last seen' : 'Position'} ${freshness(van.spot.at, now).label}`;
};

/** Today › the live map beside a board of every van, the most urgent first. */
export function LiveFleet({
  supabase,
  routes,
  students,
  onOpenTab,
}: {
  supabase: SupabaseClient;
  routes: { id: string; name: string }[];
  students: { id: string; institution: string | null; route_id: string | null }[];
  onOpenTab: (tab: string) => void;
}) {
  const { vans, loadedAt, spotsAt, behind } = useVansToday(supabase, routes, students);
  const [selected, setSelected] = useState<string | null>(null);
  const picked = vans.find((van) => van.key === selected) ?? null;
  const onMap = useMemo(
    () => vans.flatMap((van): MapVan[] => (van.spot ? [{ key: van.key, number: van.number, tone: van.spot.stale ? 'muted' : van.status.tone, point: van.spot, says: statusText(van) }] : [])),
    [vans],
  );

  const pins = useMemo(
    (): MapPin[] => [
      ...CAMPUSES.map((campus): MapPin => ({ key: `campus:${campus.key}`, kind: 'campus', point: campus, label: campus.label, says: campus.label, over: hasNeighbour(campus) })),
      ...onMap.map((van): MapPin => ({ key: van.key, kind: 'van', point: van.point, label: van.number, says: `${van.number}, ${van.says}`, tone: van.tone })),
    ],
    [onMap],
  );
  const [mapState, setMapState] = useState<MapState>('waiting');
  // Each Google map opened is counted against the monthly allowance, so the
  // first van on the road opens it, not every visit to this page.
  const [google, setGoogle] = useState(false);
  if (!google && vans.some((van) => van.spot?.source === 'phone')) setGoogle(true);
  const drawing = <FleetMap vans={onMap} selected={selected} onSelect={setSelected} />;

  const STATUS_DOT: Record<VanStatus['tone'], string> = {
    good: 'bg-emerald-500',
    warn: 'bg-amber-400',
    bad: 'bg-red-500',
    info: 'bg-sky-400',
    muted: 'bg-zinc-500',
  };

  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
      <section aria-labelledby="fleet-map-title" className={`${panel} flex flex-col overflow-hidden`}>
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-zinc-800 px-4 py-3">
          <h2 id="fleet-map-title" className="text-[17px] font-bold tracking-tight text-white">
            Live fleet map <span className="text-[14px] font-normal tracking-normal text-zinc-400">Islamabad and Rawalpindi</span>
          </h2>
          {loadedAt > 0 && (behind || vans.length > 0) && (
            <p role="status" className="text-xs text-zinc-400 tabular-nums">
              {behind ? 'No connection just now. Showing the last known places.' : `${onMap.length} of ${vans.length} on map${mapState === 'drawing' ? ' · Google Maps is not loading, so this is our own map' : ''}`}
            </p>
          )}
        </div>
        <div className="relative min-h-72 flex-1">
          <div className="absolute inset-0">
            {google ? (
              <GoogleMap slot="office" title="Google map of today’s vans" pins={pins} selected={picked?.spot ? selected : null} onSelect={setSelected} onState={setMapState}>
                {drawing}
              </GoogleMap>
            ) : (
              drawing
            )}
          </div>
          <div className="pointer-events-none absolute bottom-3 left-3 right-16">
            {picked ? (
              <p className="pointer-events-auto inline-flex max-w-full flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs text-zinc-300 shadow-sm">
                <span className="ee-mono font-semibold text-white">{picked.number}</span>
                {picked.driver && <span>{picked.driver}</span>}
                <span className="text-zinc-400">{placeText(picked, spotsAt)}</span>
                {picked.spot?.source === 'phone' && (
                  <a href={googleLink(picked.spot)} target="_blank" rel="noopener noreferrer" className="font-medium text-sky-300 underline-offset-2 hover:underline">
                    Google Maps
                  </a>
                )}
              </p>
            ) : (
              loadedAt > 0 &&
              !behind &&
              onMap.length === 0 && (
                <p className="inline-block rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs text-zinc-300 shadow-sm">No van is on the road. They appear here when a driver starts a trip.</p>
              )
            )}
          </div>
        </div>
      </section>

      <section aria-labelledby="van-board-title" className={`${panel} flex flex-col overflow-hidden`}>
        <div className="flex items-center justify-between gap-3 border-b border-zinc-800 px-4 py-3">
          <h2 id="van-board-title" className="text-[17px] font-bold tracking-tight text-white">
            Live vans
          </h2>
          <button type="button" onClick={() => onOpenTab('attendance')} className="text-[13.5px] font-semibold text-sky-300 underline-offset-2 hover:underline">
            Attendance →
          </button>
        </div>
        {loadedAt === 0 ? (
          <div className="divide-y divide-zinc-800">
            {[0, 1, 2].map((index) => (
              <div key={index} className="flex h-14 items-center justify-between px-4">
                <span className="h-4 w-40 animate-pulse rounded bg-zinc-800" />
                <span className="h-4 w-12 animate-pulse rounded bg-zinc-800" />
              </div>
            ))}
          </div>
        ) : vans.length === 0 ? (
          <p className="px-4 py-6 text-xs text-zinc-400">{behind ? 'Today’s vans could not load. Trying again every minute.' : 'No vans planned for today.'}</p>
        ) : (
          <ul className="divide-y divide-zinc-800 overflow-y-auto xl:max-h-[21rem]">
            {vans.map((van) => (
              <li key={van.key}>
                <button
                  type="button"
                  aria-pressed={selected === van.key}
                  disabled={!van.spot}
                  title={placeText(van, spotsAt)}
                  onClick={() => setSelected((current) => (current === van.key ? null : van.key))}
                  className={`flex w-full items-center gap-3 px-4 py-2.5 text-left transition enabled:hover:bg-white/[0.025] ${selected === van.key ? 'bg-yellow-400/[0.06]' : ''}`}
                >
                  <span className="ee-plate shrink-0 px-2.5 py-1.5 text-[13px] leading-none">{van.number}</span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5 text-[13.5px] font-semibold text-white">
                      <span aria-hidden="true" className={`h-1.5 w-1.5 shrink-0 rounded-full ${STATUS_DOT[van.status.tone]}`} />
                      <span className="truncate">{statusText(van)}</span>
                    </span>
                    <span className="mt-0.5 block truncate text-[13px] text-zinc-400">
                      {van.route ?? 'No route'}
                      {van.driver ? ` · ${van.driver}` : ''}
                    </span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="ee-mono block text-xs font-semibold text-zinc-200 tabular-nums">
                      {van.onBoard}/{van.riders}
                    </span>
                    {van.status.at && <span className="ee-mono block text-[12px] text-zinc-500 tabular-nums">{timeOf(van.status.at)}</span>}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

const compact = (amount: number) => (amount >= 1_000_000 ? `PKR ${(amount / 1_000_000).toFixed(2)}M` : amount >= 1_000 ? `PKR ${Math.round(amount / 1_000)}k` : pkr(amount));

/** Today › this month's fees, campus by campus (owner and accounts only). */
export function RouteMoney({
  supabase,
  students,
  routes,
  onOpenTab,
  onSummary,
}: {
  supabase: SupabaseClient;
  students: (FeeFields & { id: string; institution: string | null; route_id: string | null; status?: string; wants_ac?: boolean | null })[];
  routes: { id: string; price: number }[];
  onOpenTab: (tab: string) => void;
  /** Reports collected total and paid share to the Overview KPI bar. */
  onSummary?: (summary: { collected: number; paidShare: number }) => void;
}) {
  const [money, setMoney] = useState<{ paid: Map<string, number>; spent: number } | null>(null);

  useEffect(() => {
    const month = `${getPakistanDate().slice(0, 7)}-01`;
    void Promise.all([supabase.from('fee_payments').select('student_id, amount').gte('paid_on', month).limit(10000), supabase.from('vehicle_expenses').select('amount_pkr').gte('expense_date', month).limit(10000)]).then(([paid, spent]) => {
      const byStudent = new Map<string, number>();
      for (const row of paid.data ?? []) byStudent.set(row.student_id, (byStudent.get(row.student_id) ?? 0) + Number(row.amount ?? 0));
      setMoney({ paid: byStudent, spent: (spent.data ?? []).reduce((sum, row) => sum + Number(row.amount_pkr ?? 0), 0) });
    });
  }, [supabase]);

  const summary = useMemo(() => {
    const price = new Map(routes.map((route) => [route.id, Number(route.price) || 0]));
    const paid = money?.paid ?? new Map<string, number>();
    const riders = students.filter((student) => student.status === 'active');
    const byCampus = new Map<string, { label: string; collected: number; due: number }>();
    const today = getPakistanDate();
    let paidRiders = 0;
    for (const rider of riders) {
      const campus = campusOf(rider.institution)?.label ?? rider.institution ?? 'Campus not set';
      const entry = byCampus.get(campus) ?? { label: campus, collected: 0, due: 0 };
      const amount = paid.get(rider.id) ?? 0;
      const { owed } = feeState(rider, today, 0);
      if (owed === 0) paidRiders += 1;
      entry.due += owed * monthlyFee(price.get(rider.route_id ?? '') ?? 0, Boolean(rider.wants_ac));
      entry.collected += amount;
      byCampus.set(campus, entry);
    }
    const campuses = [...byCampus.values()].sort((a, b) => b.collected + b.due - (a.collected + a.due));
    return {
      campuses: campuses.slice(0, 5),
      more: Math.max(0, campuses.length - 5),
      biggest: Math.max(1, ...campuses.map((campus) => campus.collected + campus.due)),
      collected: [...paid.values()].reduce((sum, amount) => sum + amount, 0),
      paidShare: riders.length ? Math.round((paidRiders / riders.length) * 100) : 0,
      unpaid: riders.length - paidRiders,
    };
  }, [money, routes, students]);

  useEffect(() => {
    if (money) onSummary?.({ collected: summary.collected, paidShare: summary.paidShare });
  }, [money, onSummary, summary.collected, summary.paidShare]);

  return (
    <section aria-labelledby="route-money-title" className={`${panel} overflow-hidden`}>
      <div className="flex items-center justify-between gap-3 border-b border-zinc-800 px-4 py-3">
        <h2 id="route-money-title" className="text-[17px] font-bold tracking-tight text-white">
          Monthly money
        </h2>
        <button type="button" onClick={() => onOpenTab('fees')} className="text-[13.5px] font-semibold text-sky-300 underline-offset-2 hover:underline">
          Fees →
        </button>
      </div>
      <div className="p-4">
      {!money ? (
        <div className="h-32 animate-pulse rounded-lg bg-zinc-800/60" />
      ) : (
        <>
          <p className="ee-mono text-sm font-semibold text-white tabular-nums">
            {compact(summary.collected)} collected <span className="font-normal text-zinc-400">· {summary.paidShare}% paid</span>
          </p>
          <ul className="mt-3.5 grid gap-2.5">
            {summary.campuses.map((campus) => (
              <li key={campus.label} className="grid grid-cols-[6.5rem_minmax(0,1fr)_5rem] items-center gap-3 text-xs">
                <span className="truncate text-zinc-400" title={campus.label}>
                  {campus.label}
                </span>
                <span className="flex h-1.5 overflow-hidden rounded-full bg-zinc-800" role="img" aria-label={`${pkr(campus.collected)} collected, ${pkr(campus.due)} still due`}>
                  <span className="bg-emerald-500" style={{ width: `${(campus.collected / summary.biggest) * 100}%` }} />
                  <span className="bg-yellow-400" style={{ width: `${(campus.due / summary.biggest) * 100}%` }} />
                </span>
                <span className="ee-mono text-right text-zinc-200 tabular-nums">{compact(campus.collected)}</span>
              </li>
            ))}
          </ul>
          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-zinc-800 pt-3 text-xs text-zinc-400">
            <span className="flex items-center gap-1.5">
              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> Collected
            </span>
            <span className="flex items-center gap-1.5">
              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-yellow-400" /> Still due
            </span>
            <span className="ml-auto flex flex-wrap gap-x-3 gap-y-1 tabular-nums">
              <span>
                <span className="ee-mono font-semibold text-zinc-200">{summary.unpaid}</span> unpaid
              </span>
              <button type="button" onClick={() => onOpenTab('expenses')} className="hover:text-white">
                Van costs <span className="ee-mono font-semibold text-zinc-200">{compact(money.spent)}</span>
              </button>
            </span>
          </div>
        </>
      )}
      </div>
    </section>
  );
}
