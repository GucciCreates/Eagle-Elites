'use client';

import Icon from '@/components/ui/icons';
import type { createClient } from '@/lib/supabase/client';
import dynamic from 'next/dynamic';
import { getPakistanDate } from '@/lib/date/pakistan';
import { feeState } from '@/lib/fees';
import { useEffect, useState } from 'react';
import NeedsYou from '@/components/admin/needs-you';
import { clearSharedRequests } from '@/lib/admin/shared-request';
import { formatPkr } from '@/lib/money';
import type { StaffRole, Student, Route, Coaster, Driver, Holiday, Application, DailyAssignment } from '@/components/admin/dashboard-types';

/** Holds about the space a panel takes, so the page doesn't jump when it arrives. */
const Reserve = ({ height }: { height: string }) => (
  <div role="status" aria-label="Loading" className={`${height} animate-pulse rounded-xl border border-zinc-800 bg-zinc-900/50`} />
);
// "Needs you" is first on screen, so it ships with the page; the rest load after.
const MorningChecklist = dynamic(() => import('@/components/admin/morning-checklist'), { loading: () => <Reserve height="h-56" /> });
const LiveFleet = dynamic(() => import('@/components/admin/today-board').then((mod) => mod.LiveFleet), { loading: () => <Reserve height="h-[22rem]" /> });
const RouteMoney = dynamic(() => import('@/components/admin/today-board').then((mod) => mod.RouteMoney), { loading: () => <Reserve height="h-56" /> });

const compact = (amount: number) =>
  amount >= 1_000_000 ? `PKR ${(amount / 1_000_000).toFixed(2)}M` : amount >= 1_000 ? `PKR ${Math.round(amount / 1_000)}k` : formatPkr(amount);

/**
 * Admin › Today › Overview: unified KPI strip, compact Needs you queue,
 * live fleet map, readiness + monthly money, and a collapsed route summary.
 */
