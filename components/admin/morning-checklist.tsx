'use client';

import { useCallback, useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import Icon from '@/components/ui/icons';
import { addDays, getPakistanDate } from '@/lib/date/pakistan';
import { fetchOperationsSettings } from '@/lib/settings/operations';
import { buildChecklist, type ChecklistInput } from '@/lib/ops/checklist';
import { PROBLEM_LABELS, type ProblemType, type TripLeg } from '@/lib/ops/trip-messages';
import { panel } from './ui';
import { todayProblems, todayTrips } from '@/lib/admin/today-data';

type Problem = {
  id: string;
  driver_id: string;
  leg: TripLeg;
  problem_type: ProblemType | null;
  note: string | null;
  created_at: string;
  resolved_at: string | null;
  riders_notified: number;
};
type VanCheck = { all_ok: boolean; driver_id: string; coaster_id: string | null; notes: string | null; fuel_ok: boolean; tyres_ok: boolean; lights_ok: boolean; brakes_ok: boolean; mirrors_horn_ok: boolean; cleared_at?: string | null };

const CHECK_LABELS: [keyof VanCheck, string][] = [
  ['fuel_ok', 'Fuel'],
  ['tyres_ok', 'Tyres'],
  ['lights_ok', 'Lights'],
  ['brakes_ok', 'Brakes'],
  ['mirrors_horn_ok', 'Mirrors & horn'],
];
const time = (iso: string) => new Date(iso).toLocaleTimeString('en-PK', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Karachi' });

/** Today's van checks. `cleared_at` is missing until the runs database update. */
async function todayChecks(supabase: SupabaseClient, today: string) {
  const columns = 'driver_id, coaster_id, notes, all_ok, fuel_ok, tyres_ok, lights_ok, brakes_ok, mirrors_horn_ok';
  const first = await supabase.from('vehicle_checks').select(`${columns}, cleared_at`).eq('check_date', today);
  return first.error ? supabase.from('vehicle_checks').select(columns).eq('check_date', today) : first;
}

/** What to look at before the first van leaves. */
export default function MorningChecklist({
  supabase,
  students,
  routes,
  coasters,
  drivers,
  applications,
  holidays,
  onOpenTab,
  onHandled,
}: {
  supabase: SupabaseClient;
  students: ChecklistInput['students'];
  routes?: ChecklistInput['routes'];
  coasters: ChecklistInput['coasters'];
  drivers: (ChecklistInput['drivers'][number] & { phone?: string | null })[];
  applications: ChecklistInput['applications'];
  holidays: { date: string; reason: string }[];
  onOpenTab: (tab: string) => void;
  onHandled?: (problemId: string) => void;
}) {
  const [today] = useState(() => getPakistanDate());
  const [nowMs, setNowMs] = useState(0);
  const [trips, setTrips] = useState<ChecklistInput['todayTrips']>([]);
  const [problems, setProblems] = useState<Problem[]>([]);
  const [checks, setChecks] = useState<VanCheck[]>([]);
  const [tomorrow, setTomorrow] = useState<{ riders: number; auto: boolean } | null>(null);
  const [opsReady, setOpsReady] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [resolving, setResolving] = useState<string | null>(null);
  const [clearError, setClearError] = useState('');

  const load = useCallback(async () => {
    const [tripRes, problemRes, checkRes, tomorrowRes, settings] = await Promise.all([
      todayTrips(supabase, today),
      todayProblems(supabase, today),
      todayChecks(supabase, today),
      supabase.from('daily_assignments').select('id', { count: 'exact', head: true }).eq('assignment_date', addDays(today, 1)),
      fetchOperationsSettings(supabase),
    ]);
    setNowMs(Date.now());
    if (tripRes.data) setTrips(tripRes.data as ChecklistInput['todayTrips']);
    setOpsReady(!problemRes.error && !checkRes.error);
    if (problemRes.data) setProblems(problemRes.data as Problem[]);
    if (checkRes.data) setChecks(checkRes.data as unknown as VanCheck[]);
    if (!tomorrowRes.error) setTomorrow({ riders: tomorrowRes.count ?? 0, auto: settings?.auto_plan ?? false });
    setLoaded(true);
  }, [supabase, today]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    const interval = window.setInterval(() => void load(), 120_000);
    return () => {
      window.clearTimeout(timer);
      window.clearInterval(interval);
    };
  }, [load]);

  const holidayToday = holidays.find((holiday) => holiday.date === today)?.reason ?? null;
  const failedChecks = checks.filter((check) => !check.all_ok && !check.cleared_at);
  /** Bad brakes or tyres: the driver can't start until someone clears the van. */
  const isHeld = (check: VanCheck) => check.cleared_at === null && !(check.brakes_ok && check.tyres_ok);
  const vansToday = new Set(trips.flatMap((trip) => (trip.coaster_id ? [trip.coaster_id] : [])));
  const vansChecked = [...vansToday].filter((id) => checks.some((check) => check.coaster_id === id)).length;
  const holidayTomorrow = holidays.find((holiday) => holiday.date === addDays(today, 1))?.reason ?? null;
  // The three things that make a morning ready; what's wrong is listed under them.
  const ready: { key: string; ok: boolean; text: string; side?: string; tab: string }[] = [
    ...(vansToday.size ? [{ key: 'checked', ok: vansChecked === vansToday.size, text: `${vansChecked}/${vansToday.size} vans checked`, side: `${Math.round((vansChecked / vansToday.size) * 100)}%`, tab: 'safety' }] : []),
    { key: 'riders', ok: trips.length > 0 || Boolean(holidayToday), text: `${trips.length} rider${trips.length === 1 ? '' : 's'} assigned today`, tab: 'assignments' },
    ...(tomorrow
      ? [
          {
            key: 'tomorrow',
            ok: tomorrow.riders > 0 || tomorrow.auto || Boolean(holidayTomorrow),
            text: holidayTomorrow ? `No service tomorrow: ${holidayTomorrow}` : tomorrow.riders > 0 ? 'Tomorrow’s plan ready' : tomorrow.auto ? 'Tomorrow’s plan publishes itself at about 9:30 PM' : 'Tomorrow’s plan isn’t published yet',
            side: tomorrow.riders > 0 ? `${tomorrow.riders} riders` : undefined,
            tab: 'plan',
          },
        ]
      : []),
  ];
  const items = loaded
    ? buildChecklist({ today, holidayToday, students, routes, todayTrips: trips, coasters, drivers, applications, problems, failedChecks: failedChecks.length, nowMs })
    : [];
  const driverName = (id: string) => drivers.find((driver) => driver.id === id)?.full_name ?? 'Driver';
  const driverPhone = (id: string) => drivers.find((driver) => driver.id === id)?.phone ?? null;
  const vehicleName = (id: string | null) => coasters.find((coaster) => coaster.id === id)?.coaster_number ?? 'vehicle';
  const openProblems = problems.filter((problem) => !problem.resolved_at);

  const resolve = async (id: string) => {
    setResolving(id);
    const {
      data: { user },
    } = await supabase.auth.getUser();
    const resolvedAt = new Date().toISOString();
    const { error } = await supabase.from('trip_events').update({ resolved_at: resolvedAt, resolved_by: user?.id ?? null }).eq('id', id);
    setResolving(null);
    if (error) return;
    setProblems((current) => current.map((problem) => (problem.id === id ? { ...problem, resolved_at: resolvedAt } : problem)));
    onHandled?.(id);
  };

  const clearVan = async (driverId: string) => {
    setResolving(driverId);
    setClearError('');
    const { data, error } = await supabase.from('vehicle_checks').update({ cleared_at: new Date().toISOString() }).eq('driver_id', driverId).eq('check_date', today).select('driver_id');
    setResolving(null);
    if (error || !data?.length) {
      setClearError('Could not clear the van. Check your connection, or ask the owner for access.');
      return;
    }
    setChecks((current) => current.map((check) => (check.driver_id === driverId ? { ...check, cleared_at: new Date().toISOString() } : check)));
  };

  return (
    <section aria-labelledby="checklist-title" className={`${panel} overflow-hidden`}>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 px-4 py-3">
        <h2 id="checklist-title" className="text-sm font-semibold text-white">Morning readiness</h2>
        {holidayToday && <span className="rounded-full bg-sky-400/10 px-2.5 py-0.5 text-[11px] font-medium text-sky-200">No service: {holidayToday}</span>}
      </div>

      <div className="px-4 py-2">
      {!loaded ? (
        <p className="py-3 text-xs text-zinc-500">Checking today…</p>
      ) : (
        <>
          <ul className="divide-y divide-zinc-800">
            {ready.map((line) => (
              <li key={line.key}>
                <button type="button" onClick={() => onOpenTab(line.tab)} className="flex min-h-10 w-full items-center gap-2.5 text-left text-[13px] text-zinc-200 transition hover:text-white">
                  <Icon name={line.ok ? 'check' : 'clock'} size={15} strokeWidth={2.2} className={`shrink-0 ${line.ok ? 'text-emerald-400' : 'text-amber-300'}`} />
                  <span className="min-w-0 flex-1">{line.text}</span>
                  {line.side && <span className={`ee-mono text-xs tabular-nums ${line.ok ? 'text-emerald-300' : 'text-amber-200'}`}>{line.side}</span>}
                </button>
              </li>
            ))}
          </ul>
          {items.length === 0 ? (
            <p className="flex items-center gap-2 border-t border-zinc-800 py-3 text-xs text-emerald-300">
              <Icon name="check" size={14} /> Nothing else to sort out today.
            </p>
          ) : (
            <ul className="mb-2 mt-2 space-y-1.5">
              {items.map((item) => (
                <li key={item.key}>
                  <button
                    type="button"
                    onClick={() => (item.key === 'problems' ? document.getElementById('driver-problems')?.scrollIntoView({ behavior: 'smooth', block: 'start' }) : onOpenTab(item.tab))}
                    className="relative flex w-full items-center gap-3 overflow-hidden rounded-lg border border-zinc-800 bg-zinc-950/60 px-3 py-2 text-left transition hover:border-zinc-600"
                  >
                    <span aria-hidden="true" className={`absolute inset-y-1.5 left-0 w-[3px] rounded-r ${item.tone === 'urgent' ? 'bg-red-500' : 'bg-amber-400'}`} />
                    <span className={`ee-mono pl-1 text-xs font-semibold tabular-nums ${item.tone === 'urgent' ? 'text-red-300' : 'text-amber-200'}`}>{item.count}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[12.5px] text-zinc-100">{item.label}</span>
                      {item.detail && <span className="block truncate text-[11.5px] text-zinc-500">{item.detail}</span>}
                    </span>
                    <Icon name="arrow-right" size={14} className="shrink-0 text-zinc-500" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {!opsReady && loaded && (
        <p className="py-2 text-xs text-zinc-500">Driver problem reports and vehicle checks appear here once the driver-operations database update is applied.</p>
      )}

      {(openProblems.length > 0 || failedChecks.length > 0) && (
        <div id="driver-problems" className="mb-2 mt-3 space-y-2 border-t border-zinc-800 pt-3 scroll-mt-28">
          <h3 className="text-[11px] font-medium uppercase tracking-[0.08em] text-zinc-400">From drivers today</h3>
          {openProblems.map((problem) => {
            const phone = driverPhone(problem.driver_id);
            return (
              <div key={problem.id} className="relative flex flex-wrap items-center justify-between gap-3 overflow-hidden rounded-lg border border-zinc-800 bg-zinc-950/60 px-3.5 py-2.5">
                <span aria-hidden="true" className="absolute inset-y-1.5 left-0 w-[3px] rounded-r bg-red-500" />
                <div className="min-w-0 pl-1">
                  <p className="text-[13px] font-medium text-red-200">
                    {PROBLEM_LABELS[problem.problem_type ?? 'other']} · {driverName(problem.driver_id)} · {problem.leg} · {time(problem.created_at)}
                  </p>
                  <p className="text-xs text-zinc-400">
                    {problem.note ? `${problem.note} · ` : ''}{problem.riders_notified > 0 ? `${problem.riders_notified} riders told.` : 'Riders not told.'}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {problem.riders_notified === 0 && (
                    <button type="button" onClick={() => onOpenTab('announcements')} className="ee-btn ee-btn-secondary min-h-8 px-2.5 text-xs">
                      Notify riders
                    </button>
                  )}
                  {phone && (
                    <a href={`tel:${phone}`} className="ee-btn ee-btn-secondary min-h-8 px-2.5 text-xs">
                      <Icon name="phone" size={14} /> Call
                    </a>
                  )}
                  <button type="button" disabled={resolving === problem.id} aria-busy={resolving === problem.id} data-loading={resolving === problem.id ? 'true' : undefined} onClick={() => void resolve(problem.id)} className="ee-btn ee-btn-secondary min-h-8 px-2.5 text-xs">
                    Mark handled
                  </button>
                </div>
              </div>
            );
          })}
          {failedChecks.map((check) => (
            <div key={check.driver_id} className="relative flex flex-wrap items-center justify-between gap-3 overflow-hidden rounded-lg border border-zinc-800 bg-zinc-950/60 px-3.5 py-2.5">
              <span aria-hidden="true" className={`absolute inset-y-1.5 left-0 w-[3px] rounded-r ${isHeld(check) ? 'bg-red-500' : 'bg-amber-400'}`} />
              <div className="min-w-0 pl-1">
                <p className={`text-[13px] font-medium ${isHeld(check) ? 'text-red-200' : 'text-amber-200'}`}>
                  {isHeld(check) ? 'Van on hold' : 'Vehicle check'} · {vehicleName(check.coaster_id)} · {driverName(check.driver_id)}
                </p>
                <p className="text-xs text-zinc-400">
                  {CHECK_LABELS.filter(([key]) => !check[key]).map(([, label]) => label).join(', ')}
                  {check.notes ? ` · ${check.notes}` : ''}
                  {isHeld(check) ? ' · The driver can’t start until you clear it.' : ''}
                </p>
              </div>
              {isHeld(check) && (
                <div className="flex flex-wrap gap-2">
                  {driverPhone(check.driver_id) && (
                    <a href={`tel:${driverPhone(check.driver_id)}`} className="ee-btn ee-btn-secondary min-h-8 px-2.5 text-xs">
                      <Icon name="phone" size={14} /> Call
                    </a>
                  )}
                  <button type="button" disabled={resolving === check.driver_id} aria-busy={resolving === check.driver_id} onClick={() => void clearVan(check.driver_id)} className="ee-btn ee-btn-secondary min-h-8 px-2.5 text-xs">
                    Fixed, clear the van
                  </button>
                </div>
              )}
            </div>
          ))}
          {clearError && <p role="alert" className="text-xs text-red-200">{clearError}</p>}
        </div>
      )}
      </div>
    </section>
  );
}
