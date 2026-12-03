'use client';

import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import Icon, { type IconName } from '@/components/ui/icons';
import { getPakistanDate } from '@/lib/date/pakistan';
import { rollingPoints, type Strike } from '@/lib/punctuality';
import { card } from './ui';

type Item = { key: string; tab: string; icon: IconName; count: number; one: string; many: string; tone: 'warn' | 'bad' | 'info' };

const addDays = (iso: string, days: number) => {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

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
}: {
  supabase: SupabaseClient;
  applications: number;
  unreadMessages: number;
  canSeeMoney: boolean;
  onOpenTab: (tab: string) => void;
}) {
  const [counts, setCounts] = useState({ receipts: 0, appeals: 0, leave: 0, risk: 0, pauses: 0 });
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const today = getPakistanDate();
    const count = (result: { count: number | null; error: unknown }) => (result.error ? 0 : (result.count ?? 0));
    void Promise.all([
      canSeeMoney ? supabase.from('fee_receipts').select('id', { count: 'exact', head: true }).eq('status', 'pending') : Promise.resolve({ count: 0, error: null }),
      supabase.from('student_strikes').select('id', { count: 'exact', head: true }).eq('status', 'appealed'),
      supabase.from('driver_leave_requests').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
      supabase.from('student_strikes').select('student_id, strike_date, points, status').gte('strike_date', addDays(today, -30)).limit(5000),
      supabase.from('seat_pauses').select('id', { count: 'exact', head: true }).like('reason', 'Paused automatically%').gte('end_date', today),
    ]).then(([receipts, appeals, leave, strikes, pauses]) => {
      const byStudent = new Map<string, Pick<Strike, 'strike_date' | 'points' | 'status'>[]>();
      if (!strikes.error) {
        for (const row of (strikes.data ?? []) as Strike[]) {
          const list = byStudent.get(row.student_id) ?? [];
          list.push({ ...row, points: Number(row.points) });
          byStudent.set(row.student_id, list);
        }
      }
      const risk = [...byStudent.values()].filter((list) => rollingPoints(list, today) >= 5).length;
      setCounts({ receipts: count(receipts), appeals: count(appeals), leave: count(leave), risk, pauses: count(pauses) });
      setLoaded(true);
    });
  }, [canSeeMoney, supabase]);

  const items: Item[] = [
    { key: 'apps', tab: 'applications', icon: 'clipboard', count: applications, one: 'new application', many: 'new applications', tone: 'info' },
    { key: 'msgs', tab: 'messages', icon: 'chat', count: unreadMessages, one: 'unread message', many: 'unread messages', tone: 'info' },
    { key: 'receipts', tab: 'receipts', icon: 'receipt', count: counts.receipts, one: 'payment receipt to check', many: 'payment receipts to check', tone: 'warn' },
    { key: 'leave', tab: 'leave', icon: 'calendar', count: counts.leave, one: 'driver leave request', many: 'driver leave requests', tone: 'warn' },
    { key: 'appeals', tab: 'punctuality', icon: 'flag', count: counts.appeals, one: 'strike appeal', many: 'strike appeals', tone: 'warn' },
    { key: 'risk', tab: 'punctuality', icon: 'phone', count: counts.risk, one: 'student at 5+ strikes to call', many: 'students at 5+ strikes to call', tone: 'bad' },
    { key: 'pauses', tab: 'punctuality', icon: 'alert', count: counts.pauses, one: 'seat paused automatically', many: 'seats paused automatically', tone: 'bad' },
  ];
  const waiting = items.filter((item) => item.count > 0);

  const tone = { warn: 'text-amber-200 bg-amber-400/10', bad: 'text-red-200 bg-red-500/10', info: 'text-sky-200 bg-sky-500/10' };

  return (
    <section className={card} aria-labelledby="needs-you-title">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-yellow-300">Today</p>
          <h2 id="needs-you-title" className="mt-1 text-xl font-semibold text-white">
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
    </section>
  );
}
