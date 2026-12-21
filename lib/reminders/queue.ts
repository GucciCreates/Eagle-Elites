import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import { addDays, getPakistanDate, getPakistanTime, weekdayOf } from '@/lib/date/pakistan';
import { feeDate, feeReminderFor, REMIND_DAYS, type FeeFields } from '@/lib/fees';
import { formatPkr } from '@/lib/money';
import { monthlyFee } from '@/lib/onboarding/pricing';
import { sendInboxEmails, type EmailResult } from '@/lib/email/outbox';
import { refreshFeeStatus } from '@/lib/ops/fee-month';
import { isMissingSchema } from '@/lib/ops/publish-plan';
import { fetchWeek } from '@/lib/ops/riding';
import { pushConfig, sendPushToUsers } from '@/lib/push/send';
import { DEFAULT_OPERATIONS_SETTINGS, fetchOperationsSettings, formatClock } from '@/lib/settings/operations';
import { nextWeekText } from '@/lib/student/bookings';
import { canDeliverNow, dueDailyJobs, MAX_ATTEMPTS, type DailyReminderKind } from './rules';

export type QueuedMessageInput = {
  user_id: string;
  kind: string;
  title: string;
  body: string;
  url?: string | null;
  dedupe_key: string;
  urgent?: boolean;
  send_at?: string;
  expires_at?: string | null;
};

type InboxRow = {
  id: string;
  user_id: string;
  kind: string;
  title: string;
  body: string;
  url: string | null;
  dedupe_key: string | null;
  urgent: boolean;
  attempts: number;
};

export type DrainResult = {
  sent: number;
  noDevice: number;
  held: number;
  failed: number;
  expired: number;
  deferred: number;
  skipped?: string;
} & Partial<EmailResult>;

const CHUNK = 200;
const DEFAULT_TTL = 12 * 60 * 60;

/** Inserts messages into `inbox_messages`, ignoring duplicates by `dedupe_key`. */
export async function enqueueMessages(
  service: SupabaseClient,
  items: QueuedMessageInput[],
): Promise<{ queued: number; skipped?: string }> {
  if (!items.length) return { queued: 0 };
  let queued = 0;
  for (let i = 0; i < items.length; i += CHUNK) {
    const batch = items.slice(i, i + CHUNK).map((item) => ({
      user_id: item.user_id,
      kind: item.kind,
      title: item.title.slice(0, 120),
      body: item.body.slice(0, 1000),
      url: item.url ?? '/dashboard',
      dedupe_key: item.dedupe_key.slice(0, 200),
      urgent: Boolean(item.urgent),
      ...(item.send_at ? { send_at: item.send_at } : {}),
      ...(item.expires_at !== undefined ? { expires_at: item.expires_at } : {}),
    }));
    const { data, error } = await service
      .from('inbox_messages')
      .upsert(batch, { onConflict: 'dedupe_key', ignoreDuplicates: true })
      .select('id');
    if (error) {
      if (isMissingSchema(error)) return { queued, skipped: 'inbox table missing' };
      console.error('[reminders] enqueue failed', error.message);
      return { queued, skipped: error.message };
    }
    queued += data?.length ?? 0;
  }
  return { queued };
}

/**
 * Drains up to 100 due queued messages through free Web Push notifications.
 * Messages for users with no phone alerts subscribed become `no_device` so
 * the office sees them in Setup › Reminders and can forward them on WhatsApp.
 */
