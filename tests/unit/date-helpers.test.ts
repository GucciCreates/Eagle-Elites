import { describe, expect, it } from 'vitest';
import { addDays, weekdayOf, weekStartOf } from '@/lib/date/pakistan';

describe('date helpers', () => {
  it('finds weekdays and week starts across months', () => {
    expect(weekdayOf('2026-12-01')).toBe('Tuesday');
    expect(weekStartOf('2026-12-01')).toBe('2026-11-30');
    expect(weekStartOf('2026-11-30')).toBe('2026-11-30');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });
});
