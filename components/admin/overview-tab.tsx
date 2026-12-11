'use client';

import Icon, { IconTile, type IconName } from '@/components/ui/icons';
import type { createClient } from '@/lib/supabase/client';
import dynamic from 'next/dynamic';
import { useCallback, useEffect, useState } from 'react';
import NeedsYou from '@/components/admin/needs-you';
import { clearSharedRequests } from '@/lib/admin/shared-request';
import type { StaffRole, Student, Route, Coaster, Driver, Holiday, Application, DailyAssignment } from '@/components/admin/dashboard-types';

/** Holds about the space a panel takes, so the page doesn't jump when it arrives. */
const Reserve = ({ height }: { height: string }) => (
  <div role="status" aria-label="Loading" className={`${height} animate-pulse rounded-3xl border border-zinc-800 bg-zinc-900/50`} />
);
// "Needs you" is first on screen, so it ships with the page; the rest load after.
const MorningChecklist = dynamic(() => import('@/components/admin/morning-checklist'), { loading: () => <Reserve height="h-64" /> });
const LiveVanBoard = dynamic(() => import('@/components/admin/today-board').then((mod) => mod.LiveVanBoard), { loading: () => <Reserve height="h-[26rem] lg:h-64" /> });
const MoneyStrip = dynamic(() => import('@/components/admin/today-board').then((mod) => mod.MoneyStrip), { loading: () => <Reserve height="h-40 lg:h-28" /> });

