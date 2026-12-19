'use client';

import { useEffect, useState, type ReactNode } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { monthCosts, type OfficeCost, type VanCost } from '@/lib/admin/month-costs';
import { monthLabel, Pill, pkr } from './kit';
import { panel } from './ui';

type MonthMoney = { collected: number; costs: ReturnType<typeof monthCosts> };

/** Fees received and costs for one month ("2026-12-01"). Asks again when `version` changes. */
export function useMonthMoney(supabase: SupabaseClient, month: string, version: number) {
  const [data, setData] = useState<MonthMoney | null>(null);
  useEffect(() => {
    let cancelled = false;
    const [year, number] = month.split('-').map(Number);
    const next = new Date(Date.UTC(year, number, 1)).toISOString().slice(0, 10);
    void Promise.all([
      supabase.from('fee_payments').select('amount').gte('paid_on', month).lt('paid_on', next).limit(10000),
      supabase.from('vehicle_expenses').select('kind, amount_pkr').gte('expense_date', month).lt('expense_date', next).limit(10000),
      // Accounting stores the month as "December 2026".
      supabase.from('expenses').select('category, amount').eq('month', monthLabel(month)).limit(10000),
    ]).then(([payments, vans, office]) => {
      if (cancelled || payments.error) return;
      setData({
        collected: (payments.data ?? []).reduce((sum, row) => sum + Number(row.amount), 0),
        costs: monthCosts((vans.data ?? []) as VanCost[], (office.data ?? []) as OfficeCost[]),
      });
    });
    return () => {
      cancelled = true;
    };
  }, [month, supabase, version]);
  return data;
}

function Tile({ label, value, children }: { label: string; value: string; children: ReactNode }) {
  return (
    <div className={`${panel} min-w-0 p-3.5 sm:p-4`}>
      <p className="text-xs text-zinc-400 sm:text-[13px]">{label}</p>
      <p className="ee-mono mt-1 truncate text-[17px] font-semibold text-white sm:text-xl xl:text-2xl">{value}</p>
      <div className="mt-2 min-h-6 text-xs text-zinc-400">{children}</div>
    </div>
  );
}

/** The month in four numbers, over the receipts queue. */
export function MonthTiles({ money, month, pending }: { money: MonthMoney | null; month: string; pending: { count: number; amount: number } }) {
  const name = monthLabel(month).split(' ')[0];
  const profit = money ? money.collected - money.costs.total : 0;
  const share = (part: number) => (money && money.collected > 0 ? Math.round((part / money.collected) * 100) : null);
  return (
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      <Tile label={`${name} collected`} value={money ? pkr(money.collected) : '…'}>
        Fees received so far
      </Tile>
      <Tile label="Waiting to be checked" value={pkr(pending.amount)}>
        {pending.count > 0 ? <Pill tone="warn">{`${pending.count} receipt${pending.count === 1 ? '' : 's'}`}</Pill> : 'Nothing waiting'}
      </Tile>
      <Tile label={`${name} expenses`} value={money ? pkr(money.costs.total) : '…'}>
        {money && share(money.costs.total) !== null ? `${share(money.costs.total)}% of what was collected` : 'Vans and office'}
      </Tile>
      <Tile label="Left after expenses" value={money ? pkr(profit) : '…'}>
        {money && share(profit) !== null ? <span className={profit >= 0 ? 'text-emerald-300' : 'text-red-300'}>{share(profit)}% margin</span> : 'Once fees come in'}
      </Tile>
    </div>
  );
}

const COST_COLOUR: Record<string, string> = { fuel: 'bg-[#2fa97c]', pay: 'bg-yellow-400', repair: 'bg-[#e0743a]', tolls: 'bg-[#38a3b8]', rent: 'bg-[#8b7bd8]', other: 'bg-zinc-600' };

/** Where the month's money went, as one bar. */
export function CostBreakdown({ money, month }: { money: MonthMoney | null; month: string }) {
  const { total, lines } = money?.costs ?? { total: 0, lines: [] };
  const share = (amount: number) => (amount / Math.max(total, 1)) * 100;
  return (
    <section aria-labelledby="costs-title" className={`${panel} p-4`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="costs-title" className="text-[15px] font-semibold text-white">
          Expense breakdown <span className="font-normal text-zinc-400">— {monthLabel(month).split(' ')[0]}</span>
        </h2>
        <p className="text-[13px] text-zinc-400">
          Total <span className="ee-mono font-semibold text-white">{money ? pkr(total) : '…'}</span>
        </p>
      </div>
      {!money ? (
        <span className="mt-4 block h-16 animate-pulse rounded-lg bg-zinc-800/60" />
      ) : lines.length === 0 ? (
        <p className="mt-3 text-sm text-zinc-400">No expenses recorded this month.</p>
      ) : (
        <>
          <div aria-hidden="true" className="mt-4 flex h-2.5 gap-0.5 overflow-hidden rounded-full">
            {lines.map((line) => (
              <span key={line.key} className={COST_COLOUR[line.key]} style={{ width: `${share(line.amount)}%` }} />
            ))}
          </div>
          <dl className="mt-4 grid gap-x-8 gap-y-2.5 text-[13px] sm:grid-cols-2">
            {lines.map((line) => (
              <div key={line.key} className="flex items-center justify-between gap-3">
                <dt className="flex items-center gap-2 text-zinc-300">
                  <span aria-hidden="true" className={`h-2 w-2 rounded-full ${COST_COLOUR[line.key]}`} />
                  {line.label}
                </dt>
                <dd className="ee-mono text-white">
                  {pkr(line.amount)} <span className="text-zinc-400">({Math.round(share(line.amount))}%)</span>
                </dd>
              </div>
            ))}
          </dl>
          <p className="mt-3 text-xs text-zinc-400">Driver logs plus what the office adds in Accounting.</p>
        </>
      )}
    </section>
  );
}
