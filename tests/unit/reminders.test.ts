import { describe, expect, it } from 'vitest';
import {
  canDeliverNow,
  dueDailyJobs,
  isQuietHours,
  MAX_DAILY_PUSH,
  reminderKindLabel,
  whatsappForwardLink,
} from '@/lib/reminders/rules';

describe('reminders rules', () => {
  it('detects Pakistan quiet hours from 22:00 to 06:59', () => {
    expect(isQuietHours('22:00')).toBe(true);
    expect(isQuietHours('23:45')).toBe(true);
    expect(isQuietHours('00:00')).toBe(true);
    expect(isQuietHours('06:59')).toBe(true);
    expect(isQuietHours('07:00')).toBe(false);
    expect(isQuietHours('14:30')).toBe(false);
    expect(isQuietHours('21:59')).toBe(false);
  });

  it('respects quiet hours and daily cap for non-urgent messages, but never blocks urgent ones', () => {
    expect(canDeliverNow({ urgent: false, pakistanTime: '23:10', sentToday: 0 })).toBe('wait_quiet');
    expect(canDeliverNow({ urgent: false, pakistanTime: '06:30', sentToday: 0 })).toBe('wait_quiet');
    expect(canDeliverNow({ urgent: false, pakistanTime: '12:00', sentToday: MAX_DAILY_PUSH })).toBe('hold_cap');
    expect(canDeliverNow({ urgent: false, pakistanTime: '12:00', sentToday: MAX_DAILY_PUSH - 1 })).toBe('send');

    // Urgent bypasses both quiet hours and daily cap.
    expect(canDeliverNow({ urgent: true, pakistanTime: '01:00', sentToday: 10 })).toBe('send');
  });

  it('picks the right daily jobs for each weekday and time window', () => {
    expect(dueDailyJobs('06:15', 'Monday')).toEqual(['seat_reminders']);
    expect(dueDailyJobs('07:30', 'Monday')).toEqual(['seat_reminders', 'driver_check']);
    expect(dueDailyJobs('07:30', 'Sunday')).toEqual([]);
    expect(dueDailyJobs('09:15', 'Saturday')).toEqual(['fee_reminders', 'weekend_sat']);
    expect(dueDailyJobs('11:30', 'Thursday')).toEqual(['fee_reminders', 'missing_docs']);
    expect(dueDailyJobs('11:30', 'Tuesday')).toEqual(['fee_reminders']);
    expect(dueDailyJobs('18:30', 'Sunday')).toEqual(['weekend_sun']);
    expect(dueDailyJobs('21:40', 'Wednesday')).toEqual(['driver_tomorrow']);
    expect(dueDailyJobs('15:00', 'Wednesday')).toEqual([]);
  });

  it('builds a valid wa.me forwarding link for Pakistani numbers', () => {
    const link = whatsappForwardLink('0322-5166580', 'Fee overdue', 'Please upload receipt.');
    expect(link).toBe(
      `https://wa.me/923225166580?text=${encodeURIComponent('Eagles Elite — Fee overdue\n\nPlease upload receipt.')}`,
    );
    expect(whatsappForwardLink('12345', 'Test', 'Body')).toBeNull();
    expect(whatsappForwardLink(null, 'Test', 'Body')).toBeNull();
  });

  it('formats reminder kind labels cleanly', () => {
    expect(reminderKindLabel('approved')).toBe('Approved');
    expect(reminderKindLabel('photo_back')).toBe('Photo');
    expect(reminderKindLabel('driver_tomorrow')).toBe('Tomorrow shifts');
    expect(reminderKindLabel('custom_notice')).toBe('custom notice');
  });
});
