import { createVerify, generateKeyPairSync } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sendPushToUsers } from '@/lib/push/send';
import { ALERT_KINDS, JOINING_KINDS } from '@/lib/messages/rules';

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });

function fakeService(tokens: string[]) {
  const removed: string[] = [];
  const service = {
    from: (table: string) => ({
      select: () => ({ in: async () => (table === 'app_phones' ? { data: tokens.map((token) => ({ token })), error: null } : { data: [], error: null }) }),
      delete: () => ({ in: async (_: string, gone: string[]) => { removed.push(...gone); return { error: null }; } }),
    }),
  } as unknown as SupabaseClient;
  return { service, removed };
}

const asked: { url: string; init: RequestInit }[] = [];
function google(statusFor: (token: string) => number, login = 200) {
  asked.length = 0;
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    asked.push({ url, init });
    if (url.includes('oauth2')) return new Response(JSON.stringify({ access_token: 'pass-1', expires_in: 3600 }), { status: login });
    return new Response('{}', { status: statusFor(JSON.parse(String(init.body)).message.token) });
  });
}

let run = 0;
beforeEach(() => {
  // A new address each time, so one test's pass is not used by the next. The key stays the same.
  run += 1;
  vi.stubEnv('FIREBASE_SERVICE_ACCOUNT', JSON.stringify({ project_id: 'eagles-test', client_email: `sender${run}@example.test`, private_key: `${privateKey}${'\n'.repeat(run)}` }));
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('alerts to the phone app', () => {
  it('sends to each phone, forgets one that is gone and keeps one that failed for now', async () => {
    google((token) => ({ gone: 404, busy: 503 })[token] ?? 200);
    const { service, removed } = fakeService(['good', 'gone', 'busy']);
    const summary = await sendPushToUsers(service, ['u1', 'u1'], { title: 'Payment accepted', body: 'The office has your PKR 14,000 for December.', url: '/dashboard#fees', tag: 'receipt_accepted:1' }, 600);
    expect(summary).toEqual({ sent: 1, failed: 1, removed: 1, configured: true });
    expect(removed).toEqual(['gone']);
    const sent = asked.find((request) => String(request.init.body).includes('"good"'))!;
    expect(sent.url).toBe('https://fcm.googleapis.com/v1/projects/eagles-test/messages:send');
    expect(sent.init.headers).toMatchObject({ Authorization: 'Bearer pass-1' });
    expect(JSON.parse(String(sent.init.body)).message).toEqual({
      token: 'good',
      notification: { title: 'Payment accepted', body: 'The office has your PKR 14,000 for December.' },
      data: { url: '/dashboard#fees' },
      android: { priority: 'HIGH', ttl: '600s', notification: { channel_id: 'updates', tag: 'receipt_accepted:1' } },
    });
  });

  it('asks Google for a pass once, signed with the key', async () => {
    google(() => 200);
    const { service } = fakeService(['good']);
    await sendPushToUsers(service, ['u1'], { title: 'a', body: 'b' });
    await sendPushToUsers(service, ['u1'], { title: 'a', body: 'b' });
    const logins = asked.filter((request) => request.url.includes('oauth2'));
    expect(logins).toHaveLength(1);
    const [head, claims, signature] = String((logins[0].init.body as URLSearchParams).get('assertion')).split('.');
    expect(createVerify('RSA-SHA256').update(`${head}.${claims}`).verify(publicKey, signature, 'base64url')).toBe(true);
    expect(JSON.parse(Buffer.from(claims, 'base64url').toString())).toMatchObject({ iss: `sender${run}@example.test`, aud: 'https://oauth2.googleapis.com/token' });
  });

  it('removes no phone when Google refuses the key', async () => {
    google(() => 200, 401);
    const { service, removed } = fakeService(['good', 'other']);
    expect(await sendPushToUsers(service, ['u1'], { title: 'a', body: 'b' })).toEqual({ sent: 0, failed: 2, removed: 0, configured: true });
    expect(removed).toEqual([]);
  });

  it('sends nothing without the key, or with half of one', async () => {
    google(() => 200);
    const { service } = fakeService(['good']);
    for (const key of ['', '{"project_id":']) {
      vi.stubEnv('FIREBASE_SERVICE_ACCOUNT', key);
      expect(await sendPushToUsers(service, ['u1'], { title: 'a', body: 'b' })).toMatchObject({ sent: 0, configured: false });
    }
    expect(asked).toEqual([]);
  });
});

it('emails only the news about joining', () => {
  expect(ALERT_KINDS).toEqual(expect.arrayContaining(JOINING_KINDS));
  expect(JOINING_KINDS).not.toContain('fee_day');
});
