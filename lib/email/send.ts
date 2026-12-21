import 'server-only';
import nodemailer from 'nodemailer';
import { BRAND } from '@/lib/brand';

/**
 * Emails the app itself sends (reminders, approvals). Sign-in emails go out
 * from Supabase with the same mailbox. Needs EMAIL_USER and EMAIL_PASSWORD
 * (docs/AUTH_SETUP.md, section 6); without them nothing is sent or marked.
 */
export type Mail = { to: string; subject: string; html: string; text: string };
/** ok; bad: this address can't get mail; stop: nobody can right now, try later. */
export type MailResult = { result: 'ok' } | { result: 'bad' | 'stop'; reason: string };
export type Mailer = { send: (mail: Mail) => Promise<MailResult>; close: () => void };

const DEFAULT_LIMIT = 350;

export function emailConfig() {
  const user = process.env.EMAIL_USER?.trim() ?? '';
  // Google shows app passwords in four groups; the spaces are not part of it.
  const pass = process.env.EMAIL_PASSWORD?.replace(/\s+/g, '') ?? '';
  if (!user || !pass) return null;
  const port = Number(process.env.EMAIL_PORT) || 465;
  const limit = Number(process.env.EMAIL_DAILY_LIMIT);
  return {
    user,
    pass,
    port,
    host: process.env.EMAIL_HOST?.trim() || 'smtp.gmail.com',
    from: process.env.EMAIL_FROM?.trim() || user,
    // Gmail allows about 500 a day. The rest is left for password resets.
    limit: Number.isFinite(limit) && limit > 0 ? limit : DEFAULT_LIMIT,
  };
}

type SmtpError = { code?: string; responseCode?: number; response?: string; message?: string };

/** Plain words for the office, and whether to carry on with the next address. */
export function mailFailure(error: unknown): MailResult {
  const { code, responseCode, response, message } = (error ?? {}) as SmtpError;
  const said = `${response ?? ''} ${message ?? ''}`;
  if (code === 'EAUTH' || responseCode === 535) return { result: 'stop', reason: 'The mailbox refused the password. Make a new app password.' };
  if (/5\.4\.5|limit exceeded|quota/i.test(said)) return { result: 'stop', reason: 'The mailbox reached its daily limit.' };
  if (code === 'EENVELOPE' && (responseCode ?? 0) >= 500) return { result: 'bad', reason: 'This address can’t receive email.' };
  return { result: 'stop', reason: 'Could not reach the mail server.' };
}

export function createMailer(): Mailer | null {
  const config = emailConfig();
  if (!config) return null;
  const transport = nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.port === 465,
    requireTLS: config.port !== 465,
    auth: { user: config.user, pass: config.pass },
    pool: true,
    maxConnections: 1,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  });
  return {
    send: async (mail) => {
      try {
        await transport.sendMail({ from: { name: BRAND.name, address: config.from }, ...mail });
        return { result: 'ok' };
      } catch (error) {
        return mailFailure(error);
      }
    },
    close: () => transport.close(),
  };
}
