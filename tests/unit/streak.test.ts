import { describe, expect, it } from 'vitest';
import { monthProgress, rideStreak, type RideDay } from '@/lib/student/streak';

const present = (date: string): RideDay => ({ date, status: 'present' });
const strike = (strike_date: string, status: 'active' | 'forgiven' = 'active') => ({ strike_date, points: 1, status }) as const;

describe('rideStreak', () => {
  it('counts present days back to the last absence', () => {
    const rides = [present('2026-12-01'), { date: '2026-12-02', status: 'absent' } as RideDay, present('2026-12-03'), present('2026-12-04')];
    expect(rideStreak(rides, [], '2026-12-05')).toBe(2);
  });
  it('skips unmarked and future days', () => {
    const rides = [present('2026-12-01'), { date: '2026-12-02', status: null } as RideDay, present('2026-12-03'), present('2026-12-09')];
    expect(rideStreak(rides, [], '2026-12-05')).toBe(2);
  });
  it('stops at a strike, unless it was forgiven', () => {
    const rides = [present('2026-12-01'), present('2026-12-02'), present('2026-12-03')];
    expect(rideStreak(rides, [strike('2026-12-02')], '2026-12-05')).toBe(1);
    expect(rideStreak(rides, [strike('2026-12-02', 'forgiven')], '2026-12-05')).toBe(3);
  });
  it('a strike on a day without a ride ends it too', () => {
    const rides = [present('2026-12-01'), present('2026-12-03')];
    expect(rideStreak(rides, [strike('2026-12-02')], '2026-12-05')).toBe(1);
  });
  it('is 0 with no rides', () => {
    expect(rideStreak([], [], '2026-12-05')).toBe(0);
  });
});

describe('monthProgress', () => {
  it('knows month lengths', () => {
    expect(monthProgress('2026-12-11')).toEqual({ day: 11, days: 31, left: 20, fraction: 11 / 31 });
    expect(monthProgress('2028-02-29').days).toBe(29);
  });
});
