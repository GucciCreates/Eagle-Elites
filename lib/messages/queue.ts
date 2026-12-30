import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import { sendInboxEmails, type EmailResult } from '@/lib/email/outbox';
import { peopleWithAlerts, sendPushToUsers } from '@/lib/push/send';
import { isMissingSchema } from '@/lib/supabase/missing-schema';
import { ALERT_KINDS, MAX_ATTEMPTS, messageText } from './rules';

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
  failed: number;
  expired: number;
  skipped?: string;
} & Partial<EmailResult>;

const DEFAULT_TTL = 12 * 60 * 60;

/**
 * Sends up to 100 due messages as free phone alerts. A message for someone with
 * alerts off is only marked; joining news also goes by email.
 */
async function drainPhoneAlerts(service: SupabaseClient, now: Date): Promise<DrainResult> {
  const result: DrainResult = { sent: 0, noDevice: 0, failed: 0, expired: 0 };
  const nowIso = now.toISOString();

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
    .in('kind', ALERT_KINDS)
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

  const reachable = await peopleWithAlerts(service, [...new Set(rows.map((row) => row.user_id))]);

  for (const row of rows) {
    if (!reachable.has(row.user_id)) {
      const { data: marked } = await service.from('inbox_messages').update({ status: 'no_device' }).eq('id', row.id).eq('status', 'queued').select('id');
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
        body: messageText(row),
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

/** Adds the one reminder for people who stopped signing up a day ago or more. */
export async function queueUnfinishedSignups(service: SupabaseClient) {
  const { data, error } = await service.rpc('queue_unfinished_signups');
  // PGRST202: migration 20270104000000 is not applied yet.
  if (error && error.code !== 'PGRST202') console.error('[reminders] unfinished sign-ups', error.message);
  return (data as number | null) ?? 0;
}

/** Adds an alert for everyone whose fee day it is. Runs any number of times a day; each student gets one. */
export async function queueFeeDays(service: SupabaseClient) {
  const { data, error } = await service.rpc('queue_fee_days');
  // PGRST202: migration 20270103000000 is not applied yet.
  if (error && error.code !== 'PGRST202') console.error('[reminders] fee days', error.message);
  return (data as number | null) ?? 0;
}
