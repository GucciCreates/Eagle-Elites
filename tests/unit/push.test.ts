import { afterEach, describe, expect, it, vi } from 'vitest';
import { isGone, pushConfig } from '@/lib/push/send';
import { isIos, keyToBytes } from '@/lib/push/client';

afterEach(() => vi.unstubAllEnvs());

describe('push config', () => {
  it('is off until both keys and a subject are set', () => {
    vi.stubEnv('NEXT_PUBLIC_VAPID_PUBLIC_KEY', '');
    vi.stubEnv('VAPID_PRIVATE_KEY', 'private');
    vi.stubEnv('VAPID_SUBJECT', 'mailto:office@example.test');
    expect(pushConfig()).toBeNull();

    vi.stubEnv('NEXT_PUBLIC_VAPID_PUBLIC_KEY', 'public');
    expect(pushConfig()).toEqual({ publicKey: 'public', privateKey: 'private', subject: 'mailto:office@example.test' });
  });

  it('falls back to the site URL as the subject, and needs mailto: or https://', () => {
    vi.stubEnv('NEXT_PUBLIC_VAPID_PUBLIC_KEY', 'public');
    vi.stubEnv('VAPID_PRIVATE_KEY', 'private');
    vi.stubEnv('VAPID_SUBJECT', '');
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://eagle.example.test');
    expect(pushConfig()?.subject).toBe('https://eagle.example.test');

    vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'http://127.0.0.1:3000');
    expect(pushConfig()).toBeNull();
  });
});

describe('push delivery', () => {
  it('treats 404 and 410 as an expired phone, other failures as retryable', () => {
    expect(isGone({ statusCode: 410 })).toBe(true);
    expect(isGone({ statusCode: 404 })).toBe(true);
    expect(isGone({ statusCode: 429 })).toBe(false);
    expect(isGone(new Error('socket hang up'))).toBe(false);
    expect(isGone(null)).toBe(false);
  });
});

describe('push in the browser', () => {
  it('turns the base64url VAPID key into the raw bytes', () => {
    expect([...keyToBytes('AQID_w')]).toEqual([1, 2, 3, 255]);
  });

  it('spots iPhones and iPads, including iPads that say they are Macs', () => {
    expect(isIos('Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X)')).toBe(true);
    expect(isIos('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5)).toBe(true);
    expect(isIos('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 0)).toBe(false);
    expect(isIos('Mozilla/5.0 (Linux; Android 14; Pixel 8)')).toBe(false);
  });
});