async function drainPhoneAlerts(service: SupabaseClient, now: Date): Promise<DrainResult> {
  const result: DrainResult = { sent: 0, noDevice: 0, held: 0, failed: 0, expired: 0, deferred: 0 };
  const nowIso = now.toISOString();
  const today = getPakistanDate(now);
  const pakistanTime = getPakistanTime(now);
  const todayStartUtc = new Date(`${today}T00:00:00+05:00`).toISOString();

  // 1. Expire stale queued messages first.
  const exp = await service
    .from('inbox_messages')
    .update({ status: 'expired' })
    .eq('status', 'queued')
    .lte('expires_at', nowIso)
    .select('id');
  if (exp.error) {
    if (isMissingSchema(exp.error)) return { ...result, skipped: 'inbox table missing' };
  } else {
    result.expired = exp.data?.length ?? 0;
  }

  // 2. Fetch due batch (urgent first, then oldest).
  const { data: dueRows, error } = await service
    .from('inbox_messages')
    .select('id, user_id, kind, title, body, url, dedupe_key, urgent, attempts')
    .eq('status', 'queued')
    .lte('send_at', nowIso)
    .lt('attempts', MAX_ATTEMPTS)
    .order('urgent', { ascending: false })
    .order('send_at', { ascending: true })
    .limit(100);
  if (error) {
    if (isMissingSchema(error)) return { ...result, skipped: 'inbox table missing' };
    console.error('[reminders] drain fetch failed', error.message);
    return { ...result, skipped: error.message };
  }

  const rows = (dueRows ?? []) as InboxRow[];
  if (!rows.length) return result;

  const userIds = [...new Set(rows.map((row) => row.user_id))];

  // 3 & 4. Check today's non-urgent sent count and which users have a phone subscribed.
  const [sentTodayRes, pushSubRes] = await Promise.all([
    service
      .from('inbox_messages')
      .select('user_id')
      .in('user_id', userIds)
      .eq('status', 'sent')
      .eq('urgent', false)
      .gte('sent_at', todayStartUtc)
      .limit(5000),
    service.from('push_subscriptions').select('user_id').in('user_id', userIds).limit(5000),
  ]);

  const sentTodayByUser = new Map<string, number>();
  if (!sentTodayRes.error) {
    for (const row of (sentTodayRes.data ?? []) as { user_id: string }[]) {
      sentTodayByUser.set(row.user_id, (sentTodayByUser.get(row.user_id) ?? 0) + 1);
    }
  }
  const hasPush = new Set<string>(
    pushSubRes.error ? [] : ((pushSubRes.data ?? []) as { user_id: string }[]).map((row) => row.user_id),
  );
  const pushConfigured = Boolean(pushConfig());

  // 5. Deliver each message according to quiet hours, daily cap, and device availability.
  for (const row of rows) {
    const sentToday = sentTodayByUser.get(row.user_id) ?? 0;
    const decision = canDeliverNow({ urgent: row.urgent, pakistanTime, sentToday });

    if (decision === 'wait_quiet') {
      result.deferred += 1;
      continue;
    }
    if (decision === 'hold_cap') {
      const { data: held } = await service.from('inbox_messages').update({ status: 'held' }).eq('id', row.id).eq('status', 'queued').select('id');
      if (held?.length) result.held += 1;
      continue;
    }
    if (!hasPush.has(row.user_id)) {
      const { data: marked } = await service.from('inbox_messages').update({ status: 'no_device' }).eq('id', row.id).eq('status', 'queued').select('id');
      if (marked?.length) result.noDevice += 1;
      continue;
    }
    if (!pushConfigured) {
      const { data: marked } = await service
        .from('inbox_messages')
        .update({ status: 'no_device', error: 'Phone alerts not configured' })
        .eq('id', row.id)
        .eq('status', 'queued')
        .select('id');
      if (marked?.length) result.noDevice += 1;
      continue;
    }

    // Atomically claim this row before calling the push service so concurrent
    // cron ticks (Vercel cron + Supabase pg_cron) never send duplicate alerts.
    const nextAttempts = row.attempts + 1;
    const { data: claimed } = await service
      .from('inbox_messages')
      .update({ attempts: nextAttempts })
      .eq('id', row.id)
      .eq('status', 'queued')
      .eq('attempts', row.attempts)
      .select('id');
    if (!claimed?.length) continue;

    const push = await sendPushToUsers(
      service,
      [row.user_id],
      {
        title: row.title,
        body: row.body,
        url: row.url ?? '/dashboard',
        tag: row.dedupe_key ?? row.id,
      },
      DEFAULT_TTL,
    );

    if (push.sent > 0) {
      await service
        .from('inbox_messages')
        .update({ status: 'sent', sent_at: nowIso, error: null })
        .eq('id', row.id);
      result.sent += 1;
      if (!row.urgent) sentTodayByUser.set(row.user_id, sentToday + 1);
    } else if (push.removed > 0 && push.failed === 0) {
      await service
        .from('inbox_messages')
        .update({ status: 'no_device', error: 'Phone alert subscription expired' })
        .eq('id', row.id);
      result.noDevice += 1;
    } else {
      await service
        .from('inbox_messages')
        .update({
          status: nextAttempts >= MAX_ATTEMPTS ? 'failed' : 'queued',
          error: 'Push delivery failed',
        })
        .eq('id', row.id);
      result.failed += 1;
    }
  }

  return result;
}

