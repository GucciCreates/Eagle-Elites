import { describe, expect, it } from 'vitest';
import { formatClock, parseOperationsSettings } from '@/lib/settings/operations';

describe('operations settings', () => {
  it('falls back to defaults for bad values', () => {
    expect(parseOperationsSettings({ skip_cutoff: '25:00', auto_plan: 'yes' })).toEqual({ skip_cutoff: '21:00', auto_plan: true, trip_whatsapp: true, wait_minutes: 3, fee_grace_days: 3, clean_month_discount_pkr: null, pickup_cutoff: '21:00', return_cutoff: '10:00', late_return_cutoff: '13:20', late_return_from: '14:00', small_group: 5 });
    expect(parseOperationsSettings({ skip_cutoff: '20:30', auto_plan: false, trip_whatsapp: false })).toEqual({ skip_cutoff: '20:30', auto_plan: false, trip_whatsapp: false, wait_minutes: 3, fee_grace_days: 3, clean_month_discount_pkr: null, pickup_cutoff: '21:00', return_cutoff: '10:00', late_return_cutoff: '13:20', late_return_from: '14:00', small_group: 5 });
    expect(parseOperationsSettings({ wait_minutes: 5, fee_grace_days: 5, clean_month_discount_pkr: 300 })).toMatchObject({ wait_minutes: 5, fee_grace_days: 5, clean_month_discount_pkr: 300 });
    expect(parseOperationsSettings({ wait_minutes: 0, fee_grace_days: 99, clean_month_discount_pkr: -5 })).toMatchObject({ wait_minutes: 3, fee_grace_days: 3, clean_month_discount_pkr: null });
    expect(parseOperationsSettings({ pickup_cutoff: '18:00', return_cutoff: '9:00', late_return_cutoff: '13:20' })).toMatchObject({ pickup_cutoff: '18:00', return_cutoff: '10:00', late_return_cutoff: '13:20' });
  });

  it('formats a clock time', () => {
    expect(formatClock('21:00')).toBe('9:00 PM');
    expect(formatClock('00:15')).toBe('12:15 AM');
    expect(formatClock('12:00')).toBe('12:00 PM');
  });
});
