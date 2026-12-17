import { describe, expect, it } from 'vitest';
import { dueDateText, feeReminderFor } from '@/lib/ops/fee-reminder-day';
import { parseOperationsSettings } from '@/lib/settings/operations';

describe('fee reminders follow the due day', () => {
  it('sends "due" up to the due day and never calls the due day late', () => {
    expect(feeReminderFor('2027-01-01', 10)).toBe('due');
    expect(feeReminderFor('2027-01-10', 10)).toBe('due');
    expect(feeReminderFor('2027-01-11', 10)).toBe('overdue');
  });

  it('catches up a missed morning, but not weeks later', () => {
    expect(feeReminderFor('2027-01-13', 10)).toBe('overdue');
    expect(feeReminderFor('2027-01-14', 10)).toBeNull();
    expect(feeReminderFor('2027-01-25', 10)).toBeNull();
  });

  it('moves with the setting', () => {
    expect(feeReminderFor('2027-01-02', 2)).toBe('due');
    expect(feeReminderFor('2027-01-03', 2)).toBe('overdue');
    expect(feeReminderFor('2027-02-28', 28)).toBe('due');
    expect(feeReminderFor('2027-03-01', 1)).toBe('due');
    expect(feeReminderFor('2027-03-02', 1)).toBe('overdue');
  });

  it('names the due date', () => {
    expect(dueDateText('2027-01-04', 10)).toBe('10 January');
  });
});

describe('evening cutoffs close before the 9:30 PM plan', () => {
  it('keeps earlier times and pulls later ones back to 9:15 PM', () => {
    expect(parseOperationsSettings({ skip_cutoff: '20:30', pickup_cutoff: '21:15' })).toMatchObject({ skip_cutoff: '20:30', pickup_cutoff: '21:15' });
    expect(parseOperationsSettings({ skip_cutoff: '22:00', pickup_cutoff: '23:30' })).toMatchObject({ skip_cutoff: '21:15', pickup_cutoff: '21:15' });
  });
});
