import { describe, expect, it } from 'vitest';
import { canAppeal, countedPoints, formatPoints, isCleanMonth, ladderStep } from '@/lib/punctuality';

describe('punctuality helpers', () => {
  it('formats half points', () => {
    expect(formatPoints(0)).toBe('0');
    expect(formatPoints(0.5)).toBe('½');
    expect(formatPoints(1)).toBe('1');
    expect(formatPoints(2.5)).toBe('2½');
  });

  it('follows the agreed ladder', () => {
    expect(ladderStep(0).level).toBe(0);
    expect(ladderStep(0.5).level).toBe(1);
    expect(ladderStep(2).level).toBe(2);
    expect(ladderStep(3.5).level).toBe(3);
    expect(ladderStep(5).level).toBe(5);
  });

  it('forgiven strikes add nothing', () => {
    expect(countedPoints({ points: 1, status: 'forgiven' })).toBe(0);
    expect(countedPoints({ points: 0.5, status: 'appealed' })).toBe(0.5);
  });

  it('allows one appeal on a strike that counts', () => {
    expect(canAppeal({ status: 'active', points: 1, appeal_reason: null })).toBe(true);
    expect(canAppeal({ status: 'active', points: 0, appeal_reason: null })).toBe(false);
    expect(canAppeal({ status: 'appealed', points: 1, appeal_reason: 'x' })).toBe(false);
    expect(canAppeal({ status: 'kept', points: 1, appeal_reason: 'x' })).toBe(false);
  });

  it('a clean month needs under 3 strikes and the fee paid by the due day', () => {
    const free = [{ strike_date: '2026-11-04', points: 0, status: 'active' as const }];
    const half = [{ strike_date: '2026-11-04', points: 0.5, status: 'active' as const }];
    const forgiven = [{ strike_date: '2026-11-04', points: 1, status: 'forgiven' as const }];
    expect(isCleanMonth(free, '2026-11-01', '2026-11-02', 2)).toBe(true);
    expect(isCleanMonth(forgiven, '2026-11-01', '2026-10-28', 2)).toBe(true);
    expect(isCleanMonth(half, '2026-11-01', '2026-11-01', 2)).toBe(true);
    const two = [{ strike_date: '2026-11-04', points: 1, status: 'active' as const }, { strike_date: '2026-11-09', points: 1, status: 'kept' as const }, { strike_date: '2026-11-12', points: 0.5, status: 'active' as const }];
    expect(isCleanMonth(two, '2026-11-01', '2026-11-01', 2)).toBe(true);
    const three = [...two, { strike_date: '2026-11-20', points: 0.5, status: 'appealed' as const }];
    expect(isCleanMonth(three, '2026-11-01', '2026-11-01', 2)).toBe(false);
    expect(isCleanMonth([], '2026-11-01', '2026-11-03', 2)).toBe(false);
    expect(isCleanMonth([], '2026-11-01', null, 2)).toBe(false);
    expect(isCleanMonth([{ strike_date: '2026-10-30', points: 1, status: 'active' }], '2026-11-01', '2026-11-01', 2)).toBe(true);
  });
});

import { rollingPoints } from '@/lib/punctuality';

describe('rollingPoints', () => {
  const s = (strike_date: string, points: number, status: 'active' | 'forgiven' = 'active') => ({ strike_date, points, status });
  it('matches the database rules', () => {
    expect(rollingPoints([], '2026-12-03')).toBe(0);
    expect(rollingPoints([s('2026-12-01', 1), s('2026-12-02', 0.5)], '2026-12-03')).toBe(1.5);
    expect(rollingPoints([s('2026-12-01', 1, 'forgiven')], '2026-12-03')).toBe(0);
    // Two clean weeks: one point off.
    expect(rollingPoints([s('2026-11-10', 1), s('2026-11-12', 1)], '2026-12-03')).toBe(1);
    // Older than 30 days: gone.
    expect(rollingPoints([s('2026-11-01', 1)], '2026-12-03')).toBe(0);
    // Future-dated rows don't count yet.
    expect(rollingPoints([s('2026-12-05', 1)], '2026-12-03')).toBe(0);
  });
});
