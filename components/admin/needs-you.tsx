'use client';

import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import Icon, { type IconName } from '@/components/ui/icons';
import { addDays, getPakistanDate, getPakistanTime } from '@/lib/date/pakistan';
import { fetchFullRuns, fetchMissedRiders, fetchWeek, fullRunText, notBookedWeek } from '@/lib/ops/riding';
import { CALL_BELOW, monthScore, type Strike } from '@/lib/punctuality';
import { feeState, type FeeFields } from '@/lib/fees';
import { DEFAULT_OPERATIONS_SETTINGS, fetchOperationsSettings, type OperationsSettings } from '@/lib/settings/operations';
import { pendingReceiptCount, todayProblems } from '@/lib/admin/today-data';
import { PROBLEM_LABELS, type ProblemType } from '@/lib/ops/trip-messages';
import { shortDate, useAdminId } from './kit';

type Counts = { receipts: number; appeals: number; leave: number; risk: number; incidents: number; extras: number; fees: number; overdue: number; noVan: number; missed: number; notBooked: number; fullVans: number; fullVan?: string; missedNoSeat: number; missedNoSeatName?: string; headcountMismatch: number };
const EMPTY: Counts = { receipts: 0, appeals: 0, leave: 0, risk: 0, incidents: 0, extras: 0, fees: 0, overdue: 0, noVan: 0, missed: 0, notBooked: 0, fullVans: 0, missedNoSeat: 0, headcountMismatch: 0 };
/** Last counts on this device, shown at once next time so the page doesn't jump while fresh ones load. */
const CACHE_KEY = 'ee-admin-needs-you';
function cached(): { counts: Counts; leaves: PendingLeave[] } | null {
  try {
    const value = JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null');
    return value && typeof value === 'object' && value.counts ? { counts: { ...EMPTY, ...value.counts }, leaves: Array.isArray(value.leaves) ? value.leaves : [] } : null;
  } catch {
    return null;
  }
}

type PendingLeave = { id: string; start_date: string; end_date: string; reason: string | null; drivers: { full_name: string | null } | { full_name: string | null }[] | null };
const driverName = (leave: PendingLeave) => (Array.isArray(leave.drivers) ? leave.drivers[0] : leave.drivers)?.full_name ?? 'Driver';

type DriverProblem = { id: string; driver_id: string; problem_type: ProblemType | null; resolved_at: string | null; riders_notified: number };
type Item = { key: string; tab: string; icon: IconName; count: number; one: string; many: string; tone: 'warn' | 'bad' | 'info'; action: string; detail?: string };
/** How many cards show before "Show all" (two rows on a computer). */
const FIRST = 6;

/** Active riders past their own fee date and the days to pay: the Unpaid list in Money › Fees. */
async function overdueFees(supabase: SupabaseClient, today: string, settings: Promise<OperationsSettings>) {
  const riders = await supabase.from('profiles').select('fee_status, fee_start_date, fee_due_date, fee_extended_until').eq('role', 'student').eq('status', 'active').lte('fee_due_date', today).limit(5000);
  const { fee_grace_days } = await settings;
  return ((riders.data ?? []) as FeeFields[]).filter((rider) => feeState(rider, today, fee_grace_days).state === 'overdue').length;
}

/** Students with nothing booked, once Monday's pickups have closed (Sunday evening to Monday). */
async function notBooked(supabase: SupabaseClient, today: string, settings: Promise<OperationsSettings>) {
  const week = notBookedWeek(today, getPakistanTime(), (await settings).pickup_cutoff);
  return week ? (await fetchWeek(supabase, week)).data.filter((rider) => rider.state === 'empty').length : 0;
}

/**
 * Today › "Needs you": one list of everything waiting on the office, each
 * opening the tab where it's handled. Tables from newer database updates
 * are skipped quietly when they aren't there yet.
 */
