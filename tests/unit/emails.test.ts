import { describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { AUTH_EMAILS, authEmailHtml } from '@/lib/email/auth-emails';
import { messageEmail } from '@/lib/email/message';
import { sendInboxEmails } from '@/lib/email/outbox';
import { mailFailure, type Mail, type MailResult } from '@/lib/email/send';
import { drainInboxQueue } from '@/lib/messages/queue';
import { APPROVED_TEXT } from '@/lib/messages/rules';

describe('sign-in emails', () => {
  // Changed one on purpose? npx vitest run tests/unit/emails.test.ts -u
  it.each(AUTH_EMAILS)('docs/emails/$file.html is up to date', async (email) => {
    await expect(authEmailHtml(email)).toMatchFileSnapshot(`../../docs/emails/${email.file}.html`);
  });
});

describe('a message as an email', () => {
  const site = 'https://example.test';
  it('greets by first name and links into the app', () => {
    const mail = messageEmail({ kind: 'photo_back', title: 'Please send a photo again', body: 'It is blurry.', url: '/dashboard', name: 'Test Rider' }, site);
    expect(mail.subject).toBe('Please send a photo again');
    expect(mail.text).toContain('Hi Test,');
    expect(mail.text).toContain('Send the photo again: https://example.test/dashboard');
    expect(mail.html).toContain('href="https://example.test/dashboard"');
  });
  it('never lets typed text become HTML, a header or a link elsewhere', () => {
    const mail = messageEmail({ kind: 'x', title: 'A\r\nBcc: b@example.test', body: '<img src=x onerror=alert(1)>', url: '//evil.test', name: '<b>x</b>' }, site);
    expect(mail.subject).not.toMatch(/[\r\n]/);
    expect(mail.html).not.toContain('<img src=x');
    expect(mail.html).not.toContain('<b>x');
    expect(mail.html + mail.text).not.toContain('evil.test');
  });
});

describe('when the mail server says no', () => {
  it('tells a bad address from a problem that stops everyone', () => {
    expect(mailFailure({ code: 'EAUTH', responseCode: 535 })).toMatchObject({ result: 'stop', reason: expect.stringContaining('password') });
    expect(mailFailure({ code: 'EENVELOPE', responseCode: 550, response: '550 5.1.1 no such user' })).toMatchObject({ result: 'bad' });
    expect(mailFailure({ code: 'EENVELOPE', responseCode: 550, response: '550 5.4.5 Daily user sending limit exceeded' })).toMatchObject({ result: 'stop' });
    expect(mailFailure({ code: 'ETIMEDOUT' })).toMatchObject({ result: 'stop' });
  });
});

/** Just enough of the database: rows, and updates that only hit unclaimed ones. */
function world(rows: Record<string, unknown>[], people: Record<string, unknown>[], sentToday = 0) {
  const service = {
    from: (table: string) => {
      const tests: ((row: Record<string, unknown>) => boolean)[] = [];
      let change: Record<string, unknown> | null = null;
      let counting = false;
      const q = {
        select: (_: string, options?: { count?: string }) => ((counting = Boolean(options?.count)), q),
        update: (values: Record<string, unknown>) => ((change = values), q),
        eq: (key: string, value: unknown) => (tests.push((row) => row[key] === value), q),
        is: (key: string, value: unknown) => (tests.push((row) => (row[key] ?? null) === value), q),
        in: (key: string, values: unknown[]) => (tests.push((row) => values.includes(row[key])), q),
        or: () => q, gte: () => q, lte: (key: string) => (key === 'expires_at' && tests.push((row) => row[key] != null), q), lt: () => q, order: () => q, limit: () => q,
        then: (done: (answer: unknown) => unknown) => {
          if (counting) return done({ count: sentToday, error: null });
          const hits = (table === 'profiles' ? people : rows).filter((row) => tests.every((test) => test(row)));
          if (change) hits.forEach((row) => Object.assign(row, change));
          return done({ data: hits.map((row) => ({ ...row })), error: null });
        },
      };
      return q;
    },
  };
  return service as unknown as SupabaseClient;
}

describe('sending the inbox by email', () => {
  const message = (id: string, user_id: string, more = {}) => ({ id, user_id, kind: 'approved', title: 'You’re approved', body: 'Book your rides.', url: '/dashboard', status: 'sent', email_status: null, ...more });
  const student = (id: string, email = `${id}@example.test`) => ({ id, email, full_name: 'Test Rider', role: 'student' });
  const post = (answer: (mail: Mail) => MailResult = () => ({ result: 'ok' })) => {
    const sent: string[] = [];
    const texts: string[] = [];
    return { sent, texts, send: async (mail: Mail) => { const said = answer(mail); if (said.result === 'ok') { sent.push(mail.to); texts.push(mail.text); } return said; }, close: () => {} };
  };

  it('emails each student once, only about joining, and nobody else', async () => {
    const rows = [message('1', 'a'), message('2', 'driver'), message('3', 'none'), message('4', 'a', { kind: 'seat_confirm' })];
    const service = world(rows, [student('a'), student('none', 'x@no-login.invalid'), { ...student('driver'), role: 'driver' }]);
    const mail = post();
    expect(await sendInboxEmails(service, new Date(), mail)).toMatchObject({ emailed: 1, emailFailed: 0 });
    expect(await sendInboxEmails(service, new Date(), mail)).toMatchObject({ emailed: 0 });
    expect(mail.sent).toEqual(['a@example.test']);
    // The database still says "book your rides"; there is nothing to book yet.
    expect(mail.texts[0]).toContain(APPROVED_TEXT);
    expect(mail.texts[0]).not.toContain('Book your rides');
    expect(rows.map((row) => row.email_status)).toEqual(['sent', 'skipped', 'skipped', null]);
  });
  it('reminds someone who stopped signing up, but not if they finished meanwhile', async () => {
    const reminder = { kind: 'unfinished', title: 'Only your CNIC photos are left', body: 'Send them.', status: 'no_device' };
    const rows = [message('1', 'a', reminder), message('2', 'b', reminder)];
    const mail = post();
    await sendInboxEmails(world(rows, [{ ...student('a'), status: 'payment_pending' }, { ...student('b'), status: 'pending' }]), new Date(), mail);
    expect(mail.sent).toEqual(['a@example.test']);
    expect(mail.texts[0]).toContain('Finish signing up: ');
    expect(rows.map((row) => row.email_status)).toEqual(['sent', 'skipped']);
  });
  it('carries on past a bad address, and gives the rest back when the mailbox stops', async () => {
    const rows = [message('1', 'bad'), message('2', 'a'), message('3', 'b'), message('4', 'c')];
    const service = world(rows, ['bad', 'a', 'b', 'c'].map((id) => student(id)));
    const mail = post(({ to }) => (to.startsWith('bad') ? { result: 'bad', reason: 'no' } : to.startsWith('b@') ? { result: 'stop', reason: 'limit' } : { result: 'ok' }));
    expect(await sendInboxEmails(service, new Date(), mail)).toEqual({ emailed: 1, emailFailed: 1, emailNote: 'limit' });
    expect(rows.map((row) => row.email_status)).toEqual(['failed', 'sent', null, null]);
  });
  it('stops at the daily limit, and does nothing without a mailbox', async () => {
    const rows = [message('1', 'a')];
    expect(await sendInboxEmails(world(rows, [student('a')], 9999), new Date(), post())).toMatchObject({ emailed: 0, emailNote: expect.stringContaining('limit') });
    expect(await sendInboxEmails(world(rows, [student('a')]), new Date(), null)).toEqual({ emailed: 0, emailFailed: 0 });
    expect(rows[0].email_status).toBeNull();
  });

  it('leaves reminders from the old dashboards waiting, unsent', async () => {
    const rows = [message('1', 'a', { status: 'queued', attempts: 0 }), message('2', 'a', { kind: 'fee_due', status: 'queued', attempts: 0 })];
    await drainInboxQueue(world(rows, [student('a')]));
    expect(rows.map((row) => row.status)).toEqual(['no_device', 'queued']);
  });
});
