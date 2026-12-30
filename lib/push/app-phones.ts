import 'server-only';
import { createSign } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { PushPayload, PushSummary } from './send';

/**
 * Alerts to the phone app, through Google's free Firebase service. Needs one env
 * var, FIREBASE_SERVICE_ACCOUNT: the key file from the Firebase project, whole
 * (docs/phone-apps.md, "Switching alerts on"). Without it nothing is sent.
 */

type Account = { project_id: string; client_email: string; private_key: string };

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
/** The app makes this channel (mobile/src/phone-alerts.ts); Android shows its name in the phone's settings. */
const CHANNEL = 'updates';

export function firebaseAccount(): Account | null {
  try {
    const account = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT || 'null') as Partial<Account> | null;
    return account?.project_id && account.client_email && account.private_key ? (account as Account) : null;
  } catch {
    console.error('[alerts] FIREBASE_SERVICE_ACCOUNT is not the whole key file');
    return null;
  }
}

const b64 = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
let pass: { key: string; token: string; until: number } | null = null;

/** Google's pass for sending, good for an hour. */
async function accessToken(account: Account) {
  const now = Math.floor(Date.now() / 1000);
  if (pass && pass.key === account.private_key && pass.until > now + 60) return pass.token;
  const unsigned = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({ iss: account.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging', aud: TOKEN_URL, iat: now, exp: now + 3600 })}`;
  const assertion = `${unsigned}.${createSign('RSA-SHA256').update(unsigned).sign(account.private_key, 'base64url')}`;
  const response = await fetch(TOKEN_URL, {
    method: 'POST',
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }),
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error(`Google refused the key (${response.status})`);
  const answer = (await response.json()) as { access_token: string; expires_in: number };
  pass = { key: account.private_key, token: answer.access_token, until: now + answer.expires_in };
  return pass.token;
}

/** Sends one alert to every app phone of these users. Never throws. */
export async function sendToAppPhones(service: SupabaseClient, userIds: string[], payload: PushPayload, ttl: number): Promise<PushSummary> {
  const account = firebaseAccount();
  const summary: PushSummary = { sent: 0, failed: 0, removed: 0, configured: Boolean(account) };
  if (!account || !userIds.length) return summary;
  const { data, error } = await service.from('app_phones').select('token').in('user_id', userIds);
  // Missing table = migration 20270103000000 not applied yet: nothing to send.
  if (error || !data?.length) return summary;

  let bearer: string;
  try {
    bearer = await accessToken(account);
  } catch (problem) {
    console.error('[alerts]', problem instanceof Error ? problem.message : problem);
    return { ...summary, failed: data.length };
  }
  const gone: string[] = [];
  await Promise.all(
    (data as { token: string }[]).map(async ({ token }) => {
      try {
        const response = await fetch(`https://fcm.googleapis.com/v1/projects/${account.project_id}/messages:send`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${bearer}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: {
              token,
              notification: { title: payload.title, body: payload.body },
              data: { url: payload.url ?? '/dashboard' },
              android: { priority: 'HIGH', ttl: `${ttl}s`, notification: { channel_id: CHANNEL, ...(payload.tag && { tag: payload.tag }) } },
            },
          }),
          signal: AbortSignal.timeout(8000),
        });
        if (response.ok) summary.sent += 1;
        // The app was removed, or the student logged out.
        else if (response.status === 404) gone.push(token);
        else {
          summary.failed += 1;
          console.error('[alerts] Google answered', response.status);
        }
      } catch {
        summary.failed += 1;
      }
    }),
  );
  if (gone.length) {
    await service.from('app_phones').delete().in('token', gone);
    summary.removed = gone.length;
  }
  return summary;
}