export default function NeedsYou({
  supabase,
  applications,
  unreadMessages,
  drivers = [],
  coasters = [],
  canSeeMoney,
  onOpenTab,
  canDecideLeave = false,
  onReady,
  handledProblems = [],
}: {
  supabase: SupabaseClient;
  applications: number;
  unreadMessages: number;
  /** To name the van in a driver's delay report. */
  drivers?: { id: string; full_name: string; usual_vehicle_id?: string | null }[];
  coasters?: { id: string; coaster_number: string }[];
  canSeeMoney: boolean;
  onOpenTab: (tab: string) => void;
  /** Show Approve / Decline for driver leave right here. */
  canDecideLeave?: boolean;
  /** Called once there is something to show (last visit's numbers or fresh ones). */
  onReady?: () => void;
  /** Driver problems marked handled since this loaded. */
  handledProblems?: string[];
}) {
  const adminId = useAdminId(supabase);
  const [leaves, setLeaves] = useState<PendingLeave[]>([]);
  const [deciding, setDeciding] = useState<string | null>(null);
  const [leaveNote, setLeaveNote] = useState('');
  const [counts, setCounts] = useState<Counts>(EMPTY);
  const [loaded, setLoaded] = useState(false);
  const [reportedProblems, setProblems] = useState<DriverProblem[]>([]);
  const problems = reportedProblems.filter((problem) => !handledProblems.includes(problem.id));
  const [showAll, setShowAll] = useState(false);
  const [showLeave, setShowLeave] = useState(false);
  useEffect(() => {
    if (loaded) onReady?.();
  }, [loaded, onReady]);

  // Last visit's numbers first (after mount: localStorage isn't there on the server).
  useEffect(() => {
    const last = cached();
    if (!last) return;
    /* eslint-disable react-hooks/set-state-in-effect */
    setCounts(last.counts);
    setLeaves(last.leaves);
    setLoaded(true);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, []);

  useEffect(() => {
    const today = getPakistanDate();
    const count = (result: { count: number | null; error: unknown }) => (result.error ? 0 : (result.count ?? 0));
    const settings = fetchOperationsSettings(supabase).then((value) => value ?? DEFAULT_OPERATIONS_SETTINGS);
    void Promise.all([
      canSeeMoney ? pendingReceiptCount(supabase) : Promise.resolve({ count: 0, error: null }),
      supabase.from('student_strikes').select('id', { count: 'exact', head: true }).eq('status', 'appealed'),
      // The count and the first three requests in one go when they're shown here.
      canDecideLeave
        ? supabase.from('driver_leave_requests').select('id, start_date, end_date, reason, drivers(full_name)', { count: 'exact' }).eq('status', 'pending').order('start_date').limit(3)
        : supabase.from('driver_leave_requests').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
      supabase.from('student_strikes').select('student_id, strike_date, points, status').gte('strike_date', `${today.slice(0, 7)}-01`).limit(5000),
      supabase.from('incidents').select('id', { count: 'exact', head: true }).neq('status', 'closed'),
      supabase.from('extra_ride_requests').select('id', { count: 'exact', head: true }).eq('status', 'waiting').gt('ride_date', today),
      // Extra days already ridden with a fee still to collect (needs the extra-day fee update).
      supabase.from('extra_ride_requests').select('id', { count: 'exact', head: true }).eq('status', 'given').lt('ride_date', today).not('fee', 'is', null).is('fee_paid_at', null),
      canSeeMoney ? overdueFees(supabase, today, settings) : Promise.resolve(0),
      todayProblems(supabase, today),
      // Days already published where a run had no seat left (needs the runs update).
      supabase.from('run_riders').select('id', { count: 'exact', head: true }).gte('run_date', today).eq('status', 'booked').is('trip_id', null),
      // These three need the longer-bookings update.
      fetchMissedRiders(supabase),
      notBooked(supabase, today, settings),
      fetchFullRuns(supabase, addDays(today, 1), addDays(today, 7)),
      // Missed van with no later seat today (needs 20261224000000_admin_alerts_and_photo).
      supabase.from('run_riders').select('id, profiles(full_name)').eq('run_date', today).not('missed_no_seat_at', 'is', null).is('missed_resolved_at', null).limit(50),
      // Driver headcount vs riders marked boarded today.
      supabase.from('run_trips').select('id, headcount').eq('run_date', today).not('headcount', 'is', null).limit(200),
      supabase.from('run_riders').select('trip_id').eq('run_date', today).eq('status', 'boarded').not('trip_id', 'is', null).limit(5000),
    ]).then(([receipts, appeals, leave, strikes, incidents, extras, fees, overdue, reported, noVan, missed, unbooked, full, missedNoSeatRes, countedTripsRes, boardedTodayRes]) => {
      setProblems(((reported.data ?? []) as DriverProblem[]).filter((row) => !row.resolved_at));
      const freshLeaves = !canDecideLeave || leave.error ? null : ((leave.data ?? []) as unknown as PendingLeave[]);
      if (freshLeaves) setLeaves(freshLeaves);
      const byStudent = new Map<string, Pick<Strike, 'strike_date' | 'points' | 'status'>[]>();
      if (!strikes.error) {
        for (const row of (strikes.data ?? []) as Strike[]) {
          const list = byStudent.get(row.student_id) ?? [];
          list.push(row);
          byStudent.set(row.student_id, list);
        }
      }
      const risk = [...byStudent.values()].filter((list) => monthScore(list, today) < CALL_BELOW).length;
      const missedNoSeatRows = missedNoSeatRes.error ? [] : ((missedNoSeatRes.data ?? []) as unknown as { id: string; profiles: { full_name: string | null } | { full_name: string | null }[] | null }[]);
      const firstMissedProfile = missedNoSeatRows[0]?.profiles;
      const missedNoSeatName = (Array.isArray(firstMissedProfile) ? firstMissedProfile[0]?.full_name : firstMissedProfile?.full_name) ?? undefined;
      const boardedByTrip = new Map<string, number>();
      if (!boardedTodayRes.error) {
        for (const row of (boardedTodayRes.data ?? []) as { trip_id: string | null }[]) {
          if (row.trip_id) boardedByTrip.set(row.trip_id, (boardedByTrip.get(row.trip_id) ?? 0) + 1);
        }
      }
      const headcountMismatch = countedTripsRes.error
        ? 0
        : ((countedTripsRes.data ?? []) as { id: string; headcount: number | null }[]).filter((trip) => trip.headcount !== null && (boardedByTrip.get(trip.id) ?? 0) !== trip.headcount).length;
      const fresh: Counts = { receipts: count(receipts), appeals: count(appeals), leave: count(leave), risk, incidents: count(incidents), extras: count(extras), fees: count(fees), overdue, noVan: count(noVan), missed: missed.data.length, notBooked: unbooked, fullVans: full.data.length, fullVan: full.data[0] && fullRunText(full.data[0]), missedNoSeat: missedNoSeatRows.length, missedNoSeatName, headcountMismatch };
      setCounts(fresh);
      setLoaded(true);
      try {
        localStorage.setItem(CACHE_KEY, JSON.stringify({ counts: fresh, leaves: freshLeaves ?? [] }));
      } catch {
        // Storage full or blocked: just load fresh next time.
      }
    });
  }, [canDecideLeave, canSeeMoney, supabase]);

  const decide = async (leave: PendingLeave, status: 'approved' | 'declined') => {
    setDeciding(leave.id);
    setLeaveNote('');
    const { error } = await supabase
      .from('driver_leave_requests')
      .update({ status, decided_by: adminId, decided_at: new Date().toISOString() })
      .eq('id', leave.id)
      .eq('status', 'pending');
    setDeciding(null);
    if (error) {
      setLeaveNote('Could not save. Try again.');
      return;
    }
    setLeaves((list) => list.filter((row) => row.id !== leave.id));
    setCounts((current) => ({ ...current, leave: Math.max(0, current.leave - 1) }));
    setLeaveNote(status === 'approved' ? `Approved. Plan another driver for ${driverName(leave)} on those days.` : 'Declined.');
  };

  const problemDetail = (() => {
    const first = problems[0];
    if (!first) return undefined;
    const driver = drivers.find((row) => row.id === first.driver_id);
    const van = coasters.find((row) => row.id === driver?.usual_vehicle_id)?.coaster_number;
    return [van ?? driver?.full_name, PROBLEM_LABELS[first.problem_type ?? 'other']].filter(Boolean).join(' · ');
  })();
  const ridersTold = problems.every((problem) => problem.riders_notified > 0);

  const items: Item[] = [
    { key: 'incidents', tab: 'safety', icon: 'shield', count: counts.incidents, one: 'safety report or SOS open', many: 'safety reports or SOS open', tone: 'bad', action: 'Open log' },
    { key: 'problems', tab: 'overview', icon: 'alert', count: problems.length, one: 'driver delay alert', many: 'driver delay alerts', tone: 'bad', action: ridersTold ? 'See report' : 'Notify riders', detail: problemDetail },
    { key: 'missedNoSeat', tab: 'board', icon: 'phone', count: counts.missedNoSeat, one: 'student missed their van with no seat', many: 'students missed their van with no seat', tone: 'bad', action: 'Open Board', detail: counts.missedNoSeatName },
    { key: 'headcountMismatch', tab: 'board', icon: 'users', count: counts.headcountMismatch, one: 'van head count doesn’t match the list', many: 'van head counts don’t match the list', tone: 'bad', action: 'Check Board' },
    { key: 'noVan', tab: 'board', icon: 'bus', count: counts.noVan, one: 'ride without a van', many: 'rides without a van', tone: 'bad', action: 'Open Board' },
    { key: 'fullVans', tab: 'schedule', icon: 'seat', count: counts.fullVans, one: 'van too full in the next 7 days', many: 'vans too full in the next 7 days', tone: 'bad', action: 'See which', detail: counts.fullVan },
    { key: 'notBooked', tab: 'schedule', icon: 'calendar', count: counts.notBooked, one: 'student hasn’t booked this week’s rides', many: 'students haven’t booked this week’s rides', tone: 'warn', action: 'See who' },
    { key: 'missed', tab: 'attendance', icon: 'flag', count: counts.missed, one: 'student books but doesn’t come', many: 'students book but don’t come', tone: 'warn', action: 'See who' },
    { key: 'receipts', tab: 'receipts', icon: 'receipt', count: counts.receipts, one: 'payment receipt to check', many: 'payment receipts to check', tone: 'warn', action: 'Review queue' },
    { key: 'apps', tab: 'applications', icon: 'users', count: applications, one: 'new application', many: 'new applications', tone: 'info', action: 'Approve' },
    { key: 'msgs', tab: 'messages', icon: 'chat', count: unreadMessages, one: 'unread message', many: 'unread messages', tone: 'info', action: 'Reply' },
    { key: 'leave', tab: 'leave', icon: 'calendar', count: counts.leave, one: 'driver leave request', many: 'driver leave requests', tone: 'warn', action: canDecideLeave && leaves.length > 0 ? 'Decide here' : 'See dates' },
    { key: 'overdue', tab: 'fees', icon: 'wallet', count: counts.overdue, one: 'unpaid fee past the days to pay', many: 'unpaid fees past the days to pay', tone: 'warn', action: 'See who' },
    { key: 'appeals', tab: 'punctuality', icon: 'flag', count: counts.appeals, one: 'score appeal', many: 'score appeals', tone: 'warn', action: 'Decide' },
    { key: 'risk', tab: 'punctuality', icon: 'phone', count: counts.risk, one: `student with a score under ${CALL_BELOW} to call`, many: `students with a score under ${CALL_BELOW} to call`, tone: 'bad', action: 'See who' },
    { key: 'extras', tab: 'extra-rides', icon: 'seat', count: counts.extras, one: 'student waiting for an extra ride', many: 'students waiting for an extra ride', tone: 'info', action: 'Find a seat' },
    { key: 'fees', tab: 'extra-rides', icon: 'receipt', count: counts.fees, one: 'extra-day fee not paid yet', many: 'extra-day fees not paid yet', tone: 'warn', action: 'See who' },
  ];
  const waiting = items.filter((item) => item.count > 0);
  const shown = showAll ? waiting : waiting.slice(0, FIRST);

  const open = (item: Item) => {
    if (item.key === 'leave' && canDecideLeave && leaves.length > 0) setShowLeave((value) => !value);
    else if (item.key === 'problems') {
      if (ridersTold) document.getElementById('driver-problems')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      else onOpenTab('announcements');
    } else onOpenTab(item.tab);
  };

  const tone = { warn: 'text-amber-200 bg-amber-400/10', bad: 'text-red-200 bg-red-500/10', info: 'text-sky-200 bg-sky-500/10' };

  return (
    <section aria-labelledby="needs-you-title">
      <div className="mb-2.5 flex min-h-7 items-center justify-between gap-3">
        <h2 id="needs-you-title" className="text-[15px] font-semibold text-white">
          Needs you{loaded && waiting.length > 0 ? ` — ${waiting.length} item${waiting.length === 1 ? '' : 's'}` : ''}
        </h2>
        {loaded && waiting.length === 0 && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-200">
            <Icon name="check" size={14} /> All clear
          </span>
        )}
        {waiting.length > FIRST && (
          <button type="button" onClick={() => setShowAll((value) => !value)} className="min-h-7 rounded-md px-2 text-xs font-medium text-yellow-300 hover:bg-white/[0.04]">
            {showAll ? 'Show fewer' : `Show ${waiting.length - FIRST} more`}
          </button>
        )}
      </div>
      {!loaded ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((index) => (
            <span key={index} className="h-[58px] animate-pulse rounded-xl bg-zinc-800/60" />
          ))}
        </div>
      ) : waiting.length === 0 ? (
        <p className="rounded-xl border border-zinc-800 bg-zinc-900/80 px-4 py-4 text-sm text-zinc-400">Nothing is waiting on you right now.</p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {shown.map((item, index) => (
            <li key={item.key} className="ee-enter" style={{ animationDelay: `${index * 40}ms` }}>
              <button
                type="button"
                aria-expanded={item.key === 'leave' && canDecideLeave && leaves.length > 0 ? showLeave : undefined}
                onClick={() => open(item)}
                className="group flex min-h-[58px] w-full items-center gap-3 rounded-xl border border-zinc-800 bg-zinc-900/80 px-3 py-2.5 text-left transition hover:border-zinc-600"
              >
                <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ${tone[item.tone]}`}>
                  <Icon name={item.icon} size={17} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[13.5px] leading-snug text-zinc-100">
                    <span className="font-semibold text-white">{item.count}</span> {item.count === 1 ? item.one : item.many}
                  </span>
                  {item.detail && <span className="block truncate text-xs text-zinc-400">{item.detail}</span>}
                </span>
                <span className={`shrink-0 whitespace-nowrap rounded-md border px-2.5 py-1 text-xs font-medium transition ${index === 0 ? 'border-yellow-400/40 bg-yellow-400/10 text-yellow-200' : 'border-zinc-700 text-zinc-200 group-hover:border-zinc-500'}`}>
                  {item.action} <span aria-hidden="true">→</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {loaded && showLeave && leaves.length > 0 && (
        <div className="ee-enter mt-3 rounded-xl border border-zinc-800 bg-zinc-900/80 p-3.5">
          <p className="text-xs font-medium text-zinc-400">Driver leave requests</p>
          <ul className="mt-2 grid gap-2">
            {leaves.map((leave) => (
              <li key={leave.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-zinc-800 bg-zinc-950/60 p-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-white">{driverName(leave)}</p>
                  <p className="text-xs text-zinc-400">
                    {shortDate(leave.start_date)}
                    {leave.end_date !== leave.start_date ? ` to ${shortDate(leave.end_date)}` : ''}
                    {leave.reason ? ` · ${leave.reason}` : ''}
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={deciding === leave.id}
                    onClick={() => void decide(leave, 'approved')}
                    className="min-h-10 rounded-lg bg-emerald-500/15 px-3 text-sm font-semibold text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-50"
                  >
                    Approve
                  </button>
                  <button
                    type="button"
                    disabled={deciding === leave.id}
                    onClick={() => void decide(leave, 'declined')}
                    className="min-h-10 rounded-lg border border-zinc-700 px-3 text-sm font-semibold text-zinc-200 hover:border-zinc-500 disabled:opacity-50"
                  >
                    Decline
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
      {leaveNote && (
        <p role="status" className="mt-3 text-sm text-zinc-300">
          {leaveNote}
        </p>
      )}
    </section>
  );
}
