import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { siteUrl } from '@/lib/brand';
import { isPlaceholderEmail } from './placeholder';
import { JOINING_KINDS, messageText } from '@/lib/messages/rules';
import { isMissingSchema } from '@/lib/supabase/missing-schema';
import { messageEmail } from './message';
import { createMailer, emailConfig, type Mailer } from './send';

/** An older answer from the office is no longer news. */
const WINDOW_MS = 36 * 60 * 60 * 1000;
const BATCH = 25;

export type EmailResult = { emailed: number; emailFailed: number; emailNote?: string };

type Row = {
  id: string;
  user_id: string;
  kind: string;
  title: string;
  body: string;
  url: string | null;
};

/** How many emails went out in the last 24 hours. */
export async function emailsToday(service: SupabaseClient, now = new Date()) {
  const { count, error } = await service
    .from('inbox_messages')
    // Not head-only: that answer has no error text, so a missing update would go unnoticed.
    .select('id', { count: 'exact' })
    .eq('email_status', 'sent')
    .gte('emailed_at', new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString())
    .limit(1);
  return { count: count ?? 0, error };
}

/**
 * The same messages, by email, to students only: approvals, and applications or
 * photos sent back, and the reminder to finish signing up. Each row is claimed first, so two runs never send it twice.
 */
export async function sendInboxEmails(service: SupabaseClient, now = new Date(), mailer: Mailer | null = createMailer()): Promise<EmailResult> {
  const result: EmailResult = { emailed: 0, emailFailed: 0 };
  if (!mailer) return result;
  try {
    const nowIso = now.toISOString();
    const today = await emailsToday(service, now);
    if (today.error) return { ...result, emailNote: isMissingSchema(today.error) ? 'email needs the database update' : today.error.message };
    const room = Math.min(BATCH, (emailConfig()?.limit ?? BATCH) - today.count);
    if (room <= 0) return { ...result, emailNote: 'Daily email limit reached' };

    const { data, error } = await service
      .from('inbox_messages')
      .select('id, user_id, kind, title, body, url')
      .is('email_status', null)
      .gte('created_at', new Date(now.getTime() - WINDOW_MS).toISOString())
      .in('status', ['sent', 'held', 'no_device', 'failed'])
      .in('kind', JOINING_KINDS)
      .or(`expires_at.is.null,expires_at.gt.${nowIso}`)
      .order('urgent', { ascending: false })
      .order('created_at', { ascending: true })
      .limit(200);
    if (error) return { ...result, emailNote: error.message };
    const rows = (data ?? []) as Row[];
    if (!rows.length) return result;

    const people = await service
      .from('profiles')
      .select('id, email, full_name, status')
      .eq('role', 'student')
      .in('id', [...new Set(rows.map((row) => row.user_id))]);
    if (people.error) return { ...result, emailNote: people.error.message };
    const students = new Map((people.data ?? []).map((person) => [person.id as string, person as { email: string | null; full_name: string | null; status?: string }]));

    const mark = async (id: string, from: 'sending' | null, values: Record<string, unknown>) => {
      const update = service.from('inbox_messages').update(values).eq('id', id);
      const { data: hit } = await (from ? update.eq('email_status', from) : update.is('email_status', null)).select('id');
      return Boolean(hit?.length);
    };

    const site = siteUrl();
    for (const row of rows) {
      if (result.emailed + result.emailFailed >= room) break;
      const student = students.get(row.user_id);
      // They finished while the reminder was waiting.
      const finished = row.kind === 'unfinished' && !['incomplete', 'payment_pending'].includes(student?.status ?? '');
      if (!student?.email || isPlaceholderEmail(student.email) || finished) {
        await mark(row.id, null, { email_status: 'skipped' });
        continue;
      }
      if (!(await mark(row.id, null, { email_status: 'sending' }))) continue;
      const sent = await mailer.send({ to: student.email, ...messageEmail({ ...row, body: messageText(row), name: student.full_name }, site) });
      if (sent.result === 'ok') {
        await mark(row.id, 'sending', { email_status: 'sent', emailed_at: new Date().toISOString(), email_error: null });
        result.emailed += 1;
      } else if (sent.result === 'bad') {
        await mark(row.id, 'sending', { email_status: 'failed', email_error: sent.reason });
        result.emailFailed += 1;
      } else {
        // Nobody's email is going out just now: give it back and try next time.
        await mark(row.id, 'sending', { email_status: null, email_error: sent.reason });
        result.emailNote = sent.reason;
        break;
      }
    }
    return result;
  } finally {
    mailer.close();
  }
}
