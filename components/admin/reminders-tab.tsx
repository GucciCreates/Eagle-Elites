'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { adminApi } from '@/lib/admin/api';
import { pushState, turnOffPush, turnOnPush, type PushState } from '@/lib/push/client';
import { reminderKindLabel, whatsappForwardLink } from '@/lib/reminders/rules';
import { useToaster } from '@/components/ui/toast';
import { Empty, missingTable, NeedsUpdate, Pill, Segmented, Switch } from '@/components/admin/kit';
import { ghostBtn, panel } from '@/components/admin/ui';
import type { Driver, Student } from '@/components/admin/dashboard-types';

type PhoneCounts = {
  students: number;
  students_on: number;
  drivers: number;
  drivers_on: number;
  staff: number;
  staff_on: number;
};

type InboxRow = {
  id: string;
  user_id: string;
  kind: string;
  title: string;
  body: string;
  urgent: boolean;
  status: 'queued' | 'sent' | 'no_device' | 'held' | 'failed' | 'expired';
  error: string | null;
  attempts: number;
  sent_at: string | null;
  read_at: string | null;
  forwarded_at: string | null;
  expires_at: string | null;
  created_at: string;
  email_status?: 'sending' | 'sent' | 'failed' | 'skipped' | null;
  email_error?: string | null;
};

type EmailState = { on: boolean; from: string | null; limit: number | null; sent: number; needsUpdate: boolean };

const ROW_COLUMNS = 'id, user_id, kind, title, body, urgent, status, error, attempts, sent_at, read_at, forwarded_at, expires_at, created_at';

/** Forwarding an old reminder by hand helps nobody: only the last day and a half. */
const FORWARD_WINDOW_MS = 36 * 60 * 60 * 1000;

type Filter = 'all' | 'queued' | 'sent' | 'no_device' | 'held' | 'failed';

const STATUS_META: Record<InboxRow['status'], { tone: 'good' | 'warn' | 'bad' | 'info' | 'muted'; label: string }> = {
  queued: { tone: 'info', label: 'Queued' },
  sent: { tone: 'good', label: 'Sent' },
  no_device: { tone: 'warn', label: 'No phone' },
  held: { tone: 'muted', label: 'Daily cap' },
  failed: { tone: 'bad', label: 'Failed' },
  expired: { tone: 'muted', label: 'Expired' },
};

const formatStamp = (iso: string) =>
  new Date(iso).toLocaleString('en-PK', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'Asia/Karachi',
  });

/**
 * Setup › Announcements & reminders › Reminders:
 * Free reminder queue, phone-alert adoption, and WhatsApp forwarding fallback
 * for people who don't have phone alerts enabled yet.
 */
