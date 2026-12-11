import { beforeEach, describe, expect, it, vi } from 'vitest';
import { clearSharedRequests, sharedRequest } from '@/lib/admin/shared-request';

describe('sharedRequest', () => {
  beforeEach(() => clearSharedRequests());

  it('asks once for callers within the time limit', async () => {
    const load = vi.fn(async () => ({ data: [1], error: null }));
    const [a, b] = await Promise.all([sharedRequest('k', load, 15_000, 0), sharedRequest('k', load, 15_000, 5_000)]);
    expect(load).toHaveBeenCalledTimes(1);
    expect(a).toBe(b);
  });

  it('asks again once the result is older than the limit', async () => {
    const load = vi.fn(async () => ({ data: [1], error: null }));
    await sharedRequest('k', load, 15_000, 0);
    await sharedRequest('k', load, 15_000, 15_000);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('never reuses a failed result', async () => {
    const load = vi.fn(async () => ({ data: null, error: { message: 'offline' } }));
    await sharedRequest('k', load, 15_000, 0);
    await Promise.resolve();
    await sharedRequest('k', load, 15_000, 1_000);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('starts fresh after clearing', async () => {
    const load = vi.fn(async () => ({ data: [1], error: null }));
    await sharedRequest('k', load, 15_000, 0);
    clearSharedRequests();
    await sharedRequest('k', load, 15_000, 1_000);
    expect(load).toHaveBeenCalledTimes(2);
  });
});