/** Admin › Today: what needs the office, the live vans, money, the morning checklist and each route at a glance. */
export default function OverviewTab({ supabase, students, routes, coasters, drivers, holidays, applications, staffRole, todayAssignments, selectedDepartureIds, activeStudentCount, unpaidCount, openMessages, unreadMessages, today, changeTab, setStudentRouteFilter, setStudentPage }: { supabase: ReturnType<typeof createClient>; students: Student[]; routes: Route[]; coasters: Coaster[]; drivers: Driver[]; holidays: Holiday[]; applications: Application[]; staffRole: StaffRole; todayAssignments: DailyAssignment[]; selectedDepartureIds: string[]; activeStudentCount: number; unpaidCount: number; openMessages: number; unreadMessages: number; today: string; changeTab: (tab: string) => void; setStudentRouteFilter: (route: string) => void; setStudentPage: (page: number) => void }) {
  // The panels below "Needs you" load at the same time but show once it has
  // its size, so they appear in place instead of being pushed down (2.5 s at most).
  const [settled, setSettled] = useState(false);
  const settle = useCallback(() => setSettled(true), []);
  useEffect(() => {
    const timer = window.setTimeout(settle, 2500);
    return () => window.clearTimeout(timer);
  }, [settle]);
  // The cards share requests while Today is open; coming back opens it with fresh numbers.
  useEffect(() => () => clearSharedRequests(), []);
  const studentsWithoutSelection = Math.max(0, activeStudentCount - selectedDepartureIds.length);
  const awaitingSeatConfirmations = todayAssignments.filter((assignment) => !assignment.seat_confirmed).length;
  const upcomingHoliday = holidays.find((holiday) => holiday.date >= today);

  const routeSummaries = routes.map((route) => {
    const routeStudents = students.filter((student) => student.route_id === route.id);
    const activeStudents = routeStudents.filter((student) => student.status === 'active').length;
    const unpaidStudents = routeStudents.filter((student) => student.fee_status !== 'paid').length;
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

  const unassignedActiveStudents = students.filter((student) => student.status === 'active' && !student.route_id).length;

  return (
    <div className="space-y-6">
      <NeedsYou supabase={supabase} applications={applications.length} unreadMessages={unreadMessages} canSeeMoney={staffRole !== 'operations'} canDecideLeave={staffRole !== 'accounts'} onOpenTab={changeTab} onReady={settle} />
      <div className={`space-y-6 ${settled ? '' : 'invisible'}`} aria-busy={!settled}>
      <LiveVanBoard supabase={supabase} onOpenTab={changeTab} />
      {staffRole !== 'operations' && <MoneyStrip supabase={supabase} onOpenTab={changeTab} />}
      <MorningChecklist supabase={supabase} students={students} coasters={coasters} drivers={drivers} applications={applications} holidays={holidays} onOpenTab={changeTab} />
      <div className="ee-stagger grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-5">
        {[
          {
            label: 'Total Students',
            value: students.length,
            icon: 'users' as IconName,
            color: 'text-white',
            tab: 'students',
          },
          {
            label: 'Pending Applications',
            value: applications.length,
            icon: 'clipboard' as IconName,
            color: 'text-yellow-400',
            tab: 'applications',
          },
          {
            label: 'Unpaid Fees',
            value: unpaidCount,
            icon: 'wallet' as IconName,
            color: 'text-red-400',
            tab: 'fees',
          },
          {
            label: 'Open Messages',
            value: openMessages,
            icon: 'chat' as IconName,
            color: 'text-yellow-400',
            tab: 'messages',
          },
          {
            label: 'Total Vehicles',
            value: coasters.length,
            icon: 'van' as IconName,
            color: 'text-white',
            tab: 'vehicles',
          },
        ].map((stat) => (
          <button
            key={stat.label}
            type="button"
            onClick={() => changeTab(stat.tab)}
            className="ee-lift group rounded-2xl border border-zinc-800 bg-zinc-900/80 p-4 text-left hover:border-zinc-600 hover:bg-zinc-900 sm:rounded-3xl sm:p-5"
          >
            <IconTile name={stat.icon} tone={stat.color.includes('red') ? 'red' : stat.color.includes('yellow') ? 'gold' : 'neutral'} />
            <p className="mt-4 text-3xl font-bold text-white">{stat.value}</p>
            <p className="mt-1 text-xs font-medium text-zinc-400">{stat.label}</p>
            <p className="mt-2 text-[11px] font-medium text-zinc-500 transition group-hover:text-yellow-300">Open section <span aria-hidden="true">↗</span></p>
          </button>
        ))}
      </div>

      <div className="grid gap-4">
        <section className="rounded-3xl border border-zinc-800 bg-zinc-900/75 p-5">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <div><p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-yellow-300">Daily control center</p><h2 className="mt-1 text-lg font-semibold text-white">Operations snapshot</h2></div>
            <span className="rounded-full border border-zinc-700 bg-zinc-950/70 px-3 py-1.5 text-xs text-zinc-400">Selected date · {today || 'Date unavailable'}</span>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-2xl border border-zinc-800 bg-zinc-950/60 p-4"><p className="text-xs text-zinc-500">Departure choices</p><p className="mt-2 text-2xl font-bold text-white">{selectedDepartureIds.length}<span className="ml-1 text-sm font-medium text-zinc-500">/ {activeStudentCount}</span></p><p className="mt-1 text-xs text-zinc-500">{studentsWithoutSelection} still to choose</p></div>
            <div className="rounded-2xl border border-zinc-800 bg-zinc-950/60 p-4"><p className="text-xs text-zinc-500">Students assigned today</p><p className="mt-2 text-2xl font-bold text-white">{todayAssignments.length}</p><p className="mt-1 text-xs text-zinc-500">Across current vehicle assignments</p></div>
            <div className="rounded-2xl border border-zinc-800 bg-zinc-950/60 p-4"><p className="text-xs text-zinc-500">Seats awaiting confirmation</p><p className={`mt-2 text-2xl font-bold ${awaitingSeatConfirmations ? 'text-amber-200' : 'text-emerald-300'}`}>{awaitingSeatConfirmations}</p><p className="mt-1 text-xs text-zinc-500">From today&apos;s assignments</p></div>
          </div>
          <div className="mt-4 flex flex-wrap gap-2"><button type="button" onClick={() => changeTab('departures')} className="rounded-xl bg-yellow-400 px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-yellow-300">Review departures <span aria-hidden="true">→</span></button><button type="button" onClick={() => changeTab('assignments')} className="rounded-xl border border-zinc-700 px-4 py-2.5 text-sm font-medium text-zinc-200 transition hover:border-zinc-500 hover:bg-white/[0.04]">Manage vehicle assignments</button></div>
        </section>
      </div>

      {upcomingHoliday && (
        <div className="flex items-center gap-3 rounded-3xl border border-yellow-400/20 bg-yellow-400/[0.08] p-4 text-sm text-yellow-100">
          <Icon name="calendar" size={18} className="shrink-0 text-yellow-300" />
          Upcoming no-service day: {upcomingHoliday.reason} on{' '}
          {new Date(upcomingHoliday.date).toLocaleDateString('en-PK', {
            weekday: 'long',
            month: 'long',
            day: 'numeric',
          })}
        </div>
      )}

      <section className="overflow-hidden rounded-3xl border border-zinc-800 bg-zinc-900/80">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-zinc-800 px-5 py-4">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-yellow-300">Route health</p>
            <h2 className="mt-1 text-xl font-semibold text-white">Route overview</h2>
            <p className="mt-1 text-sm text-zinc-400">Student totals, fee follow-up, and today&apos;s vehicle load in one view.</p>
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            <span className="rounded-full border border-zinc-700 bg-zinc-950/70 px-3 py-1.5 text-zinc-300">{routeSummaries.length} routes</span>
            {unassignedActiveStudents > 0 && <button type="button" onClick={() => { setStudentRouteFilter('unassigned'); changeTab('students'); }} className="rounded-full border border-amber-400/30 bg-amber-400/10 px-3 py-1.5 font-medium text-amber-200">{unassignedActiveStudents} active students need a route · View</button>}
          </div>
        </div>
        {routeSummaries.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-zinc-500">No routes have been added yet.</p>
        ) : (
          <>
          <ul className="divide-y divide-zinc-800/80 sm:hidden">
            {routeSummaries.map(({ route, activeStudents: activeCount, routeStudents, unpaidStudents: unpaid, assignedCount, capacity, vehicle }) => {
              const overCapacity = capacity > 0 && assignedCount > capacity;
              return <li key={route.id} className="px-5 py-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0"><p className="font-semibold text-white">{route.name}</p><p className="mt-1 text-xs text-zinc-500">{routeStudents.length} enrolled · {activeCount} active · PKR {route.price.toLocaleString()} / month</p></div>
                  <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-medium ${unpaid ? 'bg-red-400/10 text-red-200' : 'bg-emerald-400/10 text-emerald-200'}`}>{unpaid} unpaid</span>
                </div>
                <p className={`mt-2 text-sm ${overCapacity ? 'font-medium text-red-300' : 'text-zinc-300'}`}>Today: {assignedCount} assigned{capacity ? ` / ${capacity} seats` : ''}{overCapacity ? ` · over by ${assignedCount - capacity}` : ''}</p>
                <p className={`mt-0.5 text-xs ${vehicle ? 'text-zinc-500' : 'text-amber-200'}`}>{vehicle ? `Vehicle ${vehicle.coaster_number}` : 'Vehicle not assigned'}</p>
                <button type="button" onClick={() => { setStudentRouteFilter(route.id); setStudentPage(0); changeTab('students'); }} className="mt-3 w-full rounded-lg border border-zinc-700 px-3 py-2.5 text-sm font-medium text-zinc-200 transition hover:border-yellow-400/60 hover:text-yellow-200">View students <span aria-hidden="true">→</span></button>
              </li>;
            })}
          </ul>
          <div className="hidden overflow-x-auto sm:block">
            <table className="w-full min-w-[760px] text-left">
              <thead className="bg-zinc-950/60 text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-500">
                <tr><th className="px-5 py-3">Route</th><th className="px-4 py-3">Students</th><th className="px-4 py-3">Fee follow-up</th><th className="px-4 py-3">Today&apos;s load</th><th className="px-4 py-3">Monthly fee</th><th className="px-5 py-3 text-right">Action</th></tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/80">
                {routeSummaries.map(({ route, activeStudents: activeCount, routeStudents, unpaidStudents: unpaid, assignedCount, capacity, vehicle }) => {
                  const overCapacity = capacity > 0 && assignedCount > capacity;
                  return <tr key={route.id} className="transition hover:bg-white/[0.025]">
                    <td className="px-5 py-4"><p className="font-semibold text-white">{route.name}</p><p className="mt-1 text-xs text-zinc-500">{routeStudents.length} enrolled · {activeCount} active</p></td>
                    <td className="px-4 py-4"><span className="text-lg font-semibold text-white">{activeCount}</span><span className="ml-1 text-xs text-zinc-500">active</span></td>
                    <td className="px-4 py-4"><span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${unpaid ? 'bg-red-400/10 text-red-200' : 'bg-emerald-400/10 text-emerald-200'}`}>{unpaid} unpaid</span></td>
                    <td className="px-4 py-4"><p className={`text-sm font-medium ${overCapacity ? 'text-red-300' : 'text-zinc-200'}`}>{assignedCount} assigned{capacity ? ` / ${capacity} seats` : ''}</p><p className={`mt-1 text-xs ${vehicle ? 'text-zinc-500' : 'text-amber-200'}`}>{vehicle ? `Vehicle ${vehicle.coaster_number}` : 'Vehicle not assigned'}</p>{overCapacity && <p className="mt-1 text-xs font-medium text-red-300">Over capacity by {assignedCount - capacity}</p>}</td>
                    <td className="px-4 py-4 text-sm text-zinc-300">PKR {route.price.toLocaleString()}<span className="text-xs text-zinc-500"> / month</span></td>
                    <td className="px-5 py-4 text-right"><button type="button" onClick={() => { setStudentRouteFilter(route.id); setStudentPage(0); changeTab('students'); }} className="rounded-lg border border-zinc-700 px-3 py-2 text-xs font-medium text-zinc-200 transition hover:border-yellow-400/60 hover:text-yellow-200">View students <span aria-hidden="true">→</span></button></td>
                  </tr>;
                })}
              </tbody>
            </table>
          </div>
          </>
        )}
      </section>
      </div>
    </div>
  );
}
