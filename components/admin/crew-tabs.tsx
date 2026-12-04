'use client';

import { driverScore, scoreTone } from '@/lib/insights';
import { useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { getPakistanDate } from '@/lib/date/pakistan';
import { Empty, missingTable, NeedsUpdate, Panel, Pill, Segmented, shortDate, Stat, useAdminId, Loading, LoadError, useRetry } from './kit';

const addDays = (iso: string, days: number) => {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};
const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;

/* ------------------------------------------------------------------ */
/* Driver leave                                                        */
/* ------------------------------------------------------------------ */

type Leave = {
  id: string;
  driver_id: string;
  start_date: string;
  end_date: string;
  reason: string | null;
  status: 'pending' | 'approved' | 'declined';
  created_at: string;
  drivers: { full_name: string; phone: string | null } | null;
};

/** Trips › Leave: days off drivers ask for in the driver app. */
export function LeaveTab({ canEdit }: { canEdit: boolean }) {
  const [supabase] = useState(() => createClient());
  const { attempt, failed, fail, retry } = useRetry();
  const adminId = useAdminId(supabase);
  const [rows, setRows] = useState<Leave[]>([]);
  const [ready, setReady] = useState<boolean | null>(null);
  const [view, setView] = useState<'pending' | 'upcoming' | 'past'>('pending');
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    void supabase
      .from('driver_leave_requests')
      .select('id, driver_id, start_date, end_date, reason, status, created_at, drivers(full_name, phone)')
      .gte('end_date', addDays(getPakistanDate(), -120))
      .order('start_date')
      .then(({ data, error }) => {
        if (error) {
          if (missingTable(error.message)) setReady(false);
          else fail();
          return;
        }
        setRows((data ?? []) as unknown as Leave[]);
        setReady(true);
      });
  }, [supabase, attempt, fail]);

  const decide = async (leave: Leave, status: 'approved' | 'declined') => {
    setBusy(leave.id);
    setNotice('');
    const { error } = await supabase
      .from('driver_leave_requests')
      .update({ status, decided_by: adminId, decided_at: new Date().toISOString() })
      .eq('id', leave.id)
      .eq('status', 'pending');
    setBusy(null);
    if (error) {
      setNotice('Could not save. Try again.');
      return;
    }
    setRows((list) => list.map((row) => (row.id === leave.id ? { ...row, status } : row)));
    setNotice(status === 'approved' ? `Approved. Plan another driver for ${leave.drivers?.full_name ?? 'them'} on those days.` : 'Declined.');
  };

  const today = getPakistanDate();
  const groups = useMemo(
    () => ({
      pending: rows.filter((row) => row.status === 'pending'),
      upcoming: rows.filter((row) => row.status === 'approved' && row.end_date >= today),
      past: rows.filter((row) => row.status !== 'pending' && !(row.status === 'approved' && row.end_date >= today)).reverse(),
    }),
    [rows, today],
  );
  const offToday = groups.upcoming.filter((row) => row.start_date <= today);

  if (ready === false) return <NeedsUpdate what="Driver leave" />;
  const shown = groups[view];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Stat label="To decide" value={groups.pending.length} tone={groups.pending.length ? 'text-amber-200' : 'text-white'} icon="clock" />
        <Stat label="Off today" value={offToday.length} icon="user" />
        <Stat label="Approved ahead" value={groups.upcoming.length} icon="calendar" />
      </div>
      {offToday.length > 0 && (
        <p className="rounded-xl border border-sky-400/20 bg-sky-400/[0.05] px-4 py-3 text-sm text-sky-100">
          Off today: {offToday.map((row) => row.drivers?.full_name ?? 'Driver').join(', ')}. Check their vans have a driver in Plan.
        </p>
      )}
      <Panel
        id="leave-title"
        eyebrow="From the driver app"
        title="Driver leave"
        hint="Approving doesn't move trips. Give the van to another driver in Plan."
        action={
          <Segmented
            label="Leave"
            value={view}
            onChange={setView}
            options={[
              { key: 'pending', label: 'To decide', count: groups.pending.length },
              { key: 'upcoming', label: 'Approved' },
              { key: 'past', label: 'Past' },
            ]}
          />
        }
      >
        {notice && (
          <p role="status" className="mb-4 rounded-xl bg-zinc-800/70 px-4 py-3 text-sm text-zinc-100">
            {notice}
          </p>
        )}
        {failed ? (
          <LoadError what="leave requests" onRetry={retry} />
        ) : ready === null ? (
          <Loading />
        ) : shown.length === 0 ? (
          <Empty>{view === 'pending' ? 'No leave to decide.' : 'Nothing here.'}</Empty>
        ) : (
          <ul className="grid gap-3 lg:grid-cols-2">
            {shown.map((leave) => {
              const days = daysBetween(leave.start_date, leave.end_date);
              return (
                <li key={leave.id} className="rounded-2xl border border-zinc-800 bg-zinc-950/60 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-medium text-white">{leave.drivers?.full_name ?? 'Driver'}</p>
                      <p className="text-sm text-zinc-300">
                        {leave.start_date === leave.end_date ? shortDate(leave.start_date) : `${shortDate(leave.start_date)} – ${shortDate(leave.end_date)}`}
                        <span className="text-zinc-500"> · {days} day{days === 1 ? '' : 's'}</span>
                      </p>
                      {leave.reason && <p className="mt-1 text-sm text-zinc-400">“{leave.reason}”</p>}
                      <p className="mt-1 text-xs text-zinc-500">Asked {shortDate(leave.created_at)}</p>
                    </div>
                    {leave.status !== 'pending' && <Pill tone={leave.status === 'approved' ? 'good' : 'muted'}>{leave.status === 'approved' ? 'Approved' : 'Declined'}</Pill>}
                  </div>
                  {leave.status === 'pending' && canEdit && (
                    <div className="mt-3 grid grid-cols-2 gap-2">
                      <button type="button" disabled={busy === leave.id} onClick={() => void decide(leave, 'approved')} className="min-h-11 rounded-xl bg-emerald-500/15 text-sm font-semibold text-emerald-200 disabled:opacity-50">
                        Approve
                      </button>
                      <button type="button" disabled={busy === leave.id} onClick={() => void decide(leave, 'declined')} className="min-h-11 rounded-xl border border-zinc-700 text-sm font-semibold text-zinc-200 disabled:opacity-50">
                        Decline
                      </button>
                    </div>
                  )}
                  {leave.status === 'pending' && leave.drivers?.phone && (
                    <a href={`tel:${leave.drivers.phone}`} className="mt-2 inline-block text-xs font-semibold text-yellow-300">
                      Call {leave.drivers.phone}
                    </a>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Driver performance                                                  */
/* ------------------------------------------------------------------ */

type Rating = { driver_id: string | null; trip_date: string; stars: number; issues: string[]; note: string | null };
type Event = { driver_id: string; trip_date: string; kind: string; problem_type: string | null };
type Trip = { driver_id: string | null; assignment_date: string; driver_arrived_at?: string | null };
type DriverRow = { id: string; full_name: string; active: boolean };

const ISSUE_LABEL: Record<string, string> = {
  late: 'Late',
  driving: 'Driving',
  behaviour: 'Behaviour',
  van: 'Van condition',
  crowded: 'Crowded',
  other: 'Other',
};

/**
 * People › Driver performance: student ratings, problems reported and
 * how often the driver tapped "I'm here". Drivers never see ratings.
 */
export function DriverPerformanceTab() {
  const [supabase] = useState(() => createClient());
  const { attempt, failed, fail, retry } = useRetry();
  const [range, setRange] = useState<'30' | '90'>('30');
  const [drivers, setDrivers] = useState<DriverRow[]>([]);
  const [ratings, setRatings] = useState<Rating[]>([]);
  const [events, setEvents] = useState<Event[]>([]);
  const [trips, setTrips] = useState<Trip[]>([]);
  const [ready, setReady] = useState<boolean | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const from = addDays(getPakistanDate(), -Number(range));
    void Promise.all([
      supabase.from('drivers').select('id, full_name, active').order('full_name'),
      supabase.from('ride_ratings').select('driver_id, trip_date, stars, issues, note').gte('trip_date', from).limit(5000),
      supabase.from('trip_events').select('driver_id, trip_date, kind, problem_type').gte('trip_date', from).limit(5000),
      supabase.from('daily_assignments').select('driver_id, assignment_date, driver_arrived_at').gte('assignment_date', from).not('driver_id', 'is', null).limit(20000),
    ]).then(([driverRes, ratingRes, eventRes, tripRes]) => {
      if (cancelled) return;
      if (ratingRes.error && missingTable(ratingRes.error.message)) {
        setReady(false);
        return;
      }
      if (ratingRes.error || driverRes.error || eventRes.error) {
        fail();
        return;
      }
      setDrivers((driverRes.data ?? []) as DriverRow[]);
      setRatings((ratingRes.data ?? []) as Rating[]);
      setEvents((eventRes.data ?? []) as Event[]);
      setTrips(tripRes.error ? [] : ((tripRes.data ?? []) as Trip[]));
      setReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, [range, supabase, attempt, fail]);

  const rows = useMemo(() => {
    return drivers
      .map((driver) => {
        const own = ratings.filter((rating) => rating.driver_id === driver.id);
        const avg = own.length ? own.reduce((sum, rating) => sum + rating.stars, 0) / own.length : null;
        const issues = new Map<string, number>();
        for (const rating of own) for (const issue of rating.issues ?? []) issues.set(issue, (issues.get(issue) ?? 0) + 1);
        const problems = events.filter((event) => event.driver_id === driver.id && event.kind === 'problem');
        const days = new Map<string, boolean>();
        for (const trip of trips) {
          if (trip.driver_id !== driver.id) continue;
          days.set(trip.assignment_date, (days.get(trip.assignment_date) ?? false) || Boolean(trip.driver_arrived_at));
        }
        const tripDays = days.size;
        const hereDays = [...days.values()].filter(Boolean).length;
        return {
          ...driver,
          avg,
          count: own.length,
          low: own.filter((rating) => rating.stars <= 2).length,
          issues: [...issues.entries()].sort((a, b) => b[1] - a[1]),
          problems: problems.length,
          tripDays,
          herePct: tripDays ? Math.round((hereDays / tripDays) * 100) : null,
          score: driverScore({ avg, ratings: own.length, herePct: tripDays ? (hereDays / tripDays) * 100 : null, tripDays }),
          notes: own.filter((rating) => rating.note).slice(-5).reverse(),
        };
      })
      .filter((row) => row.active || row.count > 0 || row.tripDays > 0)
      .sort((a, b) => (a.avg ?? 6) - (b.avg ?? 6));
  }, [drivers, events, ratings, trips]);

  if (ready === false) return <NeedsUpdate what="Driver ratings" />;
  const all = ratings.length ? ratings.reduce((sum, rating) => sum + rating.stars, 0) / ratings.length : null;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Average rating" value={all ? `${all.toFixed(1)} ★` : '—'} icon="star" />
        <Stat label="Ratings" value={ratings.length} icon="chat" />
        <Stat label="Low (1–2 ★)" value={ratings.filter((rating) => rating.stars <= 2).length} tone="text-amber-200" icon="alert" />
        <Stat label="Problems reported" value={events.filter((event) => event.kind === 'problem').length} icon="wrench" />
      </div>
      <Panel
        id="perf-title"
        eyebrow="Private to the office"
        title="Driver performance"
        hint="From student ratings after each ride. Lowest average first. Drivers never see these. Score out of 100: 70% rating, 30% “I'm here” taps (needs 3 ratings or 5 driving days)."
        action={<Segmented label="Period" value={range} onChange={setRange} options={[{ key: '30', label: '30 days' }, { key: '90', label: '90 days' }]} />}
      >
        {failed ? (
          <LoadError what="driver ratings" onRetry={retry} />
        ) : ready === null ? (
          <Loading />
        ) : rows.length === 0 ? (
          <Empty>No drivers yet.</Empty>
        ) : (
          <ul className="space-y-3">
            {rows.map((row) => {
              const expanded = open === row.id;
              const tone = row.avg === null ? 'muted' : row.avg >= 4.3 ? 'good' : row.avg >= 3.5 ? 'info' : row.avg >= 2.8 ? 'warn' : 'bad';
              return (
                <li key={row.id} className="rounded-2xl border border-zinc-800 bg-zinc-950/60">
                  <button type="button" aria-expanded={expanded} onClick={() => setOpen(expanded ? null : row.id)} className="flex w-full flex-wrap items-center gap-x-4 gap-y-2 p-4 text-left">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium text-white">
                        {row.full_name}
                        {!row.active && <span className="ml-2 text-xs text-zinc-500">inactive</span>}
                      </span>
                      <span className="text-xs text-zinc-400">
                        {row.count} rating{row.count === 1 ? '' : 's'} · {row.tripDays} day{row.tripDays === 1 ? '' : 's'} driving
                        {row.problems ? ` · ${row.problems} problem${row.problems === 1 ? '' : 's'}` : ''}
                      </span>
                    </span>
                    {row.herePct !== null && <span className="text-xs text-zinc-400">“I&apos;m here” {row.herePct}%</span>}
                    <span className="flex items-center gap-1.5 text-xs text-zinc-400">
                      Score
                      <Pill tone={scoreTone(row.score)}>{row.score === null ? '—' : row.score}</Pill>
                    </span>
                    <Pill tone={tone}>{row.avg === null ? 'No ratings' : `${row.avg.toFixed(1)} ★`}</Pill>
                  </button>
                  {expanded && (
                    <div className="border-t border-zinc-800 p-4 text-sm">
                      {row.issues.length > 0 ? (
                        <div className="flex flex-wrap gap-2">
                          {row.issues.map(([issue, count]) => (
                            <span key={issue} className="rounded-full bg-zinc-800 px-3 py-1 text-xs text-zinc-200">
                              {ISSUE_LABEL[issue] ?? issue} × {count}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <p className="text-zinc-400">No issues ticked.</p>
                      )}
                      {row.low > 0 && <p className="mt-2 text-amber-200">{row.low} low rating{row.low === 1 ? '' : 's'} (1–2 stars).</p>}
                      {row.notes.length > 0 && (
                        <ul className="mt-3 space-y-2">
                          {row.notes.map((rating, index) => (
                            <li key={index} className="rounded-xl bg-zinc-900 px-3 py-2 text-zinc-300">
                              <span className="text-xs text-zinc-500">
                                {shortDate(rating.trip_date)} · {rating.stars} ★
                              </span>
                              <span className="block">{rating.note}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
    </div>
  );
}
