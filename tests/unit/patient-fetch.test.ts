import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { looksOffline } from '@/lib/offline';
import { ANSWER_MS, patientFetch, UPLOAD_MS } from '@/lib/supabase/patient-fetch';

const stuck = vi.fn((_: unknown, init?: RequestInit) => new Promise<Response>((_done, fail) => init?.signal?.addEventListener('abort', () => fail(init.signal?.reason))));

describe('patientFetch', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.stubGlobal('fetch', stuck); });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
  const outcome = (url: string, init?: RequestInit) => {
    const seen: { error?: Error } = {};
    patientFetch(url, init).catch((error: Error) => { seen.error = error; });
    return seen;
  };

  it('gives up in the words for no internet, and not before', async () => {
    const seen = outcome('https://x.test/rest/v1/ride_times');
    await vi.advanceTimersByTimeAsync(ANSWER_MS - 1);
    expect(seen.error).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1);
    expect(looksOffline(seen.error?.message)).toBe(true);
    expect(seen.error?.name).toBe('AbortError');
  });

  it('gives a photo longer', async () => {
    const photo = outcome('https://x.test/storage/v1/object/student-photos/u/1.jpg');
    const link = outcome('https://x.test/storage/v1/object/sign/student-photos/u/1.jpg');
    await vi.advanceTimersByTimeAsync(ANSWER_MS);
    expect(photo.error).toBeUndefined();
    expect(link.error).toBeDefined();
    await vi.advanceTimersByTimeAsync(UPLOAD_MS);
    expect(photo.error).toBeDefined();
  });

  it('still stops when the caller says so', async () => {
    const caller = new AbortController();
    const seen = outcome('https://x.test/rest/v1/routes', { signal: caller.signal });
    caller.abort(new Error('left the page'));
    await vi.advanceTimersByTimeAsync(0);
    expect(seen.error?.message).toBe('left the page');
  });
});