/** Sends what is due: phone alerts first, then email for students (lib/email/outbox.ts). */
export async function drainInboxQueue(service: SupabaseClient, now = new Date()): Promise<DrainResult> {
  const alerts = await drainPhoneAlerts(service, now);
  const email = await sendInboxEmails(service, now).catch((error: unknown): EmailResult => {
    console.error('[reminders] email failed', error instanceof Error ? error.message : error);
    return { emailed: 0, emailFailed: 0, emailNote: 'Email could not be sent' };
  });
  return { ...alerts, ...email };
}

export type StaffRole = 'owner' | 'operations' | 'accounts';

/** Queues one message for every staff member with one of these roles (owner: the summary). */
export async function enqueueForStaff(
  service: SupabaseClient,
  roles: StaffRole[],
  message: Omit<QueuedMessageInput, 'user_id' | 'dedupe_key'> & { key: string },
) {
  const { data, error } = await service.from('admin_users').select('id, staff_role').in('staff_role', roles).limit(50);
  if (error || !data?.length) return { queued: 0, staff: 0 };
  const { key, ...rest } = message;
  const items = (data as { id: string }[]).map((staff) => ({ ...rest, user_id: staff.id, dedupe_key: `${key}:${staff.id}` }));
  return { ...(await enqueueMessages(service, items)), staff: items.length };
}

/** Claims a daily job slot so a second tick on the same day stays quiet. */
async function claimRun(service: SupabaseClient, kind: DailyReminderKind, today: string) {
  const { data, error } = await service
    .from('reminder_runs')
    .upsert({ kind, run_date: today }, { onConflict: 'kind,run_date', ignoreDuplicates: true })
    .select('kind');
  if (error) {
    if (isMissingSchema(error)) return 'missing' as const;
    console.error(`[reminders] claimRun ${kind} failed`, error.message);
    return 'error' as const;
  }
  return data && data.length > 0 ? ('claimed' as const) : ('already' as const);
}

/** Enqueues today's fee reminders (all active students, regardless of WhatsApp opt-in). */
export async function enqueueFeeReminders(service: SupabaseClient, today: string) {
  await refreshFeeStatus(service);
  const [{ data: students }, { data: routes }] = await Promise.all([
    service
      .from('profiles')
      .select('id, full_name, route_id, payment_reference, wants_ac, fee_due_date, fee_extended_until')
      .eq('role', 'student')
      .eq('status', 'active')
      .lte('fee_due_date', addDays(today, REMIND_DAYS))
      .limit(5000),
    service.from('routes').select('id, price'),
  ]);

  const priceByRoute = new Map((routes ?? []).map((route) => [route.id as string, Number(route.price)]));
  type StudentFee = FeeFields & {
    id: string;
    full_name: string | null;
    route_id: string | null;
    payment_reference?: string | null;
    wants_ac?: boolean | null;
  };
  const items: QueuedMessageInput[] = [];
  for (const student of (students ?? []) as StudentFee[]) {
    const due = student.fee_due_date;
    if (!due) continue;
    const reminder = feeReminderFor(student, today);
    if (!reminder) continue;
    const price = priceByRoute.get(student.route_id ?? '');
    const amount = price ? formatPkr(monthlyFee(price, Boolean(student.wants_ac))) : 'your monthly fee';
    const ref = student.payment_reference ? ` (ref ${student.payment_reference})` : '';
    if (reminder === 'due') {
      items.push({
        user_id: student.id,
        kind: 'fee_due',
        title: 'Fee due soon',
        body: `Your transport fee of ${amount}${ref} is due ${feeDate(due, today)}. Tap Pay to upload your receipt.`,
        url: '/dashboard?tab=fees',
        dedupe_key: `fee_due:${due}:${student.id}`,
        urgent: false,
      });
    } else {
      items.push({
        user_id: student.id,
        kind: 'fee_overdue',
        title: 'Fee overdue',
        body: `Your transport fee of ${amount}${ref} is past due. Please upload your payment receipt in the app.`,
        url: '/dashboard?tab=fees',
        dedupe_key: `fee_overdue:${due}:${student.id}`,
        urgent: true,
      });
    }
  }
  return (await enqueueMessages(service, items)).queued;
}

