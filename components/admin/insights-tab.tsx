'use client';

import { useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { addDays, getPakistanDate, weekStartOf } from '@/lib/date/pakistan';
import { DEFAULT_OPERATIONS_SETTINGS, fetchOperationsSettings } from '@/lib/settings/operations';
import {
  feeTimeliness,
  noShows,
  percent,
  plannedRides,
  shiftMonth,
  signupFunnel,
  signupsIn,
  visitFunnel,
  type FeeStudent,
  type MissRow,
  type PlannedDay,
  type SignupPerson,
  type SiteVisit,
} from '@/lib/admin/metrics';
import { Empty, missingTable, monthLabel, NeedsUpdate, Panel, Pill, shortDate, Stat } from './kit';
import { ghostBtn } from './ui';
import AppErrorsPanel from './app-errors-panel';

type Person = SignupPerson & FeeStudent;
type Data = {
  people: Person[];
  planned: PlannedDay[];
  strikes: MissRow[];
  payments: { student_id: string; recorded_at: string }[];
  receipts: { student_id: string; created_at: string }[];
  dueDay: number;
  /** null until the site_visits update is applied. */
  visits: SiteVisit[] | null;
};

/** Accounts with a start date when the table records one, otherwise without. */
async function loadPeople(supabase: ReturnType<typeof createClient>) {
  const base = 'id, full_name, status, applied_at';
  const withStart = await supabase.from('profiles').select(`${base}, created_at`).eq('role', 'student').limit(5000);
  if (!withStart.error) return (withStart.data ?? []) as Person[];
  const plain = await supabase.from('profiles').select(base).eq('role', 'student').limit(5000);
  return (plain.data ?? []) as Person[];
}

/**
 * Admin › Today › Insights: how many sign up, where sign-ups stop, how often
 * riders miss the van, and who pays late. Read-only, from the app's own data.
 */
export default function InsightsTab({ canSeeMoney }: { canSeeMoney: boolean }) {
  const [supabase] = useState(() => createClient());
  const today = getPakistanDate();
  const thisMonth = today.slice(0, 7);
  const [month, setMonth] = useState(thisMonth);
  const [data, setData] = useState<Data | null>(null);
  const [loadedMonth, setLoadedMonth] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const first = `${month}-01`;
    const next = `${shiftMonth(month, 1)}-01`;
    void Promise.all([
      loadPeople(supabase),
      supabase
        .from('weekly_schedules')
        .select('week_start, day_of_week, morning_departure, evening_departure')
        .gte('week_start', weekStartOf(first))
        .lt('week_start', next)
        .limit(20000),
      supabase
        .from('student_strikes')
        .select('student_id, strike_date, kind, status, profiles(full_name)')
        .in('kind', ['no_show', 'late_cancel'])
        .gte('strike_date', first)
        .lt('strike_date', next)
        .limit(5000),
      canSeeMoney ? supabase.from('fee_payments').select('student_id, recorded_at').eq('fee_month', first).limit(5000) : null,
      canSeeMoney
        ? supabase.from('fee_receipts').select('student_id, created_at').eq('fee_month', first).eq('status', 'accepted').limit(5000)
        : null,
      fetchOperationsSettings(supabase),
      supabase.from('site_visits').select('visit_day, step, visit_id').gte('visit_day', first).lt('visit_day', next).limit(50000),
    ]).then(([people, planned, strikes, payments, receipts, settings, visits]) => {
      if (cancelled) return;
      setData({
        people,
        planned: (planned.data ?? []) as PlannedDay[],
        strikes: ((strikes.data ?? []) as unknown as (MissRow & { profiles: { full_name: string | null } | null })[]).map((row) => ({
          ...row,
          name: row.profiles?.full_name,
        })),
        payments: (payments?.data ?? []) as Data['payments'],
        receipts: (receipts?.data ?? []) as Data['receipts'],
        dueDay: settings?.fee_due_day ?? DEFAULT_OPERATIONS_SETTINGS.fee_due_day,
        visits: visits.error && missingTable(visits.error.message) ? null : ((visits.data ?? []) as SiteVisit[]),
      });
      setLoadedMonth(month);
    });
    return () => {
      cancelled = true;
    };
  }, [canSeeMoney, month, supabase]);

  const loading = loadedMonth !== month;
  const upTo = month === thisMonth ? today : addDays(`${shiftMonth(month, 1)}-01`, -1);

  const numbers = useMemo(() => {
    if (!data) return null;
    const funnel = signupFunnel(data.people);
    const signups = signupsIn(data.people, month);
    const misses = noShows(data.strikes, month, plannedRides(data.planned, month, upTo));
    const active = data.people.filter((person) => person.status === 'active');
    const fees = feeTimeliness({ students: active, payments: data.payments, receipts: data.receipts, month, dueDay: data.dueDay, today });
    const before = data.visits ? visitFunnel(data.visits, month, signups.started) : null;
    return { funnel, signups, misses, fees, before };
  }, [data, month, today, upTo]);

  return (
    <div className={`space-y-6 transition-opacity ${loading && data ? 'opacity-60' : ''}`} aria-busy={loading}>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => setMonth((m) => shiftMonth(m, -1))} className={ghostBtn} aria-label="Previous month">
          ‹
        </button>
        <p className="min-w-40 text-center text-lg font-semibold text-white">{monthLabel(month)}</p>
        <button type="button" disabled={month >= thisMonth} onClick={() => setMonth((m) => shiftMonth(m, 1))} className={ghostBtn} aria-label="Next month">
          ›
        </button>
      </div>

      {!numbers ? (
        <p className="text-sm text-zinc-500">Loading…</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="New accounts" value={numbers.signups.started ?? '—'} icon="users" />
            <Stat label="Applications sent" value={numbers.signups.applied} icon="clipboard" />
            <Stat
              label="Missed rides"
              value={numbers.misses.rate === null ? numbers.misses.total : percent(numbers.misses.rate)}
              tone={numbers.misses.rate !== null && numbers.misses.rate >= 0.05 ? 'text-amber-200' : 'text-white'}
              icon="flag"
            />
            {canSeeMoney && (
              <Stat
                label="Fees late"
                value={percent(numbers.fees.lateShare)}
                tone={numbers.fees.lateShare !== null && numbers.fees.lateShare >= 0.2 ? 'text-amber-200' : 'text-white'}
                icon="wallet"
              />
            )}
          </div>

          <Panel
            id="before-title"
            eyebrow={`${monthLabel(month)}${month === thisMonth ? ' so far' : ''}`}
            title="Before sign-up"
            hint="Website visits, counted once per browser tab. No cookies or personal details are stored."
          >
            {!numbers.before ? (
              <NeedsUpdate what="Website visits" />
            ) : (
              <div className="grid grid-cols-3 gap-3">
                <Stat label="Visited the site" value={numbers.before.site} />
                <Stat
                  label="Opened sign-up"
                  value={
                    <>
                      {numbers.before.signup}
                      {numbers.before.toSignup !== null && <span className="ml-1.5 text-xs text-zinc-500">{percent(numbers.before.toSignup)}</span>}
                    </>
                  }
                />
                <Stat
                  label="Made an account"
                  value={
                    <>
                      {numbers.before.accounts ?? '—'}
                      {numbers.before.toAccount !== null && <span className="ml-1.5 text-xs text-zinc-500">{percent(numbers.before.toAccount)}</span>}
                    </>
                  }
                />
              </div>
            )}
          </Panel>

          <Panel
            id="funnel-title"
            eyebrow="Everyone who ever signed up"
            title="Where sign-ups stop"
            hint={
              numbers.signups.started === null
                ? 'Each step counts accounts that got at least that far. New accounts per month need the sign-up date, which this database doesn’t record yet.'
                : 'Each step counts accounts that got at least that far.'
            }
          >
            {numbers.funnel.rows[0].reached === 0 ? (
              <Empty>No sign-ups yet.</Empty>
            ) : (
              <ol className="space-y-3">
                {numbers.funnel.rows.map((row) => {
                  const width = numbers.funnel.rows[0].reached ? (row.reached / numbers.funnel.rows[0].reached) * 100 : 0;
                  return (
                    <li key={row.key}>
                      <div className="flex items-baseline justify-between gap-3 text-sm">
                        <span className="font-medium text-zinc-100">{row.label}</span>
                        <span className="ee-mono text-zinc-300">
                          {row.reached}
                          {row.ofPrevious !== null && <span className="ml-2 text-xs text-zinc-500">{percent(row.ofPrevious)} of step before</span>}
                        </span>
                      </div>
                      <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-zinc-800" aria-hidden="true">
                        <div className="h-full rounded-full bg-yellow-400" style={{ width: `${width}%` }} />
                      </div>
                      {row.stuckLabel && row.stuck > 0 && (
                        <p className="mt-1 text-xs text-zinc-500">
                          {row.stuckLabel}: <span className="text-zinc-300">{row.stuck}</span>
                        </p>
                      )}
                    </li>
                  );
                })}
              </ol>
            )}
            {numbers.funnel.rejected > 0 && <p className="mt-3 text-xs text-zinc-500">Not accepted by the office: {numbers.funnel.rejected}</p>}
          </Panel>

          <Panel
            id="misses-title"
            eyebrow={`${monthLabel(month)}${month === thisMonth ? ' so far' : ''}`}
            title="Missed rides"
            hint="Not at the stop, or cancelled after the cutoff, out of the ride days riders planned. Ones the office forgave don’t count."
          >
            <div className="grid grid-cols-3 gap-3">
              <Stat label="Not at the stop" value={numbers.misses.noShow} />
              <Stat label="Late cancels" value={numbers.misses.lateCancel} />
              <Stat label="Rides planned" value={numbers.misses.rides} />
            </div>
            <h3 className="mt-5 text-sm font-semibold text-zinc-200">Missed twice or more</h3>
            {numbers.misses.repeat.length === 0 ? (
              <p className="mt-2 text-sm text-zinc-500">Nobody this month.</p>
            ) : (
              <ul className="mt-2 divide-y divide-zinc-800">
                {numbers.misses.repeat.map((row) => (
                  <li key={row.student_id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                    <span className="truncate text-zinc-100">{row.name}</span>
                    <Pill tone={row.count >= 3 ? 'bad' : 'warn'}>{row.count} missed</Pill>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          {canSeeMoney && (
            <Panel
              id="late-fees-title"
              eyebrow={`Due by ${shortDate(numbers.fees.due)} · riding students`}
              title="Late fees"
              hint="Paid means the office recorded it or accepted the rider’s receipt, whichever came first. The due day comes from Setup › Operations."
            >
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <Stat label="On time" value={numbers.fees.onTime} tone={numbers.fees.onTime ? 'text-emerald-200' : 'text-white'} />
                <Stat label="Paid late" value={numbers.fees.late} tone={numbers.fees.late ? 'text-amber-200' : 'text-white'} />
                <Stat label="Still unpaid" value={numbers.fees.overdue} tone={numbers.fees.overdue ? 'text-red-300' : 'text-white'} />
                <Stat label="Not due yet" value={numbers.fees.notDue} />
              </div>
              {numbers.fees.late + numbers.fees.overdue > 0 && (
                <>
                  <h3 className="mt-5 text-sm font-semibold text-zinc-200">Late or unpaid</h3>
                  <ul className="mt-2 divide-y divide-zinc-800">
                    {numbers.fees.rows
                      .filter((row) => row.state === 'late' || row.state === 'overdue')
                      .sort((a, b) => (a.state === b.state ? a.name.localeCompare(b.name) : a.state === 'overdue' ? -1 : 1))
                      .map((row) => (
                        <li key={row.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                          <span className="truncate text-zinc-100">{row.name}</span>
                          {row.state === 'overdue' ? <Pill tone="bad">Unpaid</Pill> : <Pill tone="warn">Paid {shortDate(row.paidOn!)}</Pill>}
                        </li>
                      ))}
                  </ul>
                </>
              )}
            </Panel>
          )}
        </>
      )}
      <AppErrorsPanel />
    </div>
  );
}
