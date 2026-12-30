import { describe, expect, it } from 'vitest';
import { failText, looksOffline } from '@/lib/offline';

describe('offline wording', () => {
  it('spots a dropped connection in each browser', () => {
    for (const message of ['TypeError: Failed to fetch', 'TypeError: Load failed', 'TypeError: NetworkError when attempting to fetch resource.']) {
      expect(looksOffline(message)).toBe(true);
    }
    expect(looksOffline('duplicate key value violates unique constraint')).toBe(false);
  });

  it('says what did not save, and why', () => {
    expect(failText('Couldn’t add the route', 'TypeError: Failed to fetch')).toBe('Couldn’t add the route. No connection. Check your internet and try again.');
    expect(failText('Couldn’t add the route', 'duplicate key')).toBe('Couldn’t add the route: duplicate key');
  });
});

describe('plainError', () => {
  it('rewrites only dropped-connection errors', async () => {
    const { plainError } = await import('@/lib/offline');
    expect(plainError('Could not update driver: TypeError: Failed to fetch')).toBe('Could not update driver. No connection. Check your internet and try again.');
    expect(plainError('Could not update driver: permission denied')).toBe('Could not update driver: permission denied');
  });
});
