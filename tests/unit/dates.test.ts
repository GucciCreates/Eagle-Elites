import { afterEach, describe, expect, it, vi } from 'vitest';
import { getPakistanDate, getPakistanDateForWeekday, getPakistanWeekStart } from '@/lib/date/pakistan';
import { getNextWeekStart } from '@/lib/dashboard/student';
import { isoWeekday, onWeekday, openReturnTimes, pickupOpen, returnClosesAt, returnOpen } from '@/lib/schedule-cutoffs';

afterEach(() => vi.useRealTimers());

describe('Pakistan dates', () => {
  it('uses Pakistan time, not UTC, near midnight', () => {
    // 20:30 UTC on 30 Nov is 01:30 on 1 Dec in Pakistan (UTC+5).
    expect(getPakistanDate(new Date('2026-11-30T20:30:00Z'))).toBe('2026-12-01');
  });

  it('finds the Monday of the current and next week', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-27T06:00:00Z')); // Friday 27 Nov in Pakistan
    expect(getPakistanWeekStart()).toBe('2026-11-23');
    expect(getPakistanWeekStart(1)).toBe('2026-11-30');
    expect(getNextWeekStart()).toBe('2026-11-30');
  });

  it('maps a weekday name to its date', () => {
    expect(getPakistanDateForWeekday('2026-11-30', 'Monday')).toBe('2026-11-30');
    expect(getPakistanDateForWeekday('2026-11-30', 'Saturday')).toBe('2026-12-05');
    expect(getPakistanDateForWeekday('2026-11-30', 'Someday')).toBe('2026-11-30');
  });
});

describe('pickup and return cutoffs', () => {
  const cutoffs = { pickup_cutoff: '21:00', return_cutoff: '10:00', late_return_cutoff: '13:20', late_return_from: '14:00' };

  it('pickup closes the evening before', () => {
    expect(pickupOpen('2026-12-08', '2026-12-07 20:59', cutoffs)).toBe(true);
    expect(pickupOpen('2026-12-08', '2026-12-07 21:00', cutoffs)).toBe(false);
    expect(pickupOpen('2026-12-08', '2026-12-08 06:00', cutoffs)).toBe(false);
    expect(pickupOpen('2026-12-09', '2026-12-07 23:00', cutoffs)).toBe(true);
  });

  it('early returns close at 10 AM, later ones at 1:20 PM', () => {
    expect(returnClosesAt('2026-12-08', '12:20', cutoffs)).toBe('2026-12-08 10:00');
    expect(returnClosesAt('2026-12-08', '14:20', cutoffs)).toBe('2026-12-08 13:20');
    expect(returnOpen('2026-12-08', '2026-12-08 09:59', cutoffs, '12:20', '16:00')).toBe(true);
    expect(returnOpen('2026-12-08', '2026-12-08 11:00', cutoffs, '14:20', '16:00')).toBe(true);
    expect(returnOpen('2026-12-08', '2026-12-08 11:00', cutoffs, '12:20', '16:00')).toBe(false);
    expect(returnOpen('2026-12-08', '2026-12-08 11:00', cutoffs, '16:00', '12:20')).toBe(false);
    expect(returnOpen('2026-12-08', '2026-12-08 13:20', cutoffs, '16:00')).toBe(false);
    expect(returnOpen('2026-12-08', '2026-12-08 11:00', cutoffs, null)).toBe(true);
    expect(returnOpen('2026-12-08', '2026-12-08 13:30', cutoffs, null)).toBe(false);
  });

  it('offers only the return times still open', () => {
    const options = [{ time_value: '12:20:00' }, { time_value: '14:20:00' }, { time_value: '19:30:00' }];
    expect(openReturnTimes(options, '2026-12-08', '2026-12-08 11:00', cutoffs).map((o) => o.time_value)).toEqual(['14:20:00', '19:30:00']);
  });

  it('keeps times to the weekdays they run on', () => {
    const options = [{ id: 'a', weekdays: null }, { id: 'b', weekdays: [1, 2, 3, 4] }, { id: 'c', weekdays: [5] }];
    expect(isoWeekday('2026-12-04')).toBe(5); // Friday
    expect(onWeekday(options, '2026-12-04').map((o) => o.id)).toEqual(['a', 'c']);
    expect(isoWeekday('2026-12-06')).toBe(7); // Sunday
  });
});