async function enqueueSeatReminders(service: SupabaseClient, today: string, now: Date) {
  const { data: holiday } = await service.from('holidays').select('reason').eq('date', today).maybeSingle();
  if (holiday) return 0;
  const { data, error } = await service
    .from('daily_assignments')
    .select('student_id')
    .eq('assignment_date', today)
    .eq('seat_confirmed', false)
    .is('attendance_status', null)
    .limit(5000);
  if (error || !data?.length) return 0;
  const expiresAt = new Date(now.getTime() + 3 * 60 * 60 * 1000).toISOString();
  const ids = [...new Set(data.map((row) => row.student_id as string))];
  const items: QueuedMessageInput[] = ids.map((id) => ({
    user_id: id,
    kind: 'seat_confirm',
    title: 'Riding today?',
    body: 'Tap to confirm your seat so your driver knows you’re coming.',
    url: '/dashboard',
    dedupe_key: `seat:${today}:${id}`,
    // Goes at 6 AM, before the first pickups, not when quiet hours end at 7.
    urgent: true,
    expires_at: expiresAt,
  }));
  return (await enqueueMessages(service, items)).queued;
}

async function enqueueDriverCheckReminders(service: SupabaseClient, today: string, now: Date) {
  const { data: holiday } = await service.from('holidays').select('reason').eq('date', today).maybeSingle();
  if (holiday) return 0;
  const [runsRes, legacyRes, checksRes] = await Promise.all([
    service.from('run_trips').select('driver_id').eq('run_date', today).not('driver_id', 'is', null).limit(500),
    service.from('daily_assignments').select('driver_id').eq('assignment_date', today).not('driver_id', 'is', null).limit(5000),
    service.from('vehicle_checks').select('driver_id').eq('check_date', today).limit(500),
  ]);
  const assigned = new Set<string>();
  if (!runsRes.error) for (const row of (runsRes.data ?? []) as { driver_id: string | null }[]) if (row.driver_id) assigned.add(row.driver_id);
  if (!legacyRes.error) for (const row of (legacyRes.data ?? []) as { driver_id: string | null }[]) if (row.driver_id) assigned.add(row.driver_id);
  const checked = new Set<string>(
    checksRes.error ? [] : ((checksRes.data ?? []) as { driver_id: string }[]).map((row) => row.driver_id),
  );
  const expiresAt = new Date(now.getTime() + 3 * 60 * 60 * 1000).toISOString();
  const items: QueuedMessageInput[] = [...assigned]
    .filter((id) => !checked.has(id))
    .map((driverId) => ({
      user_id: driverId,
      kind: 'driver_check',
      title: 'Morning van check due',
      body: 'Open the driver app and complete today’s safety check before leaving.',
      url: '/driver/dashboard',
      dedupe_key: `driver_check:${today}:${driverId}`,
      urgent: true,
      expires_at: expiresAt,
    }));
  return (await enqueueMessages(service, items)).queued;
}