export default function OverviewTab({
  supabase,
  students,
  routes,
  coasters,
  drivers,
  holidays,
  applications,
  staffRole,
  todayAssignments,
  selectedDepartureIds,
  departuresPosted,
  activeStudentCount,
  unreadMessages,
  vansActive,
  vansTotal,
  today,
  changeTab,
  setStudentRouteFilter,
  setStudentPage,
}: {
  supabase: ReturnType<typeof createClient>;
  students: Student[];
  routes: Route[];
  coasters: Coaster[];
  drivers: Driver[];
  holidays: Holiday[];
  applications: Application[];
  staffRole: StaffRole;
  todayAssignments: DailyAssignment[];
  selectedDepartureIds: string[];
  /** The office posted departure times for today, so riders can pick one. */
  departuresPosted: boolean;
  activeStudentCount: number;
  unreadMessages: number;
  vansActive: number;
  vansTotal: number;
  today: string;
  changeTab: (tab: string) => void;
  setStudentRouteFilter: (route: string) => void;
  setStudentPage: (page: number) => void;
}) {
  // The cards share requests while Today is open; coming back opens it with fresh numbers.
  useEffect(() => () => clearSharedRequests(), []);
  /** Driver problems marked handled in the checklist, so "Needs you" drops them too. */
  const [handled, setHandled] = useState<string[]>([]);
  const [needsSummary, setNeedsSummary] = useState<{ waiting: number; urgent: number } | null>(null);
  const [moneySummary, setMoneySummary] = useState<{ collected: number; paidShare: number } | null>(null);
  const [boardToday, setBoardToday] = useState<{ total: number; morning: number; evening: number } | null>(null);
  const [routeOpen, setRouteOpen] = useState(false);

  // Pull live Sector Board rider totals for today when available.
  useEffect(() => {
    let cancelled = false;
    void supabase
      .from('run_riders')
      .select('leg')
      .eq('run_date', today)
      .in('status', ['booked', 'boarded'])
      .limit(10000)
      .then(({ data, error }) => {
        if (cancelled || error || !data || data.length === 0) return;
        let morning = 0;
        let evening = 0;
        for (const row of data as { leg: string | null }[]) {
          if (row.leg === 'evening') evening += 1;
          else morning += 1;
        }
        setBoardToday({ total: morning + evening, morning, evening });
      });
    return () => {
      cancelled = true;
    };
  }, [supabase, today]);

  const upcomingHoliday = holidays.find((holiday) => holiday.date >= today);
  const canSeeMoney = staffRole !== 'operations';
  const ridersToday = boardToday?.total ?? todayAssignments.length;
  const ridersSub = boardToday
    ? `${boardToday.morning} arriving · ${boardToday.evening} going home`
    : departuresPosted
      ? `${selectedDepartureIds.length} of ${activeStudentCount} picked departure`
      : 'Scheduled on vans';
  const standbyVans = Math.max(0, vansTotal - vansActive);

  const routeSummaries = routes.map((route) => {
    const routeStudents = students.filter((student) => student.route_id === route.id);
    const activeStudents = routeStudents.filter((student) => student.status === 'active').length;
    const unpaidStudents = routeStudents.filter((student) => student.status === 'active' && feeState(student, getPakistanDate(), 0).owed > 0).length;
    const routeAssignments = todayAssignments.filter((assignment) =>
      (assignment.route_id ?? assignment.profiles?.route_id) === route.id,
    );
    const vehicle = routeAssignments[0]?.coasters ?? coasters.find(
      (item) => item.default_route_id === route.id && item.maintenance_status !== 'maintenance' && item.maintenance_status !== 'retired',
    );
    const assignedCount = routeAssignments.length;
    const capacity = vehicle?.seat_capacity ?? 0;
    return { route, routeStudents, activeStudents, unpaidStudents, routeAssignments, vehicle, assignedCount, capacity };
  });

  const totalActiveStudents = students.filter((student) => student.status === 'active').length;
  const unassignedActiveStudents = students.filter((student) => student.status === 'active' && !student.route_id).length;

  const holidayBanner = upcomingHoliday && (
    <div className="flex items-center gap-3 rounded-xl bg-[var(--p-river-soft)] px-4 py-3 text-[14px] text-[var(--p-river)]">
      <Icon name="calendar" size={16} className="shrink-0" />
      <span>
        {upcomingHoliday.date === today ? 'No service today' : 'Next no-service day'}: <span className="font-semibold">{upcomingHoliday.reason}</span>
        {upcomingHoliday.date !== today && (
          <>
            {' '}on{' '}
            {new Date(`${upcomingHoliday.date}T00:00:00Z`).toLocaleDateString('en-PK', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' })}
          </>
        )}
      </span>
    </div>
  );

  return (
    <div className="space-y-4">
      {holidayBanner}

      {/* Row 1: Unified hairline-divided KPI strip */}
      <section aria-label="Today's summary" className={`grid grid-cols-2 divide-y divide-zinc-800 overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900/80 lg:divide-x lg:divide-y-0 ${canSeeMoney ? 'lg:grid-cols-4' : 'lg:grid-cols-3'}`}>
        <div className="px-4 py-3.5 sm:px-5">
          <p className="flex items-center gap-2 text-[13px] font-semibold text-[var(--p-river)]"><Icon name="users" size={17} className="shrink-0" /> On vans today</p>
          <p className="ee-mono mt-1 text-[27px] font-extrabold leading-tight tracking-[-0.035em] text-white tabular-nums">{ridersToday}</p>
          <p className="mt-0.5 truncate text-[13px] text-zinc-400">{ridersSub}</p>
        </div>
        <div className="border-l border-zinc-800 px-4 py-3.5 sm:px-5 lg:border-l-0">
          <p className="flex items-center gap-2 text-[13px] font-semibold text-[var(--p-good-ink)]"><Icon name="bus" size={17} className="shrink-0" /> Vans live</p>
          <p className="ee-mono mt-1 flex items-center gap-2 text-[27px] font-extrabold leading-tight tracking-[-0.035em] text-white tabular-nums">
            <span>
              {vansActive} of {vansTotal}
            </span>
            {vansTotal > 0 && <span aria-hidden="true" className={`h-2 w-2 rounded-full ${vansActive === vansTotal ? 'bg-emerald-500' : 'bg-amber-400'}`} />}
          </p>
          <p className="mt-0.5 truncate text-[13px] text-zinc-400">{standbyVans > 0 ? `${standbyVans} on standby` : 'All vans in service'}</p>
        </div>
        <div className="px-4 py-3.5 sm:px-5">
          <p className="flex items-center gap-2 text-[13px] font-semibold text-[var(--p-bad)]"><Icon name="alert" size={17} className="shrink-0" /> Needs attention</p>
          <p className="ee-mono mt-1 flex items-center gap-2 text-[27px] font-extrabold leading-tight tracking-[-0.035em] text-white tabular-nums">
            <span>{needsSummary ? needsSummary.waiting : '—'}</span>
            {needsSummary && (
              <span aria-hidden="true" className={`h-2 w-2 rounded-full ${needsSummary.urgent > 0 ? 'bg-red-500' : needsSummary.waiting > 0 ? 'bg-amber-400' : 'bg-emerald-500'}`} />
            )}
          </p>
          <p className="mt-0.5 truncate text-[13px] text-zinc-400">
            {!needsSummary ? 'Checking…' : needsSummary.urgent > 0 ? `${needsSummary.urgent} urgent` : needsSummary.waiting > 0 ? 'Non-urgent items' : 'All caught up'}
          </p>
        </div>
        {canSeeMoney && (
          <div className="border-l border-zinc-800 px-4 py-3.5 sm:px-5 lg:border-l-0">
            <p className="flex items-center gap-2 text-[13px] font-semibold text-[var(--p-earth)]"><Icon name="wallet" size={17} className="shrink-0" /> Month collected</p>
            <p className="ee-mono mt-1 text-[27px] font-extrabold leading-tight tracking-[-0.035em] text-white tabular-nums">{moneySummary ? compact(moneySummary.collected) : '—'}</p>
            <p className="mt-0.5 truncate text-[13px] text-zinc-400">{moneySummary ? `${moneySummary.paidShare}% paid up` : 'Loading…'}</p>
          </div>
        )}
      </section>

      {/* Row 2: Compact Needs you action queue */}
      <NeedsYou
        supabase={supabase}
        applications={applications.length}
        unreadMessages={unreadMessages}
        drivers={drivers}
        coasters={coasters}
        canSeeMoney={canSeeMoney}
        canDecideLeave={staffRole !== 'accounts'}
        onOpenTab={changeTab}
        onSummary={setNeedsSummary}
        handledProblems={handled}
      />

      {/* Row 3: Live fleet map + live vans list */}
      <LiveFleet supabase={supabase} routes={routes} students={students} onOpenTab={changeTab} />

      {/* Row 4: Morning readiness + Monthly money */}
      <div className={`grid items-start gap-4 ${canSeeMoney ? 'lg:grid-cols-2' : ''}`}>
        <MorningChecklist
          supabase={supabase}
          students={students}
          routes={routes}
          coasters={coasters}
          drivers={drivers}
          applications={applications}
          holidays={holidays}
          onOpenTab={changeTab}
          onHandled={(id) => setHandled((list) => [...list, id])}
        />
        {canSeeMoney && <RouteMoney supabase={supabase} students={students} routes={routes} onOpenTab={changeTab} onSummary={setMoneySummary} />}
      </div>

      {/* Row 5: Collapsed single-line Route summary bar */}
      <section aria-label="Route summary" className="overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900/80">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-zinc-400">
            <span className="font-semibold text-white">Route summary</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{routeSummaries.length} routes</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{totalActiveStudents} active riders</span>
            {unassignedActiveStudents > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => {
                    setStudentRouteFilter('unassigned');
                    changeTab('students');
                  }}
                  className="font-medium text-amber-200 underline-offset-2 hover:underline"
                >
                  {unassignedActiveStudents} unassigned
                </button>
              </>
            )}
          </div>
          <button
            type="button"
            aria-expanded={routeOpen}
            onClick={() => setRouteOpen((open) => !open)}
            className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-zinc-300 transition hover:bg-white/[0.04] hover:text-white"
          >
            {routeOpen ? 'Collapse' : 'Expand'}
            <svg viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={`transition-transform ${routeOpen ? 'rotate-180' : ''}`}>
              <path d="M2.5 4.5 6 8l3.5-3.5" />
            </svg>
          </button>
        </div>

        {routeOpen && (
          <div className="border-t border-zinc-800">
            {routeSummaries.length === 0 ? (
              <p className="px-5 py-8 text-center text-xs text-zinc-500">No routes have been added yet.</p>
            ) : (
              <>
                <ul className="divide-y divide-zinc-800 sm:hidden">
                  {routeSummaries.map(({ route, activeStudents: activeCount, routeStudents, unpaidStudents: unpaid, assignedCount, capacity, vehicle }) => {
                    const overCapacity = capacity > 0 && assignedCount > capacity;
                    return (
                      <li key={route.id} className="px-4 py-3.5">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-white">{route.name}</p>
                            <p className="mt-0.5 text-xs text-zinc-400">
                              {routeStudents.length} enrolled · {activeCount} active · PKR {route.price.toLocaleString()} / mo
                            </p>
                          </div>
                          <span className={`shrink-0 rounded-md px-2 py-0.5 text-[12px] font-medium ${unpaid ? 'bg-red-400/10 text-red-200' : 'bg-emerald-400/10 text-emerald-200'}`}>{unpaid} unpaid</span>
                        </div>
                        <p className={`mt-1.5 text-xs ${overCapacity ? 'font-medium text-red-300' : 'text-zinc-300'}`}>
                          Today: {assignedCount} assigned{capacity ? ` / ${capacity} seats` : ''} · {vehicle ? `Van ${vehicle.coaster_number}` : 'No van'}
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            setStudentRouteFilter(route.id);
                            setStudentPage(0);
                            changeTab('students');
                          }}
                          className="mt-2.5 w-full rounded-lg border border-zinc-700 px-3 py-2 text-xs font-medium text-zinc-200 transition hover:border-zinc-500 hover:text-white"
                        >
                          View students →
                        </button>
                      </li>
                    );
                  })}
                </ul>
                <div className="hidden overflow-x-auto sm:block">
                  <table className="w-full min-w-[720px] text-left">
                    <thead className="bg-zinc-950/60 text-[11.5px] font-medium text-zinc-400">
                      <tr>
                        <th className="px-5 py-2.5">Route</th>
                        <th className="px-4 py-2.5">Active</th>
                        <th className="px-4 py-2.5">Fee status</th>
                        <th className="px-4 py-2.5">Today&apos;s load</th>
                        <th className="px-4 py-2.5">Monthly fee</th>
                        <th className="px-5 py-2.5 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-800">
                      {routeSummaries.map(({ route, activeStudents: activeCount, routeStudents, unpaidStudents: unpaid, assignedCount, capacity, vehicle }) => {
                        const overCapacity = capacity > 0 && assignedCount > capacity;
                        return (
                          <tr key={route.id} className="transition hover:bg-white/[0.025]">
                            <td className="px-5 py-3">
                              <p className="text-[13px] font-medium text-white">{route.name}</p>
                              <p className="text-[12px] text-zinc-400">{routeStudents.length} enrolled</p>
                            </td>
                            <td className="ee-mono px-4 py-3 text-[13px] font-medium text-white tabular-nums">{activeCount}</td>
                            <td className="px-4 py-3">
                              <span className={`inline-flex rounded-md px-2 py-0.5 text-[12px] font-medium ${unpaid ? 'bg-red-400/10 text-red-200' : 'bg-emerald-400/10 text-emerald-200'}`}>{unpaid} unpaid</span>
                            </td>
                            <td className="px-4 py-3">
                              <p className={`ee-mono text-xs tabular-nums ${overCapacity ? 'font-medium text-red-300' : 'text-zinc-200'}`}>
                                {assignedCount}
                                {capacity ? ` / ${capacity}` : ''} seats
                              </p>
                              <p className={`text-[11.5px] ${vehicle ? 'text-zinc-400' : 'text-amber-200'}`}>{vehicle ? `Van ${vehicle.coaster_number}` : 'No van'}</p>
                            </td>
                            <td className="ee-mono px-4 py-3 text-xs text-zinc-300 tabular-nums">PKR {route.price.toLocaleString()}</td>
                            <td className="px-5 py-3 text-right">
                              <button
                                type="button"
                                onClick={() => {
                                  setStudentRouteFilter(route.id);
                                  setStudentPage(0);
                                  changeTab('students');
                                }}
                                className="rounded-md px-2.5 py-1 text-xs font-medium text-zinc-300 transition hover:bg-white/[0.04] hover:text-white"
                              >
                                View students →
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
