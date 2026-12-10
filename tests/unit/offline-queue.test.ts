import { describe, expect, it } from 'vitest';
import { addArrival, parseArrivals } from '@/lib/ops/offline-queue';
import { failText, looksOffline } from '@/lib/offline';

describe('arrival queue', () => {
  const a = { student_id: 's1', date: '2026-12-10', at: '2026-12-10T02:01:00.000Z' };

  it('keeps the first "I\'m here" per rider and day', () => {
    const later = { ...a, at: '2026-12-10T02:05:00.000Z' };
    expect(addArrival(addArrival([], a), later)).toEqual([a]);
    expect(addArrival([a], { ...a, date: '2026-12-11' })).toHaveLength(2);
  });

  it('reads back only well-formed entries', () => {
    expect(parseArrivals(JSON.stringify([a, { student_id: 1 }, null]))).toEqual([a]);
    expect(parseArrivals('not json')).toEqual([]);
    expect(parseArrivals(null)).toEqual([]);
  });
});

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
