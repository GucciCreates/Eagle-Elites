import { createECDH, randomBytes } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import webpush, { WebPushError } from 'web-push';
import { sendPushToUsers } from '@/lib/push/send';

beforeAll(() => {
  const keys = webpush.generateVAPIDKeys();
  vi.stubEnv('NEXT_PUBLIC_VAPID_PUBLIC_KEY', keys.publicKey);
  vi.stubEnv('VAPID_PRIVATE_KEY', keys.privateKey);
  vi.stubEnv('VAPID_SUBJECT', 'mailto:office@example.test');
});
afterAll(() => vi.unstubAllEnvs());
afterEach(() => vi.restoreAllMocks());

function phoneKeys() {
  const ecdh = createECDH('prime256v1');
  ecdh.generateKeys();
  return { p256dh: ecdh.getPublicKey().toString('base64url'), auth: randomBytes(16).toString('base64url') };
}

/** Just enough of the Supabase client for sendPushToUsers. */
function fakeService(rows: { id: string; endpoint: string; p256dh: string; auth: string }[]) {
  const deleted: string[] = [];
  const service = {
    from: () => ({
      select: () => ({ in: async () => ({ data: rows, error: null }) }),
      delete: () => ({
        in: async (_column: string, ids: string[]) => {
          deleted.push(...ids);
          return { error: null };
        },
      }),
    }),
  } as unknown as SupabaseClient;
  return { service, deleted };
}

describe('sendPushToUsers', () => {
  it('counts sends, forgets phones that are gone and keeps ones that failed for now', async () => {
    const send = vi.spyOn(webpush, 'sendNotification').mockImplementation(async (subscription) => {
      if (subscription.endpoint.endsWith('/gone')) throw new WebPushError('Gone', 410, {}, '', subscription.endpoint);
      if (subscription.endpoint.endsWith('/down')) throw new Error('socket hang up');
      return { statusCode: 201, body: '', headers: {} };
    });
    const { service, deleted } = fakeService([
      { id: 'a', endpoint: 'https://push.example.test/ok', ...phoneKeys() },
      { id: 'b', endpoint: 'https://push.example.test/gone', ...phoneKeys() },
      { id: 'c', endpoint: 'https://push.example.test/down', ...phoneKeys() },
    ]);

    const summary = await sendPushToUsers(service, ['u1', 'u1', 'u2'], { title: 'Your ride is on the way', body: 'Vehicle EE-12 has left.', tag: 'trip-2026-12-09-morning' });

    expect(summary).toEqual({ sent: 1, failed: 1, removed: 1, configured: true });
    expect(deleted).toEqual(['b']);
    const [, payload, options] = send.mock.calls[0];
    expect(JSON.parse(String(payload))).toEqual({ title: 'Your ride is on the way', body: 'Vehicle EE-12 has left.', tag: 'trip-2026-12-09-morning', url: '/dashboard' });
    expect(options).toMatchObject({ TTL: 1800, urgency: 'high' });
  });

  it('builds an encrypted, VAPID-signed request that expires after 30 minutes', () => {
    const keys = webpush.generateVAPIDKeys();
    const details = webpush.generateRequestDetails(
      { endpoint: 'https://push.example.test/ok', keys: phoneKeys() },
      JSON.stringify({ title: 't', body: 'b' }),
      { vapidDetails: { subject: 'mailto:office@example.test', publicKey: keys.publicKey, privateKey: keys.privateKey }, TTL: 1800, urgency: 'high' },
    );
    expect(details.headers['Content-Encoding']).toBe('aes128gcm');
    expect(details.headers.TTL).toBe(1800);
    expect(String(details.headers.Authorization)).toMatch(/^vapid t=.+, k=.+/);
  });

  it('sends nothing when no one is listed', async () => {
    const send = vi.spyOn(webpush, 'sendNotification');
    const { service } = fakeService([{ id: 'a', endpoint: 'https://push.example.test/ok', ...phoneKeys() }]);
    expect(await sendPushToUsers(service, [], { title: 't', body: 'b' })).toEqual({ sent: 0, failed: 0, removed: 0, configured: true });
    expect(send).not.toHaveBeenCalled();
  });
});
