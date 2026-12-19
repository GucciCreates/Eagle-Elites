'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { getPakistanDate } from '@/lib/date/pakistan';
import { demandBy, EXIT_REASONS, exitReasonOf, routeProfit, type ExitReason } from '@/lib/insights';
import { Empty, monthLabel, Panel, Pill, pkr, Segmented, Stat } from './kit';

const monthsBack = (count: number) => {
  const today = getPakistanDate();
  return Array.from({ length: count }, (_, index) => {
    const date = new Date(`${today.slice(0, 7)}-01T00:00:00Z`);
    date.setUTCMonth(date.getUTCMonth() - index);
    return date.toISOString().slice(0, 10);
  });
};
const nextMonth = (iso: string) => {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + 1);
  return date.toISOString().slice(0, 10);
};

/** Money › Profit by route: fees received minus van costs, per route, per month. */
export function ProfitTab() {
  const [supabase] = useState(() => createClient());
  const months = useMemo(() => monthsBack(3), []);
  const [month, setMonth] = useState(months[0]);
  const [data, setData] = useState<Parameters<typeof routeProfit>[0] | null>(null);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([
      supabase.from('routes').select('id, name').order('name'),
      supabase.from('fee_payments').select('student_id, amount').gte('paid_on', month).lt('paid_on', nextMonth(month)).limit(10000),
      supabase.from('profiles').select('id, route_id').eq('role', 'student').limit(10000),
      supabase.from('vehicle_expenses').select('coaster_id, amount_pkr').gte('expense_date', month).lt('expense_date', nextMonth(month)).limit(10000),
      supabase.from('coasters').select('id, default_route_id'),
    ]).then(([routes, payments, students, expenses, vans]) => {
      if (cancelled) return;
      setData({
        routes: (routes.data ?? []) as { id: string; name: string }[],
        payments: ((payments.data ?? []) as { student_id: string; amount: number }[]).map((row) => ({ ...row, amount: Number(row.amount) })),
        studentRoute: new Map(((students.data ?? []) as { id: string; route_id: string | null }[]).map((row) => [row.id, row.route_id])),
        expenses: expenses.error ? [] : ((expenses.data ?? []) as { coaster_id: string | null; amount_pkr: number }[]),
        vanRoute: new Map(((vans.data ?? []) as { id: string; default_route_id: string | null }[]).map((row) => [row.id, row.default_route_id])),
      });
    });
    return () => {
      cancelled = true;
    };
  }, [month, supabase]);

  const rows = useMemo(() => (data ? routeProfit(data) : []), [data]);
  const total = rows.reduce((sum, row) => ({ revenue: sum.revenue + row.revenue, costs: sum.costs + row.costs }), { revenue: 0, costs: 0 });
  const best = Math.max(1, ...rows.map((row) => Math.abs(row.margin)));

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Stat label="Fees received" value={data ? pkr(total.revenue) : '…'} tone="text-emerald-300" icon="wallet" />
        <Stat label="Van costs" value={data ? pkr(total.costs) : '…'} icon="fuel" />
        <Stat label="Left over" value={data ? pkr(total.revenue - total.costs) : '…'} tone={total.revenue - total.costs < 0 ? 'text-red-300' : 'text-white'} icon="chart" />
      </div>
      <Panel
        id="profit-title"
        eyebrow="Owner and accounts"
        title="Profit by route"
        hint="Fees received in the month, minus fuel, repairs and other costs of each route's usual van. Salaries and rent aren't taken off here; they are in Accounting."
        action={<Segmented label="Month" value={month} onChange={setMonth} options={months.map((key) => ({ key, label: monthLabel(key).split(' ')[0] }))} />}
      >
        {!data ? (
          <p className="text-sm text-zinc-500">Loading…</p>
        ) : rows.length === 0 ? (
          <Empty>No routes yet.</Empty>
        ) : (
          <ul className="space-y-2">
            {rows.map((row) => (
              <li key={row.routeId ?? 'none'} className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-3">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                  <p className="min-w-0 flex-1 truncate text-sm font-semibold text-white">{row.name}</p>
                  <Pill tone={row.margin > 0 ? 'good' : row.margin < 0 ? 'bad' : 'muted'}>{pkr(row.margin)}</Pill>
                </div>
                <p className="mt-1 text-xs text-zinc-400">
                  {row.students} paid · {pkr(row.revenue)} in · {pkr(row.costs)} costs
                </p>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-zinc-800" aria-hidden="true">
                  <div className={`h-full rounded-full ${row.margin >= 0 ? 'bg-emerald-500' : 'bg-red-400'}`} style={{ width: `${(Math.abs(row.margin) / best) * 100}%` }} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <Link
        href="/admin/accounting"
        className="flex items-center justify-between gap-4 rounded-2xl border border-zinc-800 bg-zinc-900/75 p-5 transition hover:border-zinc-600"
      >
        <span className="min-w-0">
          <span className="block font-semibold text-white">Accounting</span>
          <span className="mt-0.5 block text-sm text-zinc-400">The whole month with salaries and rent, profit, and the last six months.</span>
        </span>
        <span aria-hidden="true" className="shrink-0 text-zinc-400">→</span>
      </Link>
    </div>
  );
}

/** People › Demand: where students live and study, who is waiting, and why people leave. */
export function DemandTab() {
  const [supabase] = useState(() => createClient());
  const [by, setBy] = useState<'area' | 'campus'>('area');
  const [people, setPeople] = useState<{ status: string | null; pickup_area: string | null; institution: string | null }[] | null>(null);
  const [exits, setExits] = useState<ExitReason[]>([]);

  useEffect(() => {
    const since = new Date(Date.now() - 180 * 86_400_000).toISOString();
    void Promise.all([
      supabase.from('profiles').select('status, pickup_area, institution').eq('role', 'student').limit(10000),
      supabase.from('help_messages').select('message').like('message', 'Leaving Eagle%. Reason: %').gte('created_at', since).limit(2000),
    ]).then(([profiles, messages]) => {
      setPeople((profiles.data ?? []) as { status: string | null; pickup_area: string | null; institution: string | null }[]);
      setExits(
        ((messages.data ?? []) as { message: string }[])
          .map((row) => exitReasonOf(row.message))
          .filter((reason): reason is ExitReason => reason !== null),
      );
    });
  }, [supabase]);

  const rows = useMemo(() => (people ? demandBy(people.map((person) => ({ status: person.status, area: by === 'area' ? person.pickup_area : person.institution }))) : []), [by, people]);
  const top = Math.max(1, ...rows.map((row) => row.riders + row.waiting));
  const reasons = EXIT_REASONS.map((reason) => ({ ...reason, count: exits.filter((item) => item === reason.key).length }))
    .filter((reason) => reason.count > 0)
    .sort((a, b) => b.count - a.count);

  return (
    <div className="space-y-6">
      <Panel
        id="demand-title"
        eyebrow="Where to grow"
        title="Demand"
        hint="Riding now vs. waiting to be accepted. Areas with many waiting are where a new van or route would fill fastest."
        action={<Segmented label="Group by" value={by} onChange={setBy} options={[{ key: 'area', label: 'Pickup area' }, { key: 'campus', label: 'Campus' }]} />}
      >
        {!people ? (
          <p className="text-sm text-zinc-500">Loading…</p>
        ) : rows.length === 0 ? (
          <Empty>No students yet.</Empty>
        ) : (
          <ul className="space-y-2.5">
            {rows.map((row) => (
              <li key={row.key}>
                <div className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="min-w-0 truncate text-zinc-100">{row.key}</span>
                  <span className="ee-mono shrink-0 text-xs text-zinc-400">
                    {row.riders} riding{row.waiting ? ` · ${row.waiting} waiting` : ''}
                  </span>
                </div>
                <div className="mt-1 flex h-2 overflow-hidden rounded-full bg-zinc-800" aria-hidden="true">
                  <span className="h-full bg-sky-500" style={{ width: `${(row.riders / top) * 100}%` }} />
                  <span className="h-full bg-amber-400" style={{ width: `${(row.waiting / top) * 100}%` }} />
                </div>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-4 flex flex-wrap gap-4 text-xs text-zinc-400">
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-sky-500" /> Riding
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-amber-400" /> Waiting
          </span>
        </p>
      </Panel>

      <Panel id="exit-title" eyebrow="Last 6 months" title="Why students leave" hint="From the “Leaving Eagles Elite?” question in the student app. Each answer also arrives in Messages.">
        {reasons.length === 0 ? (
          <Empty>Nobody has said they are leaving.</Empty>
        ) : (
          <ul className="space-y-2">
            {reasons.map((reason) => (
              <li key={reason.key} className="flex items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-950/60 px-3 py-2.5 text-sm">
                <span className="text-zinc-100">{reason.label}</span>
                <span className="ee-mono font-semibold text-white">{reason.count}</span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