async function enqueueDriverTomorrowReminders(service: SupabaseClient, today: string): Promise<number> {
  const tomorrow = addDays(today, 1);
  // Keep the claim (-1 sentinel) on non-service days so the 5-minute clock
  // doesn't re-run 12x every Saturday night or holiday eve.
  if (weekdayOf(tomorrow) === 'Sunday') return -1;
  const { data: holiday } = await service.from('holidays').select('reason').eq('date', tomorrow).maybeSingle();
  if (holiday) return -1;

  const [runsRes, legacyRes] = await Promise.all([
    service.from('run_trips').select('driver_id').eq('run_date', tomorrow).not('driver_id', 'is', null).limit(500),
    service.from('daily_assignments').select('driver_id').eq('assignment_date', tomorrow).not('driver_id', 'is', null).limit(5000),
  ]);

  const shiftsByDriver = new Map<string, number>();
  if (!runsRes.error) {
    for (const row of (runsRes.data ?? []) as { driver_id: string | null }[]) {
      if (row.driver_id) shiftsByDriver.set(row.driver_id, (shiftsByDriver.get(row.driver_id) ?? 0) + 1);
    }
  }
  const ridersByDriver = new Map<string, number>();
  if (!legacyRes.error) {
    for (const row of (legacyRes.data ?? []) as { driver_id: string | null }[]) {
      if (row.driver_id) ridersByDriver.set(row.driver_id, (ridersByDriver.get(row.driver_id) ?? 0) + 1);
    }
  }

  const allDriverIds = new Set<string>([...shiftsByDriver.keys(), ...ridersByDriver.keys()]);
  if (!allDriverIds.size) return 0;

  const label = new Date(`${tomorrow}T00:00:00Z`).toLocaleDateString('en-PK', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
  const items: QueuedMessageInput[] = [...allDriverIds].map((driverId) => {
    const shifts = shiftsByDriver.get(driverId) ?? 0;
    const riders = ridersByDriver.get(driverId) ?? 0;
    const body =
      shifts > 0 && riders > 0
        ? `You have ${shifts} shift${shifts === 1 ? '' : 's'} and ${riders} rider${riders === 1 ? '' : 's'} assigned. Open the app to see stops and riders.`
        : shifts > 0
          ? `You have ${shifts} shift${shifts === 1 ? '' : 's'} assigned. Open the app to see stops and riders.`
          : `You have ${riders} rider${riders === 1 ? '' : 's'} assigned. Open the app to see your plan.`;
    return {
      user_id: driverId,
      kind: 'driver_tomorrow',
      title: `Tomorrow’s schedule (${label})`,
      body,
      url: '/driver/dashboard',
      dedupe_key: `driver_tomorrow:${tomorrow}:${driverId}`,
      urgent: true,
    };
  });
  return (await enqueueMessages(service, items)).queued;
}

async function enqueueMissingDocsReminders(service: SupabaseClient, today: string) {
  const [studentsRes, docsRes] = await Promise.all([
    service.from('profiles').select('id').eq('role', 'student').in('status', ['active', 'pending']).limit(5000),
    service.from('student_documents').select('student_id, status').eq('kind', 'photo').limit(5000),
  ]);
  if (studentsRes.error || docsRes.error) return 0;
  const hasPhoto = new Set<string>(
    ((docsRes.data ?? []) as { student_id: string; status: string }[])
      .filter((doc) => doc.status !== 'rejected')
      .map((doc) => doc.student_id),
  );
  const monthKey = today.slice(0, 7);
  const items: QueuedMessageInput[] = ((studentsRes.data ?? []) as { id: string }[])
    .filter((student) => !hasPhoto.has(student.id))
    .map((student) => ({
      user_id: student.id,
      kind: 'missing_docs',
      title: 'Passport photo needed',
      body: 'Please upload a clear passport photo in the app so drivers can recognise you at pickup.',
      url: '/dashboard?tab=me',
      dedupe_key: `missing_docs:${monthKey}:${student.id}`,
      urgent: false,
    }));
  return (await enqueueMessages(service, items)).queued;
}

async function enqueueWeekendReminders(service: SupabaseClient, today: string, kind: 'next_week' | 'not_booked') {
  const monday = addDays(today, kind === 'next_week' ? 2 : 1);
  const { data: riders, error } = await fetchWeek(service, monday);
  if (error) return 0;
  const due = riders.filter((rider) => rider.state === (kind === 'next_week' ? 'booked' : 'empty'));
  if (!due.length) return 0;

  const items: QueuedMessageInput[] = [];
  if (kind === 'next_week') {
    for (const rider of due) {
      items.push({
        user_id: rider.id,
        kind: 'next_week',
        title: 'Your rides next week',
        body: `${nextWeekText(rider.rides, rider.last_ride, monday)} Tap to change anything.`,
        url: '/dashboard?tab=book',
        dedupe_key: `next_week:${monday}:${rider.id}`,
        urgent: false,
      });
    }
  } else {
    const [settings, holiday, away, later] = await Promise.all([
      fetchOperationsSettings(service),
      service.from('holidays').select('date').eq('date', monday).limit(1),
      service.rpc('students_on_break', { p_date: monday }),
      service.from('profiles').select('id').gt('fee_start_date', monday).limit(1000),
    ]);
    const noMonday = new Set([
      ...((away.data ?? []) as string[]),
      ...((later.data ?? []) as { id: string }[]).map((row) => row.id),
    ]);
    const closes = formatClock((settings ?? DEFAULT_OPERATIONS_SETTINGS).pickup_cutoff);
    for (const rider of due) {
      items.push({
        user_id: rider.id,
        kind: 'not_booked',
        title: 'Book next week’s rides',
        body:
          holiday.data?.length || noMonday.has(rider.id)
            ? 'No rides booked for next week. Tap to book.'
            : `No rides booked for next week. Monday closes at ${closes} tonight.`,
        url: '/dashboard?tab=book',
        dedupe_key: `not_booked:${monday}:${rider.id}`,
        urgent: false,
      });
    }
  }
  return (await enqueueMessages(service, items)).queued;
}

/**
 * Runs one daily job once a day, whatever calls it first: the 5-minute clock or
 * a daily Vercel job. "Tomorrow's shifts" with no trips yet (the plan isn't
 * published) gives its slot back, so a later call tries again.
 */
export async function runReminderJob(service: SupabaseClient, job: DailyReminderKind, now = new Date()) {
  const date = getPakistanDate(now);
  const claimed = await claimRun(service, job, date);
  if (claimed !== 'claimed') return claimed;
  let queued = 0;
  try {
    queued = await queueJob(service, job, date, now);
  } catch (error) {
    await service.from('reminder_runs').delete().eq('kind', job).eq('run_date', date);
    throw error;
  }
  if (job === 'driver_tomorrow' && queued === 0) await service.from('reminder_runs').delete().eq('kind', job).eq('run_date', date);
  return queued < 0 ? 0 : queued;
}

/** Runs any daily reminder job whose Pakistan-time window is currently open. */
export async function runScheduledReminders(service: SupabaseClient, now = new Date()) {
  const date = getPakistanDate(now);
  const time = getPakistanTime(now);
  const jobs = dueDailyJobs(time, weekdayOf(date));
  const ran: Record<string, number> = {};
  for (const job of jobs) {
    const result = await runReminderJob(service, job, now).catch((error) => {
      console.error(`[reminders] ${job} failed`, error instanceof Error ? error.message : error);
      return 'error' as const;
    });
    if (result === 'missing') return { date, time, ran, skipped: 'reminders table missing' };
    if (typeof result === 'number') ran[job] = result;
  }
  return { date, time, ran };
}

async function queueJob(service: SupabaseClient, job: DailyReminderKind, date: string, now: Date): Promise<number> {
  switch (job) {
    case 'fee_reminders':
      return enqueueFeeReminders(service, date);
    case 'seat_reminders':
      return enqueueSeatReminders(service, date, now);
    case 'driver_check':
      return enqueueDriverCheckReminders(service, date, now);
    case 'driver_tomorrow':
      return enqueueDriverTomorrowReminders(service, date);
    case 'missing_docs':
      return enqueueMissingDocsReminders(service, date);
    case 'weekend_sat':
      return enqueueWeekendReminders(service, date, 'next_week');
    case 'weekend_sun':
      return enqueueWeekendReminders(service, date, 'not_booked');
  }
}
