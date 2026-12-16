import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { everyWhileVisible } from '@/lib/visible-interval';

// A stand-in page: tests run without a browser.
const page = Object.assign(new EventTarget(), { visibilityState: 'visible' });
const setHidden = (hidden: boolean) => {
  page.visibilityState = hidden ? 'hidden' : 'visible';
  page.dispatchEvent(new Event('visibilitychange'));
};
beforeEach(() => {
  vi.stubGlobal('document', page);
  vi.stubGlobal('window', globalThis);
});

describe('everyWhileVisible', () => {
  afterEach(() => {
    vi.useRealTimers();
    setHidden(false);
    vi.unstubAllGlobals();
  });

  it('stops while hidden and catches up at once when shown', () => {
    vi.useFakeTimers();
    const run = vi.fn();
    const stop = everyWhileVisible(run, 1000);
    vi.advanceTimersByTime(2000);
    expect(run).toHaveBeenCalledTimes(2);
    setHidden(true);
    vi.advanceTimersByTime(10_000);
    expect(run).toHaveBeenCalledTimes(2);
    setHidden(false);
    expect(run).toHaveBeenCalledTimes(3);
    vi.advanceTimersByTime(1000);
    expect(run).toHaveBeenCalledTimes(4);
    stop();
    vi.advanceTimersByTime(5000);
    setHidden(true);
    setHidden(false);
    expect(run).toHaveBeenCalledTimes(4);
  });
});
