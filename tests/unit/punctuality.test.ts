import { describe, expect, it } from 'vitest';
import { canAppeal, isCleanMonth, monthScore, pointsLost, pointsOff, scoreTone, scoreWarning, strikeReason, type StrikeStatus } from '@/lib/punctuality';

const row = (strike_date: string, points: number, status: StrikeStatus = 'active') => ({ strike_date, points, status });

describe('monthly score', () => {
  it('starts at 100 and takes off 10 for a missed van, 5 for a late one', () => {
    expect(monthScore([], '2026-12-14')).toBe(100);
    expect(pointsOff({ points: 1 })).toBe(10);
    expect(monthScore([row('2026-12-01', 1), row('2026-12-31', 0.5), row('2026-12-03', 0)], '2026-12-14')).toBe(85);
  });

  it('starts again each month', () => {
    const rows = [row('2026-11-30', 1), row('2026-12-01', 0.5)];
    expect(monthScore(rows, '2026-11-01')).toBe(90);
    expect(monthScore(rows, '2026-12-01')).toBe(95);
    expect(monthScore(rows, '2027-01-01')).toBe(100);
  });

  it('gives forgiven points back; a waiting or refused appeal still counts', () => {
    expect(pointsLost({ points: 1, status: 'forgiven' })).toBe(0);
    expect(monthScore([row('2026-12-01', 1, 'forgiven'), row('2026-12-02', 0.5, 'appealed'), row('2026-12-03', 1, 'kept')], '2026-12-14')).toBe(85);
  });

  it('never goes under 0', () => {
    expect(monthScore(Array.from({ length: 12 }, (_, i) => row(`2026-12-${String(i + 1).padStart(2, '0')}`, 1)), '2026-12-14')).toBe(0);
  });

  it('reads numbers the database sends as text', () => {
    expect(monthScore([row('2026-12-01', '0.5' as unknown as number)], '2026-12-14')).toBe(95);
  });

  it('warns under 70 and calls under 50', () => {
    expect([100, 95, 70, 65, 50, 45].map(scoreTone)).toEqual(['good', 'info', 'info', 'warn', 'warn', 'bad']);
    expect(scoreWarning(70)).toBeNull();
    expect(scoreWarning(65)?.title).toBe('Your score is getting low');
    expect(scoreWarning(45)?.title).toBe('The office will call you');
  });

  it('allows one appeal while points count', () => {
    expect(canAppeal({ status: 'active', points: 1, appeal_reason: null })).toBe(true);
    expect(canAppeal({ status: 'active', points: 0, appeal_reason: null })).toBe(false);
    expect(canAppeal({ status: 'appealed', points: 1, appeal_reason: 'x' })).toBe(false);
    expect(canAppeal({ status: 'kept', points: 1, appeal_reason: 'x' })).toBe(false);
  });

  it('a clean month needs a score of 70 and the fee paid within the days to pay', () => {
    const three = [row('2026-11-04', 1), row('2026-11-09', 1, 'kept'), row('2026-11-12', 1)];
    const paid = (paid_on: string | null) => ({ period_start: '2026-11-15', paid_on });
    expect(isCleanMonth(three, '2026-11-01', paid('2026-11-18'), 3)).toBe(true);
    expect(isCleanMonth([...three, row('2026-11-20', 0.5, 'appealed')], '2026-11-01', paid('2026-11-15'), 3)).toBe(false);
    expect(isCleanMonth([...three, row('2026-10-30', 1)], '2026-11-01', paid('2026-10-28'), 3)).toBe(true);
    expect(isCleanMonth([], '2026-11-01', paid('2026-11-19'), 3)).toBe(false);
    expect(isCleanMonth([], '2026-11-01', null, 3)).toBe(false);
  });

  it('explains each kind', () => {
    expect(strikeReason('kept_waiting', 3)).toContain('more than 3 minutes');
    expect(strikeReason('no_show', 3)).toContain('weren’t there');
  });
});