export default function RemindersTab({
  students,
  drivers,
  canEdit,
}: {
  students: Student[];
  drivers: Driver[];
  canEdit: boolean;
}) {
  const [supabase] = useState(() => createClient());
  const say = useToaster();
  const [counts, setCounts] = useState<PhoneCounts | null>(null);
  const [rows, setRows] = useState<InboxRow[]>([]);
  const [loadedAt, setLoadedAt] = useState(0);
  const [filter, setFilter] = useState<Filter>('all');
  const [loading, setLoading] = useState(true);
  const [needsMigration, setNeedsMigration] = useState(false);
  const [draining, setDraining] = useState(false);
  const [markingId, setMarkingId] = useState<string | null>(null);
  const [setupOpen, setSetupOpen] = useState(false);
  const [myAlerts, setMyAlerts] = useState<PushState | null>(null);
  const [myAlertsBusy, setMyAlertsBusy] = useState(false);
  const [email, setEmail] = useState<EmailState | null>(null);
  const [testing, setTesting] = useState(false);

  useEffect(() => {
    let off = false;
    void pushState()
      .then((value) => !off && setMyAlerts(value))
      .catch(() => !off && setMyAlerts('unsupported'));
    return () => {
      off = true;
    };
  }, []);

  const toggleMyAlerts = async (on: boolean) => {
    setMyAlertsBusy(true);
    const { data } = await supabase.auth.getUser();
    const next = !data.user ? 'error' : on ? await turnOnPush(supabase, data.user.id) : await turnOffPush(supabase);
    setMyAlertsBusy(false);
    if (next === 'error') {
      say('error', 'Could not change phone alerts. Try again.');
      return;
    }
    setMyAlerts(next);
    if (next === 'on') say('ok', 'Alerts are on for this device.');
    void load();
  };

  const people = useMemo(() => {
    const map = new Map<string, { name: string; phone: string | null; role: string }>();
    for (const student of students) {
      map.set(student.id, { name: student.full_name || student.email, phone: student.phone ?? null, role: 'Student' });
    }
    for (const driver of drivers) {
      map.set(driver.id, { name: driver.full_name || driver.email, phone: driver.phone ?? null, role: 'Driver' });
    }
    return map;
  }, [drivers, students]);

  const load = useCallback(async () => {
    setLoading(true);
    const read = (columns: string) =>
      supabase.from('inbox_messages').select(columns).order('created_at', { ascending: false }).limit(80);
    const [countsRes, withEmail, emailRes] = await Promise.all([
      supabase.rpc('alert_phone_counts'),
      read(`${ROW_COLUMNS}, email_status, email_error`),
      adminApi<EmailState>('/api/admin/reminders/email', { method: 'GET' }),
    ]);
    // Before the email update the log still shows, without the email marks.
    const rowsRes = withEmail.error && missingTable(withEmail.error.message) ? await read(ROW_COLUMNS) : withEmail;
    setLoading(false);
    setEmail(emailRes.ok ? emailRes : null);
    if (rowsRes.error && missingTable(rowsRes.error.message)) {
      setNeedsMigration(true);
      return;
    }
    setNeedsMigration(false);
    if (!countsRes.error && countsRes.data) setCounts(countsRes.data as PhoneCounts);
    if (!rowsRes.error && rowsRes.data) {
      setRows(rowsRes.data as unknown as InboxRow[]);
      setLoadedAt(Date.now());
    }
  }, [supabase]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const drainNow = async () => {
    setDraining(true);
    const res = await adminApi<{ drained?: { sent: number; noDevice: number; held: number; failed: number; deferred: number; skipped?: string; emailed?: number; emailFailed?: number; emailNote?: string } }>(
      '/api/admin/reminders/drain',
      { method: 'POST' },
    );
    setDraining(false);
    if (!res.ok) {
      say('error', res.error);
      return;
    }
    const d = res.drained;
    if (d?.skipped) say('warn', d.skipped);
    else if (d) say('ok', `Sent ${d.sent}, no phone ${d.noDevice}, failed ${d.failed}${d.deferred ? `, waiting quiet hours ${d.deferred}` : ''}${d.emailed ? `, emailed ${d.emailed}` : ''}.`);
    if (d?.emailNote && email?.on) say('warn', `Emails: ${d.emailNote}`);
    void load();
  };

  const sendTest = async () => {
    setTesting(true);
    const res = await adminApi<{ to: string }>('/api/admin/reminders/email', { method: 'POST' });
    setTesting(false);
    if (res.ok) say('ok', `Test sent to ${res.to}. Check spam too.`);
    else say('error', res.error);
  };

  const markForwarded = async (id: string) => {
    setMarkingId(id);
    const { error } = await supabase.rpc('inbox_forwarded', { p_id: id });
    setMarkingId(null);
    if (error) {
      say('error', 'Could not mark sent. Try again.');
      return;
    }
    const nowIso = new Date().toISOString();
    setRows((list) => list.map((row) => (row.id === id ? { ...row, forwarded_at: nowIso } : row)));
    say('ok', 'Marked sent on WhatsApp.');
  };

  if (needsMigration) {
    return <NeedsUpdate what="Reminders & inbox" />;
  }

  const now = loadedAt;
  // Only students and drivers with a reminder that still matters today.
  const toForward = rows.filter(
    (row) =>
      (row.status === 'no_device' || row.status === 'failed') &&
      !row.forwarded_at &&
      row.email_status !== 'sent' &&
      people.has(row.user_id) &&
      (!row.expires_at || new Date(row.expires_at).getTime() > now) &&
      now - new Date(row.created_at).getTime() < FORWARD_WINDOW_MS,
  );
  const filtered = filter === 'all' ? rows : rows.filter((row) => row.status === filter);
  const countOf = (status: InboxRow['status']) => rows.filter((row) => row.status === status).length;

  return (
    <div className="space-y-4">
      {/* Row 1: Unified 3-stat phone-alert coverage strip */}
      <section aria-label="Phone alert adoption" className="grid grid-cols-1 divide-y divide-zinc-800 overflow-hidden rounded-xl border border-zinc-800 bg-zinc-900/80 sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        <div className="px-4 py-3.5 sm:px-5">
          <p className="text-[12px] font-medium text-zinc-400">Students on phone alerts</p>
          <p className="ee-mono mt-1 text-2xl font-semibold text-white tabular-nums">
            {counts ? `${counts.students_on} / ${counts.students}` : '—'}
          </p>
          <p className="mt-0.5 text-xs text-zinc-400">
            {counts && counts.students > 0 ? `${Math.round((counts.students_on / counts.students) * 100)}% reachable for free` : 'Active riders'}
          </p>
        </div>
        <div className="px-4 py-3.5 sm:px-5">
          <p className="text-[12px] font-medium text-zinc-400">Drivers on phone alerts</p>
          <p className="ee-mono mt-1 text-2xl font-semibold text-white tabular-nums">
            {counts ? `${counts.drivers_on} / ${counts.drivers}` : '—'}
          </p>
          <p className="mt-0.5 text-xs text-zinc-400">Leave &amp; shift reminders</p>
        </div>
        <div className="px-4 py-3.5 sm:px-5">
          <p className="text-[12px] font-medium text-zinc-400">Staff on phone alerts</p>
          <p className="ee-mono mt-1 text-2xl font-semibold text-white tabular-nums">
            {counts ? `${counts.staff_on} / ${counts.staff}` : '—'}
          </p>
          <p className="mt-0.5 text-xs text-zinc-400">Office accounts</p>
        </div>
      </section>

      {/* Staff: alerts on this phone or computer (summary, 8 PM warning, digest) */}
      {myAlerts && myAlerts !== 'not-set-up' && (
        <section aria-label="Your phone alerts" className={`${panel} flex flex-wrap items-center justify-between gap-3 px-4 py-3`}>
          <div className="min-w-0">
            <p id="my-alerts" className="text-sm font-medium text-white">Alerts on this device</p>
            <p className="text-xs text-zinc-400">
              {myAlerts === 'needs-install'
                ? 'On iPhone: tap Share › Add to Home Screen, open Eagles Elite from there, then turn this on.'
                : myAlerts === 'blocked'
                  ? 'Notifications are blocked for this site. Allow them in the browser settings.'
                  : myAlerts === 'unsupported'
                    ? 'This browser can’t show alerts. Try Chrome, or the app added to your home screen.'
                    : 'The nightly summary, the 8 PM shift warning and Monday’s digest. Free.'}
            </p>
          </div>
          {(myAlerts === 'on' || myAlerts === 'off') && (
            <Switch on={myAlerts === 'on'} label="Alerts on this device" disabled={myAlertsBusy} onChange={(next) => void toggleMyAlerts(next)} />
          )}
        </section>
      )}

      {/* Students' messages by email, from the business mailbox */}
      {email && (
        <section aria-label="Student emails" className={`${panel} flex flex-wrap items-center justify-between gap-3 px-4 py-3`}>
          <div className="min-w-0 flex-1">
            <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-white">
              Student emails
              <Pill tone={email.needsUpdate ? 'warn' : email.on ? 'good' : 'muted'}>{email.needsUpdate ? 'Needs the database update' : email.on ? 'On' : 'Not set up'}</Pill>
            </p>
            <p className="mt-0.5 text-xs text-zinc-400">
              {email.on
                ? `From ${email.from}. ${email.sent} of ${email.limit} sent in the last 24 hours.`
                : 'Add the mailbox to switch this on: docs/AUTH_SETUP.md, section 6.'}{' '}
              Approvals, returned photos and fees always go by email. The rest go when no phone alert got through.
            </p>
          </div>
          {email.on && canEdit && (
            <button type="button" disabled={testing} onClick={() => void sendTest()} className={ghostBtn}>
              {testing ? 'Sending…' : 'Send me a test'}
            </button>
          )}
        </section>
      )}

      {/* Row 2: Free WhatsApp forwarding fallback for missed phones */}
      {toForward.length > 0 && (
        <section aria-labelledby="forward-title" className={`${panel} overflow-hidden`}>
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 px-4 py-3">
            <div className="flex items-center gap-2">
              <h2 id="forward-title" className="text-sm font-semibold text-white">Forward on WhatsApp</h2>
              <span className="ee-mono rounded-full bg-amber-400/15 px-2 py-0.5 text-[12px] font-medium text-amber-200 tabular-nums">
                {toForward.length}
              </span>
            </div>
            <p className="text-xs text-zinc-400">Reached no phone alert — send from the office&apos;s own WhatsApp for free.</p>
          </div>
          <ul className="divide-y divide-zinc-800">
            {toForward.slice(0, 20).map((row) => {
              const person = people.get(row.user_id);
              const link = whatsappForwardLink(person?.phone, row.title, row.body);
              return (
                <li key={row.id} className="relative flex flex-wrap items-center gap-3 px-4 py-3">
                  <span aria-hidden="true" className="absolute inset-y-2 left-0 w-[3px] rounded-r bg-amber-400" />
                  <div className="min-w-0 flex-1 pl-1">
                    <p className="flex flex-wrap items-center gap-2 text-[13px] font-medium text-white">
                      <span>{person?.name ?? 'User'}</span>
                      <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[11.5px] font-medium text-zinc-300">{reminderKindLabel(row.kind)}</span>
                      {person?.role && <span className="text-xs font-normal text-zinc-400">{person.role}</span>}
                    </p>
                    <p className="mt-0.5 text-xs text-zinc-300">{row.title} — <span className="text-zinc-400">{row.body}</span></p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {link ? (
                      <a
                        href={link}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-8 items-center gap-1 rounded-lg bg-yellow-400 px-3 text-xs font-semibold text-black transition hover:bg-yellow-300"
                      >
                        WhatsApp ↗
                      </a>
                    ) : (
                      <span className="text-xs text-zinc-500">No phone number</span>
                    )}
                    {canEdit && (
                      <button
                        type="button"
                        disabled={markingId === row.id}
                        onClick={() => void markForwarded(row.id)}
                        className={ghostBtn}
                      >
                        Mark sent
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {/* Row 3: Full reminder queue & log */}
      <section aria-labelledby="queue-title" className={`${panel} overflow-hidden`}>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 px-4 py-3">
          <div className="flex flex-wrap items-center gap-3">
            <h2 id="queue-title" className="text-sm font-semibold text-white">Recent reminders</h2>
            <Segmented<Filter>
              label="Filter reminders"
              value={filter}
              onChange={setFilter}
              options={[
                { key: 'all', label: 'All', count: rows.length },
                { key: 'queued', label: 'Queued', count: countOf('queued') },
                { key: 'sent', label: 'Sent', count: countOf('sent') },
                { key: 'no_device', label: 'No phone', count: countOf('no_device') },
                { key: 'held', label: 'Daily cap', count: countOf('held') },
                { key: 'failed', label: 'Failed', count: countOf('failed') },
              ]}
            />
          </div>
          {canEdit && (
            <button type="button" disabled={draining} onClick={() => void drainNow()} className={ghostBtn}>
              {draining ? 'Sending…' : 'Send queued now'}
            </button>
          )}
        </div>

        {loading ? (
          <div className="divide-y divide-zinc-800">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-14 animate-pulse bg-zinc-900/50 px-4 py-3" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-4">
            <Empty>No reminders in this view yet.</Empty>
          </div>
        ) : (
          <ul className="divide-y divide-zinc-800">
            {filtered.map((row) => {
              const person = people.get(row.user_id);
              const meta = STATUS_META[row.status];
              return (
                <li key={row.id} className="flex flex-wrap items-start justify-between gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 text-[13px]">
                      <span className="font-medium text-white">{person?.name ?? 'Office'}</span>
                      <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[11.5px] font-medium text-zinc-300">{reminderKindLabel(row.kind)}</span>
                      {row.urgent && <span className="text-[11.5px] font-medium text-red-300">Urgent</span>}
                      {row.read_at && <span className="text-[12px] text-emerald-300">Read</span>}
                      {row.forwarded_at && <span className="text-[12px] text-sky-300">Forwarded</span>}
                      {row.email_status === 'sent' && <span className="text-[12px] text-emerald-300">Emailed</span>}
                    </p>
                    <p className="mt-0.5 text-xs font-medium text-zinc-200">{row.title}</p>
                    <p className="text-xs text-zinc-400">{row.body}</p>
                    {row.error && <p className="mt-0.5 text-[11.5px] text-red-300">{row.error}</p>}
                    {row.email_error && <p className="mt-0.5 text-[11.5px] text-red-300">Email: {row.email_error}</p>}
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <Pill tone={meta.tone}>{meta.label}</Pill>
                    <span className="ee-mono text-[12px] text-zinc-500 tabular-nums">{formatStamp(row.sent_at ?? row.created_at)}</span>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Row 4: Optional 5-minute clock setup note */}
      <section aria-label="Reminder clock setup" className={`${panel} overflow-hidden`}>
        <div className="flex items-center justify-between gap-3 px-4 py-3">
          <p className="text-xs text-zinc-400">
            <span className="font-medium text-zinc-200">5-minute clock (Supabase pg_cron)</span> · Free automatic timer for reminders every 5 minutes
          </p>
          <button type="button" onClick={() => setSetupOpen((open) => !open)} className="text-xs font-medium text-zinc-300 hover:text-white">
            {setupOpen ? 'Hide' : 'Setup SQL'}
          </button>
        </div>
        {setupOpen && (
          <div className="border-t border-zinc-800 bg-zinc-950/60 p-4 text-xs text-zinc-300">
            <p className="mb-2 text-zinc-400">
              After running <code className="ee-mono text-zinc-200">supabase/migrations/20261226000000_reminders.sql</code> in Supabase SQL Editor, save these two Vault secrets once to turn on the 5-minute clock:
            </p>
            <pre className="ee-mono overflow-x-auto rounded-lg border border-zinc-800 bg-zinc-900 p-3 text-[12px] text-zinc-200">
{`select vault.create_secret('https://<your-live-site>/api/cron/tick', 'reminder_clock_url');
select vault.create_secret('<your-CRON_SECRET-from-Vercel>', 'reminder_clock_secret');`}
            </pre>
            <p className="mt-2 text-zinc-500">
              Until then, the existing daily Vercel crons still enqueue and send reminders once a day, and you can click &ldquo;Send queued now&rdquo; above anytime.
            </p>
          </div>
        )}
      </section>
    </div>
  );
}
