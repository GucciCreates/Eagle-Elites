'use client';

import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import Icon, { type IconName } from '@/components/ui/icons';
import { getPakistanDate } from '@/lib/date/pakistan';
import { rollingPoints, type Strike } from '@/lib/punctuality';
import { feeTimeliness } from '@/lib/admin/metrics';
import { fetchOperationsSettings } from '@/lib/settings/operations';
import { card } from './ui';
import { shortDate, useAdminId } from './kit';

type Counts = { receipts: number; appeals: number; leave: number; risk: number; pauses: number; incidents: number; extras: number; fees: number; overdue: number };
const EMPTY: Counts = { receipts: 0, appeals: 0, leave: 0, risk: 0, pauses: 0, incidents: 0, extras: 0, fees: 0, overdue: 0 };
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

type Item = { key: string; tab: string; icon: IconName; count: number; one: string; many: string; tone: 'warn' | 'bad' | 'info' };

const addDays = (iso: string, days: number) => {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

/**
 * Active riders whose fee for this month isn't in yet, after the due day
 * (Settings). Same rule as Insights › Late fees: a recorded payment or an
 * accepted receipt counts.
 */
async function overdueFees(supabase: SupabaseClient, today: string) {
  const month = `${today.slice(0, 7)}-01`;
  const [riders, payments, receipts, settings] = await Promise.all([
    supabase.from('profiles').select('id, full_name').eq('role', 'student').eq('status', 'active').limit(5000),
    supabase.from('fee_payments').select('student_id, recorded_at').eq('fee_month', month).limit(5000),
    supabase.from('fee_receipts').select('student_id, created_at').eq('fee_month', month).eq('status', 'accepted').limit(5000),
    fetchOperationsSettings(supabase),
  ]);
  if (riders.error || payments.error) return 0;
  return feeTimeliness({
    students: riders.data ?? [],
    payments: payments.data ?? [],
    receipts: receipts.error ? [] : (receipts.data ?? []),
    month: month.slice(0, 7),
    dueDay: settings?.fee_due_day ?? 2,
    today,
  }).overdue;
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
  canSeeMoney,
  onOpenTab,
  canDecideLeave = false,
  onReady,
}: {
  supabase: SupabaseClient;
  applications: number;
  unreadMessages: number;
  canSeeMoney: boolean;
  onOpenTab: (tab: string) => void;
  /** Show Approve / Decline for driver leave right here. */
  canDecideLeave?: boolean;
  /** Called once there is something to show (last visit's numbers or fresh ones). */
  onReady?: () => void;
}) {
  const adminId = useAdminId(supabase);
  const [leaves, setLeaves] = useState<PendingLeave[]>([]);
  const [deciding, setDeciding] = useState<string | null>(null);
  const [leaveNote, setLeaveNote] = useState('');
  const [counts, setCounts] = useState<Counts>(EMPTY);
  const [loaded, setLoaded] = useState(false);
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
    void Promise.all([
      canSeeMoney ? supabase.from('fee_receipts').select('id', { count: 'exact', head: true }).eq('status', 'pending') : Promise.resolve({ count: 0, error: null }),
      supabase.from('student_strikes').select('id', { count: 'exact', head: true }).eq('status', 'appealed'),
      supabase.from('driver_leave_requests').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
      supabase.from('student_strikes').select('student_id, strike_date, points, status').gte('strike_date', addDays(today, -30)).limit(5000),
      supabase.from('seat_pauses').select('id', { count: 'exact', head: true }).like('reason', 'Paused automatically%').gte('end_date', today),
      canDecideLeave
        ? supabase.from('driver_leave_requests').select('id, start_date, end_date, reason, drivers(full_name)').eq('status', 'pending').order('start_date').limit(3)
        : Promise.resolve({ data: [], error: null }),
      supabase.from('incidents').select('id', { count: 'exact', head: true }).neq('status', 'closed'),
      supabase.from('extra_ride_requests').select('id', { count: 'exact', head: true }).eq('status', 'waiting').gt('ride_date', today),
      // Extra days already ridden with a fee still to collect (needs the extra-day fee update).
      supabase.from('extra_ride_requests').select('id', { count: 'exact', head: true }).eq('status', 'given').lt('ride_date', today).not('fee', 'is', null).is('fee_paid_at', null),
      canSeeMoney ? overdueFees(supabase, today) : Promise.resolve(0),
    ]).then(([receipts, appeals, leave, strikes, pauses, leaveRows, incidents, extras, fees, overdue]) => {
      const freshLeaves = leaveRows.error ? null : ((leaveRows.data ?? []) as unknown as PendingLeave[]);
      if (freshLeaves) setLeaves(freshLeaves);
      const byStudent = new Map<string, Pick<Strike, 'strike_date' | 'points' | 'status'>[]>();
      if (!strikes.error) {
        for (const row of (strikes.data ?? []) as Strike[]) {
          const list = byStudent.get(row.student_id) ?? [];
          list.push({ ...row, points: Number(row.points) });
          byStudent.set(row.student_id, list);
        }
      }
      const risk = [...byStudent.values()].filter((list) => rollingPoints(list, today) >= 5).length;
      const fresh: Counts = { receipts: count(receipts), appeals: count(appeals), leave: count(leave), risk, pauses: count(pauses), incidents: count(incidents), extras: count(extras), fees: count(fees), overdue };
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

  const items: Item[] = [
    { key: 'incidents', tab: 'safety', icon: 'shield', count: counts.incidents, one: 'safety report or SOS open', many: 'safety reports or SOS open', tone: 'bad' },
    { key: 'apps', tab: 'applications', icon: 'clipboard', count: applications, one: 'new application', many: 'new applications', tone: 'info' },
    { key: 'msgs', tab: 'messages', icon: 'chat', count: unreadMessages, one: 'unread message', many: 'unread messages', tone: 'info' },
    { key: 'overdue', tab: 'fees', icon: 'receipt', count: counts.overdue, one: 'rider’s fee past the due day', many: 'riders’ fees past the due day', tone: 'warn' },
    { key: 'receipts', tab: 'receipts', icon: 'receipt', count: counts.receipts, one: 'payment receipt to check', many: 'payment receipts to check', tone: 'warn' },
    { key: 'leave', tab: 'leave', icon: 'calendar', count: counts.leave, one: 'driver leave request', many: 'driver leave requests', tone: 'warn' },
    { key: 'appeals', tab: 'punctuality', icon: 'flag', count: counts.appeals, one: 'strike appeal', many: 'strike appeals', tone: 'warn' },
    { key: 'risk', tab: 'punctuality', icon: 'phone', count: counts.risk, one: 'student at 5+ strikes to call', many: 'students at 5+ strikes to call', tone: 'bad' },
    { key: 'extras', tab: 'extra-rides', icon: 'seat', count: counts.extras, one: 'student waiting for an extra ride', many: 'students waiting for an extra ride', tone: 'info' },
    { key: 'fees', tab: 'extra-rides', icon: 'receipt', count: counts.fees, one: 'extra-day fee not paid yet', many: 'extra-day fees not paid yet', tone: 'warn' },
    { key: 'pauses', tab: 'punctuality', icon: 'alert', count: counts.pauses, one: 'seat paused automatically', many: 'seats paused automatically', tone: 'bad' },
  ];
  const waiting = items.filter((item) => item.count > 0);

  const tone = { warn: 'text-amber-200 bg-amber-400/10', bad: 'text-red-200 bg-red-500/10', info: 'text-sky-200 bg-sky-500/10' };

  return (
    <section className={card} aria-labelledby="needs-you-title">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 id="needs-you-title" className="text-xl font-semibold text-white">
            Needs you
          </h2>
        </div>
        {loaded && waiting.length === 0 && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-200">
            <Icon name="check" size={14} /> All clear
          </span>
        )}
      </div>
      {!loaded ? (
        <div className="mt-4 grid gap-2 sm:grid-cols-2">
          {[0, 1].map((index) => (
            <span key={index} className="h-14 animate-pulse rounded-xl bg-zinc-800/60" />
          ))}
        </div>
      ) : waiting.length === 0 ? (
        <p className="mt-3 text-sm text-zinc-400">Nothing is waiting on you right now.</p>
      ) : (
        <ul className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {waiting.map((item, index) => (
            <li key={item.key} className="ee-enter" style={{ animationDelay: `${index * 40}ms` }}>
              <button
                type="button"
                onClick={() => onOpenTab(item.tab)}
                className="flex min-h-14 w-full items-center gap-3 rounded-xl border border-zinc-800 bg-zinc-950/60 px-3 text-left transition hover:border-yellow-400/50"
              >
                <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg ${tone[item.tone]}`}>
                  <Icon name={item.icon} size={18} />
                </span>
                <span className="min-w-0 flex-1 text-sm text-zinc-200">
                  <span className="ee-mono font-semibold text-white">{item.count}</span>{' '}
                  {item.count === 1 ? item.one : item.many}
                </span>
                <Icon name="arrow-right" size={16} className="shrink-0 text-zinc-500" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {loaded && leaves.length > 0 && (
        <div className="mt-4 border-t border-zinc-800 pt-4">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-zinc-400">Driver leave · decide here</p>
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
